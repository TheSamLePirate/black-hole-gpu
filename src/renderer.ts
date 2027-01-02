import { type EotsAsk, type EotsTarget, eotsAxes, type HotSpot, MESH_MAX, ThermalView } from "./system/thermal-view";
import type { CctvKnobs, CctvScene } from "./shuttle/cctv";
import { CctvView } from "./shuttle/cctv-view";
import { ShoreLightRenderer } from "./world/shore-lights/renderer";
import type { SeaHeard } from "./audio/sea-voice";
import { TrafficLightRenderer, type TrafficLamp } from "./traffic/light-renderer";
import { PadFloodRenderer } from "./launch/flood-renderer";
import { type LaunchFxFrame, LaunchFxRenderer } from "./launch/fx-renderer";
import { flameExposure, flameGive, FLOOD_LUX } from "./launch/fx";
import { XENON } from "./shuttle/runway-lights";
import { type RunwayFlood, XenonRenderer } from "./shuttle/xenon-renderer";
import { type BeamRunway, type CraftBeam, CraftBeams, HAZE as BEAM_HAZE, turnBeam } from "./craft-beams";
import { lampsFrom, NET_BEAMS_M, NET_LAMP_R } from "./controller/netlamps";
import { LighthouseBeamRenderer } from "./world/lighthouses/beam-renderer";
import { LighthouseGlintRenderer } from "./world/lighthouses/glint-renderer";
import { buildLoadMap, LOAD_LEVEL_FLOATS, LOAD_MAP_ROWS, LOAD_MAP_W } from "./scanner/load-map";
import { curvatureRadius, SCAN_FLAGS, SCAN_SPACE_POINTS, type ScanEye, type ScanFrame, ScanPass, type ScanRaster } from "./scanner/pass";
import { holeFrame, holeRings, orbitFigures, type ScanOrbitState } from "./scanner/space";
import type { ScanFronts } from "./scanner/labels";
import type { ScanView } from "./scanner/state";
import { GisDrapePass } from "./gis/drape-pass";
import { GisLinesPass } from "./gis/lines-pass";
import { DeepSkyPass, type DeepSkyRenderParams } from "./telescope/deep-sky-pass";
import { holeFleet } from "./holefleet";
import { alsEnds } from "./world/approach-lights";
import { ilsAt } from "./world/approaches";
import { SharpnessProbe, type SharpRow } from "./frame-probes";
import { loadSeaMask } from "./game/seasim";
import { kpFor } from "./system/space-weather";
import { J2000_MS } from "./system/timescale";
import { OCEAN_MASK_URL } from "./system/earth-maps";
import { issCamera, type IssCameraId } from "./system/iss-cameras";
import { worldRunwaysNow, worldRunwaysUpdate } from "./world/runways3d";
import { aheadFocus, buildLead, gazeLead, groundSpeed, streamingLead } from "./system/streaming-focus";
import { SURVEY_RES, TerrainCache } from "./system/terrain-cache";
import type { DrawnGrid, NodeHeight } from "./system/drawn-ground";
import { TreeFeet, type TreeGround } from "./system/tree-feet";
import { EarthHorizons } from "./system/earth-horizons";
import { EarthShore, type SwellInput } from "./system/earth-shore";
import { IMPOSTOR_BINDING, IMPOSTOR_TEXTURE_LIMIT, TreeImpostors } from "./vegetation/tree-impostors";
import { preloadTreeAssets } from "./vegetation/tree-asset-load";
import { NEAR_TREE_FADE_S } from "./vegetation/tree-near";
import { EH_HEADER_VEC4S, EH_NODE_VEC4S } from "./system/terrain-cache-layout";
import {
  composeTracer,
  LITE_DEFERRED_TEXTURE_LIMIT,
  LITE_MAT_IN,
  LITE_MAT_OUT,
  LITE_OUT_BINDING,
  WATER_REFL_RECORD,
  LITE_OUT_FORMAT,
} from "./system/tracer-source";
import {
  FEATURES_ALL,
  FEATURE_RASTER_PRIMARY,
  FEATURE_TERRAIN_CACHE,
  FEATURE_TERRAIN_RASTER,
  NEAR_KIND_MASK,
  NEAR_KIND_SHIFT,
  nearKindOfKey,
  strippedBits,
  envNearKind,
  liteByTiles,
  TUNE_MASK,
  TUNE_SHIFT,
  tracerConstants,
  tracerEntryPoint,
  tuneOfKey,
} from "./system/tracer-kernels";
import { composeKernelKey, KeyCensus, type KeyInputs, NO_KEY_INPUTS } from "./system/kernel-key";
import {
  STAGE0_IN_MS,
  STAGE0_IN_TAIL,
  Stage0,
  type Stage0Phase,
  type Stage0Style,
  stage0Look,
  stage0Out,
  stage0RingRadius,
} from "./system/stage0";
import { AnticipationQueue } from "./load/anticipation";
import { CALIBRATION_MAX, calibrationCounts, fingerprint, keyCostEta, TITLE_MAIN } from "./load/calibration";
import { firstLaunchKeys, keysOfVias, sceneKeys } from "./load/reachable";
import { REACHABLE_KEYS, START_KEYS } from "./load/reachable-keys";

import { WgslSpecialiser } from "./system/wgsl-specialise";
import {
  RASTER_HINT_BINDING,
  RASTER_HINT_TEXTURE_LIMIT,
  SUN_SHADOW_BINDING,
  SUN_SHADOW_TEXTURE_LIMIT,
  rasterGroundCode,
} from "./system/terrain-raster-hint";
import {
  rasterCeiling,
  TERRAIN_CACHE_LEVELS,
  TERRAIN_CACHE_MAX_LAT,
  TERRAIN_CACHE_PATCH_REF,
  TERRAIN_CACHE_RING_LAST,
  TERRAIN_CACHE_ROUNDS,
  TERRAIN_CACHE_HEADER,
  TERRAIN_CACHE_N,
  TERRAIN_CACHE_NODE_VEC4S,
  TERRAIN_CACHE_VEC4S,
  type TerrainWindow,
} from "./system/terrain-cache-layout";
import {
  NO_MOTION,
  TERRAIN_RASTER_FORMAT,
  TERRAIN_RASTER_ID_FORMAT,
  TERRAIN_SUN_N,
  TerrainRaster,
  terrainRasterShader,
  type TerrainRing,
} from "./system/terrain-raster";
import { TerrainZoom, windowHas, ZOOM_LEVEL, ZOOM_OVER, ZOOM_RIM, type ZoomDraw, zoomField, zoomRasterShader } from "./system/terrain-zoom";
import { FINE_LEVEL, FineTiles, fineFor, fineHolds, fineMeets, fineRasterShader, TerrainZoomFine } from "./system/terrain-zoom-fine";
import { gridFor, type SightView } from "./system/terrain-zoom-sight";
import {
  SCENERY_RASTER_LOD,
  SceneryRaster,
  type SceneryRasterLod,
  TREE_SHADOW_DEPTH_M,
  TREE_SHADOW_HALF_M,
  TREE_SHADOW_N,
} from "./system/scenery-raster";
import {
  CLOUD_PASS_BINDINGS,
  CLOUD_PASS_FLAG,
  CLOUD_PASS_TEXTURE_LIMIT,
  cloudDiagonal,
  cloudDriftJump,
  cloudMotionPx,
  performanceCloudHistory,
} from "./system/cloud-pass";
import { Lightning } from "./system/lightning";
import { type LiteTileLists, LiteTiles } from "./system/lite-tiles";
import { WATER_TILE_HEAD, WATER_TILES_WGSL } from "./system/screen-tiles";
import { TREE_SHADOW_BINDING, TREE_SHADOW_TEXTURE_LIMIT } from "./system/tree-shadow";
import { GTAO_BINDING, GTAO_TEXTURE_LIMIT, Gtao } from "./system/gtao";
import { DETAIL_BINDING, DETAIL_SAMPLER_BINDING, DETAIL_TEXTURE_LIMIT, DetailScans } from "./system/detail-scans";
import { CLV_TEX_H, CLV_TEX_W } from "./system/cloud-light-layout";
import type { MirageKind } from "./system/mirage";
import { type MirageGuess, mirageFromWeather } from "./system/refraction-weather";
import { CLOUD_SHADOW_BINDING, CLOUD_SHADOW_TEXTURE_LIMIT, CSM_HALF_M, CSM_N } from "./system/cloud-shadow";
import { TERRAIN_RASTER_MAX_PIXELS, terrainFarFrame, terrainRasterEye, terrainRasterFrame } from "./system/terrain-raster-frame";
import { BodyRaster, reliefMax } from "./system/body-raster";
import type { HullAfloat } from "./controller/afloat";
import type { NetWalkerHome } from "./controller/netcraft";
import { CharacterRenderer, type GrassView } from "./character-renderer";
import type { PlanetCharacter } from "./controller/character";
import { dot as dot3 } from "./math/vec3";
import { sphericalFrame } from "./wormhole";
import traceWGSL from "./shaders/trace.wgsl" with { type: "text" };
import seafftWGSL from "./shaders/seafft.wgsl" with { type: "text" };
import { FOAM_SIZES, type FoamFrame, SEA_TEXTURE_LIMIT, SeaFft } from "./sea/fft-gpu";
import type { NearSeaQuality } from "./sea/near/frame";
import { LAND_M } from "./sea/near-coast";
import { UnderWave, underWaveAt, underWaveUniform, waveComing } from "./sea/under-wave";
import { edmundsWorld, type SeaWorld } from "./sea/world";
import { coastWater, inMediterranean, NearSeaLayer, type NearSeaView } from "./sea/near-sea";
import { SEA_GRID, SEA_LEAF, SEA_MAX_NODES, SEA_RANGE, seaNodes } from "./sea/surface-nodes";
import {
  CASCADES,
  dispersion,
  EARTH_SEA,
  EDMUNDS_SEA,
  EDMUNDS_WIND,
  MILLER_SEA,
  MILLER_WIND,
  normalQuantile,
  type SeaPhysics,
  seaSystems,
  TITAN_SEA,
  TITAN_WIND,
} from "./sea/spectrum";
import { edmundsSea, starAzimuth, MarineFeed, pickedSea, type SeaState, windSea } from "./sea/marine";
import { pickedTide, seaTide, setSeaTide, TIDAL_M, tideReach, tideStep, tides } from "./sea/tide";
import { forestSource } from "./forest-shader";
import { lampsOf } from "./cockpit/lights";
import { EARTH_RUNWAYS, gradedGrounds, landingEnd, PAD_GRADES, runwayGrade, runwayPaved, visitGroundNow } from "./game/sites";
import { PAD_FLAG } from "./launch/sites";
import {
  bodyAxes,
  daysOf,
  M_METRES,
  mapIndex,
  SOLAR_BODIES,
  coronaShown,
  seenFrom,
  solarBody,
  solarState,
  starShare,
  sunShare,
  type MapName,
  utcOf,
} from "./system/solar";
import { buildDayClouds, dayCloudsPair, dayCloudsReady, dayCloudsUrl } from "./system/day-clouds";
import { incidentAltitude, refractionParams, seaRefractivity, setRefractionTable } from "./system/refraction";
import { moonLightShare, shadowParams } from "./eclipse/shadows-gpu";
import { lookOf } from "./skychart";
import { HD_SETS, type HdMap, type HdMode, hdColorFormat, loadHdMap, placeholderHd, reliefOnly, seasPixels } from "./system/hd-maps";
import { bakeNoise3d } from "./noise3d";
import { bakeGiantTile, readGiantTile } from "./system/giant-tile";
import { GIANT_WINDS } from "./system/giant-winds";
import {
  type GiantFlash,
  type GiantFlowClock,
  giantFlashes,
  giantMapLuminanceLoaded,
  giantTop,
  setGiantMapLuminance,
} from "./system/giant-clouds";
import { anchorTileCoord } from "./system/earth-tiles";
import { splitEncoder } from "./util/split-encoder";
import { AsyncResource, CompileQueue } from "./util/async-resource";
import { visibleTimeout } from "./util/visible-timeout";
import {
  automaticQuality,
  earthDetailFor,
  effectiveQuality,
  earthMapQuality,
  effectiveFpsCap,
  governedBudget,
  lightOn,
  type ProfileValues,
  skyBlockFloor,
} from "./quality-policy";
import { adapterId, drawsOnProcessor, guessTier, rememberedLevel, tierAt, type Tier } from "./tier";
import { gpuChoice } from "./gpu-choice";
import { GOPRO, GOPRO_F, GOPRO_SRC_TAN } from "./lens";
import displayWGSL from "./shaders/display.wgsl" with { type: "text" };
import {
  PATH_CHUNK,
  PATH_MAX,
  SH_VEC4S,
  SKY_AMBIENT_VEC4S,
  CSM_VEC4S,
  TABLE_CLV,
  TABLE_MIR,
  TABLE_LIFT,
  TABLE_PREFR,
  TABLE_CSM,
  TABLE_TSM,
  TABLE_GEOID,
  TABLE_WATER,
  TABLE_REFR,
  TABLE_TLUT,
  TABLE_WXGRID,
  TABLE_ORTHO,
  TABLE_PHOTO_ZOOM,
  TABLE_LUT,
  TABLE_PATH,
  TABLE_SKY,
  TABLE_SUN,
  TABLE_VEC4S,
  TABLE_RING,
  TABLE_RINGSUM,
  TABLE_TERRAIN,
  TABLE_TERRAIN_PREV,
  TABLE_HORIZON,
  TABLE_EARTH_HORIZON,
  TABLE_TOPS,
  RING_N,
  TABLE_WIND,
  TABLE_WALK,
  TABLE_WARP,
} from "./gpu-tables";
import postWGSL from "./shaders/post.wgsl" with { type: "text" };
import maskWGSL from "./shaders/mask.wgsl" with { type: "text" };
import { AERIAL_TEXTURE_LIMIT } from "./system/aerial";
import { detailMargin, horizonsReach, MapCells } from "./system/relief-ceiling";
import skyWGSL from "./shaders/sky.wgsl" with { type: "text" };
import shipWGSL from "./shaders/ship.wgsl" with { type: "text" };
import enduranceWGSL from "./shaders/endurance.wgsl" with { type: "text" };
import stationWGSL from "./shaders/station.wgsl" with { type: "text" };
import jwstWGSL from "./shaders/jwst.wgsl" with { type: "text" };
import sohoWGSL from "./shaders/soho.wgsl" with { type: "text" };
import edmundsCloudsWGSL from "./shaders/edmunds-clouds.wgsl" with { type: "text" };
import edmundsForestWGSL from "./shaders/edmunds-forest.wgsl" with { type: "text" };
import layerDepthWGSL from "./shaders/layer-depth.wgsl" with { type: "text" };
import {
  ENV_H,
  ENV_W,
  ownPose,
  ShipRenderer,
  type Reentry,
  type ShipCompose,
  type ShipInstance,
  type ShipMeshId,
  type ShipView,
  type Thrust,
  innerBox,
} from "./ship";
import { isHeli, type VesselId } from "./vessels";
import type { F35Pose } from "./f35/model";
import { fleet } from "./fleet";
import { vesselHulls } from "./system/collide";
import { seaCascadesOff } from "./system/cpu-client";
import { EnduranceRenderer } from "./endurance";
import { StationRenderer, type StationView } from "./station";
import { JWST_DRAW_KM, JWST_PREPARE_KM, JwstRenderer, type JwstView } from "./jwst";
import { BRANDS_CAMP_H, BRANDS_CAMP_Q, CAMP_DRAW_KM, CAMP_PREPARE_KM, CampRenderer, type CampView } from "./camp";
import { EdmundsCloudsRenderer, type EdmundsCloudsView } from "./edmunds-clouds";
import {
  EDMUNDS_FOREST_DRAW_KM,
  EDMUNDS_FOREST_PREPARE_KM,
  EdmundsForestRenderer,
  type EdmundsForestView,
  FOREST_DEPTH_FAR,
  FOREST_DEPTH_NEAR,
} from "./edmunds-forest";
import { LayerDepth } from "./layer-depth";
import { EDMUNDS_PROPS_DRAW_KM, EDMUNDS_PROPS_PREPARE_KM, EdmundsPropsRenderer, type EdmundsPropsView } from "./edmunds-props";
import { issAxes, issTrack, refreshIssElements, stationAngles } from "./system/iss";
import { jwstAxes, jwstTrack } from "./system/jwst";
import { SohoRenderer } from "./soho/renderer";
import { SOHO_LOOK, type SohoLook } from "./soho/pose";
import { launcherNow } from "./soho/launcher";
import { sohoAxes, sohoCraft, sohoTrack } from "./system/soho";
import { sunLeft } from "./system/sunshade";
import { loadRingProfile, ringOpacitySums } from "./system/ring-profile";
import { GIANT_TOPS_TABLE } from "./system/giant-tops";
import { GpuProfiler } from "./gpuprof";
import { shipAxis, shipToCamera, type M3, type Mount, type MountPose } from "./mounts";
import milkyWayUrl from "../assets/sky/milkyway.webp";
import { loading } from "./loading";
import { t, tf } from "./i18n";
import starCatalogueUrl from "../assets/sky/stars.bin";
import starLodUrl from "../assets/sky/starlod.bin";
import lensDirtUrl from "../assets/lens/lensdirt.jpg";
import { SkyTextureBuilder, loadPackedTexture, loadStarCatalogue, skyMatrix } from "./sky";
import { VIEW_POSE_KEYS, type ViewPose } from "./game/view-pose";

/** The settings a frame draws (AR-07): the view's own from its frozen pose, the rest — preferences, the scene — from `prefs`, through
 *  the prototype (no copy of the ~390 keys an image; the frame's code never lists the settings' keys — startOffline's clone is not on
 *  this path) */
function drawnSettings(view: ViewPose, prefs: Settings): Settings {
  const s = Object.create(prefs) as Record<string, unknown>;
  for (const k of VIEW_POSE_KEYS) s[k] = view[k];
  return s as unknown as Settings;
}
import { ChartOverlay } from "./chartoverlay";
import overlayWGSL from "./shaders/overlay.wgsl" with { type: "text" };
import { cameraFrame, gpuTheta, homePosition, type CameraFrame } from "./camera";
import { type FrameDesc, nextFrameDesc } from "./frame-desc";
import { craftInstanceOf, decodeSurface, farRecordOf, halfs, type SurfaceAt } from "./system/surface-id";
import { PARAMS, PARAMS_FLOATS, PARAMS_SIZE, PARAMS_V4 } from "./gen/params-layout";
import { fadedIn, frameNow } from "./frameclock";
import { mouth, radius, setSceneTime } from "./wormhole";
import {
  BODY_PLANET,
  BODY_STAR,
  BODY_VEC4,
  bodyHasAir,
  MAX_BODIES,
  nearKindOf,
  ourStart,
  packBodies,
  sceneBodies,
  SURFACE_MAPPED,
  throatLight,
  TRACED_RADIUS,
  type GpuBody,
} from "./system/scene-bodies";
import { loadPlanetMaps, placeholderMaps, planetMapUrl, type PlanetMaps } from "./system/planet-maps";
import {
  earthPrefetchWanted,
  loadEarthMaps,
  placeholderEarth,
  prefetchEarthMaps,
  type EarthMaps,
  type EarthTier,
} from "./system/earth-maps";
import { GEOID_MAX, geoidMap, geoidN, geoidTable, geoidUnder, loadGeoid } from "./system/geoid";
import { coastKd, loadWaterKd } from "./system/water-kd";
import { RefrTableBuilder } from "./system/refraction-gpu";
import { LIFT_FADE, liftPolynomial } from "./system/refraction-lift";
import { type AirState, airOfModel } from "./system/refraction-layered";
import { gpuDiagnostics } from "./gpu-diagnostics";
import { ADAPTER_WAITS, adapterPatiently, lossKind, markReleased, markSimulated, recovers, rememberLoss } from "./gpu-loss";
import { EarthTiles, TILE_REACH } from "./system/earth-tiles";
import { nearRoadCells, STREET_CACHE, streetCacheUrl, streetCellComplete } from "./system/street-cells";
import { HORIZON_BINDINGS, HORIZON_TEXTURE_LIMIT, HorizonMaps } from "./system/horizon-maps";
import { ORTHO_BINDINGS, ORTHO_TEXTURE_LIMIT } from "./system/earth-tiles";
import { capEdges, devilSeason, marsLs } from "./system/mars-season";
import { MoonTiles, WORLDS } from "./system/moon-tiles";
import { WarpGrid } from "./system/warp-grid";
import { EarthSurface, SURFACE_TEXTURE_LIMIT } from "./system/earth-surface";
import { EarthScenery } from "./system/scenery";
import { DETAIL_REACH, localPoint, SCENERY_STORAGE_LIMIT, type SceneryExclusion, sceneryFrame } from "./system/scenery-data";
import { BuildingFar, FAR_BUDGET_BYTES, FAR_BUDGET_LIGHT_MIB, FAR_REACH_LIGHT_M, FAR_REACH_M } from "./system/building-far";
import { LAMP_FAR_REACH_LIGHT_M, LAMP_FAR_REACH_M, StreetFar } from "./system/street-far";
import { type BuildingTint, NEAR_REGION_BYTES, NearMeshes } from "./system/near-meshes";
import { setNearBuildingsContact, setNearBuildingsSolids } from "./system/scenery-contact";
import type { EyeState } from "./system/building-layer";
import {
  CELL_FLOW_SPACING_MS,
  CELL_JOBS_FLOW,
  CELL_JOBS_LIGHT,
  cellGate,
  cellPool,
  forestPool,
  meshPool,
  onStreetCell,
  SCENE_FETCH_CACHE_LIGHT_MIB,
  streetPool,
} from "./system/cell-workers";
import { CELL_CACHE, cellCacheUrl } from "./system/cell-pool";
import { CELL_Z, cellKey, cellOf } from "./system/building-cells";
import { roadsAbout } from "./system/street-level";
import { forestWants } from "./system/forest-assembly";
import { LANDSCAPES, LANDSCAPE_CLEARING_M } from "./system/landscapes";
const SCENERY_EXCLUSIONS: SceneryExclusion[] = [
  ...EARTH_RUNWAYS.map((r) => ({
    lat: r.site.lat,
    lon: r.site.lon,
    heading: r.site.rwy ?? 0,
    // (the strip alone and 40 m — the sites are real airfields now, their own length and width: no made-up apron)
    length: r.len,
    halfWidth: r.halfWidth + 40,
  })),
  // (the launch pads' mounds: no tree, none of today's buildings — the pads are drawn as the Shuttle used them)
  ...PAD_GRADES.map((r) => ({ lat: r.site.lat, lon: r.site.lon, heading: 0, length: r.len, halfWidth: 105 })),
  // (the landscapes' viewpoints: no procedural tree where the photographer stood — the Cuernos del Paine's
  // forest grew on the lookout and hid the massif)
  ...LANDSCAPES.map((l) => ({
    lat: l.at[0],
    lon: l.at[1],
    heading: 0,
    length: 0,
    halfWidth: 0,
    radius: l.clearing ?? LANDSCAPE_CLEARING_M,
  })),
];
import {
  altitudeOver,
  bodyFixedOf,
  figureUp,
  groundBare,
  groundRelief,
  heightOverGround,
  toBodyFixed,
  setGroundHeights,
  setGroundHere,
  setGroundRelief,
  setSeaBed,
  setSeaDepth,
  setSeaWave,
} from "./system/our-surface";
import {
  EARTH_RM,
  earthHeightSampler,
  edmundsMacro,
  edmundsOpenSea,
  edmundsSample,
  edmundsVegetationAt,
  mapHeightSampler,
  relief,
  SURF,
  setTitanSeas,
  tileFallbackSampler,
  titanSeaAt,
} from "./terrain";
import {
  cartToGeodetic,
  figureDiskShare,
  figureSourceElevation,
  flatteningOf,
  geodeticNormal,
  rayFigure,
  WGS84_A,
  WGS84_F,
} from "./system/ellipsoid";
import { AIR_K, MSLUT_OFF, setTransmittanceLut, sunThroughY, TransmittanceLutBuilder } from "./system/earth-air";
import {
  craftHold,
  craftShare,
  dayRaise,
  RIM_SHARE,
  rimCap,
  rimWeight,
  SPACE_LIT_SHARE,
  spaceDarkRatio,
  spaceRaise,
} from "./system/space-eye";
import {
  ISS_HALF,
  issMagnitude,
  METER_ALBEDO,
  packHalf2,
  pointFadeMag,
  pointGain,
  SKY_EYE_INCIDENT,
  STARS_HIDDEN_BELOW,
  skyAnchorEV,
  skyAnchorScale,
} from "./system/sky-photometry";
import { AerosolFeed, AOD_DEFAULT } from "./system/aerosols";
import { sameWeatherSamples } from "./system/weather-grid-layout";
import { WeatherGridFeed, WXGRID_STEP, WXGRID_VEC4S } from "./system/weather-grid";
import { homeOf, homeToRep } from "./system/our-side";
import type { Vec3 } from "./physics";
import { aberrate, bodyPlace, localPatch, patchGeodetic } from "./system/local-patch";
import { GARGANTUA_SYSTEM } from "./system/bodies";
import { blendProbe, PROBE_H, PROBE_W, probeCamera, reduceProbe, type PlanetProbe } from "./system/planet-probe";
import { bodyVelocity, starOmega, type Body } from "./targeting";
import {
  blackbodyLogY,
  blackbodyXYZ,
  xyzToLinearSRGB,
  buildBlackbodyLUT,
  buildSynchrotronLUT,
  captureTolerance,
  horizon,
  isco,
  ntFluxMax,
  powerLawRGB,
} from "./physics";
import { cloudStyle, gameWorldSettings, type Settings } from "./settings";
import { secondsPerM, timeRate } from "./clock";
import { encodeEXR, encodePNG16 } from "./exporters";
import { ioFeet } from "./system/aurora-bodies";
import { MAGNETOSPHERES } from "./system/magnetic-fields";
import { fieldLines, SHELLS, VOLUMES } from "./system/magneto-lines";
import { solarWindFor } from "./system/solar-wind";
import { AU_M, C_MPS } from "./units";
import { LIGHTHOUSE_LENS_M } from "./world/lighthouses/lamps";
import { windFrom } from "./wind";
import { WEATHER_DIAL_KEYS, weatherAt, weatherGpu, weatherHere, windFromAt, type WeatherState } from "./weather";
import { type PipelineCensus, pipelineCensus, pipelinesFailed, pipelinesPending, trackPipelines } from "./gpu-pipelines";
import { StudioAccumulator } from "./studio/accumulate";

/** Venus's ground's mean albedo (a weathered basalt under its clouds — P8 V1; its coarse map's 0.689 its clouds') */
/** what hangs under a helicopter, or stands by it, casts a shadow within so many metres of it */
const HUNG_SHADOW_M = 30;
const VENUS_GROUND = 0.12;

/** the space station's loading stage, as the loading screen names it */
const STATION_LOADING = t("The space station");
const JWST_LOADING = t("James Webb (JWST)");
const SOHO_LOADING = t("SOHO (solar observatory)");

const RENDER_MODES = { physical: 0, redshift: 1, temperature: 2, order: 3, steps: 4 } as const;
const SHIFT_MODES = { full: 0, gravitational: 1, noBeaming: 2, none: 3 } as const;
const BG_MODES = { stars: 0, checker: 1, image: 2, real: 3, alien: 4 } as const;
const TONEMAPS = { AgX: 0, "AgX punchy": 1, ACES: 2, clamp: 3, Film: 4 } as const;
// the colour maps are read through sRGB views: decoded to linear by the GPU (the true curve, before
// filtering) — not pow(t, 2.2) after it
const SRGB: GPUTextureFormat = "rgba8unorm-srgb";
/** A colour map's view read as sRGB: an rgba8 one through its sRGB view format, a compressed one (already
 *  an sRGB format) as it is. */
const srgbView = (t: GPUTexture, dimension: GPUTextureViewDimension) =>
  t.createView({ dimension, ...(t.format === "rgba8unorm" ? { format: SRGB } : {}) });
const BLOCKS = [1, 2, 3, 4, 6, 8];

/** the longest the frame's traced near-Earth key waits uncompiled for the Earth's maps, the raster about to draw it [ms] */
const RASTER_MAPS_HOLD_MS = 30_000;
/** Renderer.compileParallel: a real compile longer than this marks a machine that compiles slowly [ms] */
const COMPILE_SLOW_MS = 15_000;
/** … the frame's own compiles side by side there … */
const COMPILE_PARALLEL = 3;
/** … given this many hardware threads at least */
const COMPILE_PARALLEL_THREADS = 8;

/** how far the relief's finest windows are led towards the ground the view looks at [m], by the detail's reach */
const GAZE_TILES_M: Record<string, number> = { normal: 6000, far: 12000, veryFar: 20000 };
/** the camera's turn [px a second] past which the realtime rays are one block denser, and under which they go back
 *  (renderer motionBlock) */
const MOTION_DENSE_IN = 25;
const MOTION_DENSE_OUT = 18;
/** the seen ground's slide [px a second] past which the rays are denser in low flight (settings.motionDetail "low"),
 *  and under which they go back */
const GROUND_DENSE_IN = 12;
const GROUND_DENSE_OUT = 9;
/** how long a block size's measured frame time is remembered [ms] (then tried again) */
const BLOCK_MEMORY = 20000;
/** the raster's shading rates (settings.earthRasterShading: one pixel in so many shaded a frame) */
const RASTER_RATE_OF: Record<string, number | undefined> = { every: 1, half: 2, quarter: 4, eighth: 8, sixteenth: 16 };
/** the rates the automatic choice moves between (adaptRasterRate), finest first */
const RASTER_RATES_AUTO = [2, 4, 8, 16] as const;
/** the parameters' raster bit for the ground's albedo at every pixel (trace.wgsl RASTER_DETAIL_FLAG) */
const RASTER_DETAIL_FLAG = 64;
/** a variant's slot → its kernel's entry (tracerConstants) */
const VARIANT_ENTRY = {
  rt: "main",
  q: "main",
  env: "env",
  lut: "lut",
  lutq: "lut",
  air: "aerial",
  shadeMark: "shadeMark",
  shadeLite: "shadeLite",
  shadeLiteBare: "shadeLiteBare",
  shadeLiteUnder: "shadeLiteUnder",
  shadeLiteFinish: "shadeLiteFinish",
  shadeLiteLight: "shadeLiteLight",
  shadeLiteLightBare: "shadeLiteLightBare",
  shadeWater: "shadeWater",
  shadeWaterOpen: "shadeWaterOpen",
  shadeWaterFinish: "shadeWaterFinish",
  shadeStars: "shadeStars",
  discs: "discs",
  clouds: "clouds",
  skyFill: "skyFill",
} as const;
/** the parameters' raster bit for the ground's material pass (trace.wgsl RASTER_LITE_FLAG) */
const RASTER_LITE_FLAG = 128;
/** the parameters' raster bit for the water's own pass (trace.wgsl RASTER_WATER_FLAG) */
const RASTER_WATER_FLAG = 256;

/** the temporal pass's least weight of a fresh pixel with the raster's ground at every pixel (taParams[0]'s 1/16 otherwise) */
const RASTER_LITE_ALPHA = 0.3;
/** the automatic rate's start by the hardware's tier (tier.ts: 0 software … 4 high-end) — then by the measure */
const RASTER_RATE_START = [16, 8, 4, 4, 4] as const;
/** the camera held after moving: the refinement's full passes over which the history hands over to it (at most its samples) */
const HANDOVER_PASSES = 8;
// (the parameters' layout from trace.wgsl's struct Params itself — src/gen/params-layout.ts, generated by scripts/gen-layouts.ts:
// PLAN-J1 J1-0 —: its fields by name, their spans from the WGSL; the hand-made sums of vec4s that placed them retired)
/** the xenon lights' share on the orbiter, facing them (display-referred, by ship.wgsl's dockLamps) */
const XENON_ON_CRAFT = 4;
/** the runways' block after the tiles' (trace.wgsl: Params.runways) */
const RUNWAY_VEC4S = PARAMS_SIZE.runways / 4;
/** the sea's resolved waves after the runways (trace.wgsl: Params.sea) */
const SEA_VEC4S = PARAMS_SIZE.sea / 4;
/** the weather near the camera, last (trace.wgsl: Params.wx) */
const WX_VEC4S = PARAMS_SIZE.wx / 4;
/** the Earth's shadow on the Moon as Danjon draws it: its radius at 45° of latitude, grown by its air */
const DANJON_SCALE = 0.99834 * (1 + 1 / 85);
/** the weather's clouds drift on a noise of this period [m] (trace.wgsl: wxAt) */
const WX_DRIFT_PERIOD = 204800;
/** the ships' wakes near the camera: a count, then eight ships, two each (trace.wgsl: Params.wake, seaWake) */
const WAKE_VEC4S = PARAMS_SIZE.wake / 4;
/** the sea's FFT waves (trace.wgsl: Params.seafft) */
const SEAFFT_VEC4S = PARAMS_SIZE.seafft / 4;
/** our bodies a ray from the mouth's region may meet (trace.wgsl: Params.mouthList) [floats] */
const MOUTH_LIST_AT = PARAMS.mouthList;
/** Mars's season (trace.wgsl: Params.mars — marsFrost, marsDevils; system/mars-season.ts) [floats] */
const MARS_AT = PARAMS.mars;
const PARAM_VEC4S = PARAMS_FLOATS / 4;
/**
 * The sea's twelve wave trains near the camera (trace.wgsl: seaWaves): wavenumbers in whole units of
 * 2π/1024 m on the wind's axes (along, across) — exact from an anchor of whole kilometres, in float32 —,
 * wavelengths 128 m down to 1.5 m, spread ±45° about the wind; their phases' offsets (fixed, scattered).
 */
const SEA_WAVES: { n: [number, number]; phase0: number }[] = [8, 12, 18, 27, 40, 60, 90, 135, 200, 300, 450, 680].map((k, i) => {
  const a = ([0, 25, -20, 35, -30, 15, -40, 30, -15, 45, -35, 20][i]! * Math.PI) / 180;
  return { n: [Math.round(k * Math.cos(a)), Math.round(k * Math.sin(a))], phase0: (i * 2.399963) % (2 * Math.PI) };
});
/** the probe's harmonics as the tracer reads them: 9 × rgb, then the dominant direction */
const SH_BYTES = SH_VEC4S * 16;
const BANDS = { visible: 0, "230GHz": 1, multi: 2 } as const;
const POL_FIELDS = { toroidal: 0, radial: 1, vertical: 2, spiral: 3 } as const;
/** Catalogue star flux per unit 10^(−0.4 m), in Milky Way map units (see scripts/build-sky.ts). */
const STAR_FLUX_SCALE = 1 / 4250;

const FLAG_ADAPTIVE_RK = 1;
const FLAG_ADAPTIVE_SPP = 2;
const FLAG_TEMPORAL = 4;
/** Realtime: samples older than this much simulated time [M] are not shown while time runs. */
const MAX_SAMPLE_AGE = 1.5;
const FLAG_INTERLEAVED = 8;
/** the clear sky's light's period [frames] (encodeSkyAmbient) */
const SKY_EVERY = 3;
/** the parameters' raster bit for the stars drawn at their own pixels (trace.wgsl RASTER_STARS_FLAG) */
const RASTER_STARS_FLAG = 512;
/** the catalogue's stars at most (trace.wgsl shadeStars: a thread a star — 119 614 HYG/Hipparcos) */
const STARS_MAX = 120_000;
/** the frames the open sea's kernel keeps running after the last open sea seen (its stamp read back every SEA_PROBE_FRAMES) */
const SEA_OPEN_UNSEEN_FRAMES = 60;
/** P.seafft[0].x when the open sea's kernel runs (renderer encodeLite, trace.wgsl shadeWater) */
const SEA_OPEN_FLAG = new Float32Array([2]);
/** the sky's discs drawn at most (renderer.skyDiscs, discRects; trace.wgsl main's layers) */
const SKY_DISCS_MAX = 4;
/** the light meter's period [frames] (encodePost) */
const METER_EVERY = 4;
/** how often the raster's sea is probed (renderer.seaProbeFor) [frames]; how long unseen before its FFT stops */
const SEA_PROBE_FRAMES = 15;
const SEA_UNSEEN_FRAMES = 120;
/** the calibrated night (Q2), over the full sunlight's irradiance (100 000 lux): the night sky's floor (trace.wgsl EARTH_NIGHT,
 *  ~0.01 lux), the full Moon at the zenith (EARTH_MOON, 0.25 lux), the eye's adaptation limit (~1 lux: below it the scene
 *  shows darker as it is darker), the cities' lights' radiance over a sunlit white's */
const NIGHT_ILLUMINANCE = 1e-7;
const MOON_ILLUMINANCE = 2.5e-6;
const EYE_ADAPTATION = 1e-5;
const CITY_LIGHTS = 2e-5;
/** (NU5) a lit town's heart's own light as the eye adapts to it, over the full sunlight's: ~3 lux of lamps and windows round
 *  the camera (a city street's lit ground 0.6 cd/m², VIIRS's — CITY_LIGHTS —, its facades' windows over it) */
const CITY_ADAPTATION = 3e-5;
/** the twilight sky's light on a horizontal ground over the full sunlight's, by the Sun's height [°] (tabulated horizontal
 *  illuminance: 400 lux at sunset, 3.4 at the civil twilight's end, 0.008 at the nautical's, 0.0007 at the astronomical's) */
const TWILIGHT: [number, number][] = [
  [0, 400],
  [-1, 250],
  [-2, 150],
  [-3, 80],
  [-4, 35],
  [-5, 12],
  [-6, 3.4],
  [-8, 0.4],
  [-10, 0.04],
  [-12, 0.008],
  [-15, 0.002],
  [-18, 0.0007],
];
export function twilightIlluminance(elDeg: number): number {
  if (elDeg >= 0) return 400 / 1e5;
  for (let i = 1; i < TWILIGHT.length; i++) {
    const [e1, l1] = TWILIGHT[i]!;
    if (elDeg >= e1) {
      const [e0, l0] = TWILIGHT[i - 1]!;
      const f = (elDeg - e0) / (e1 - e0);
      return 10 ** (Math.log10(l0) + f * (Math.log10(l1) - Math.log10(l0))) / 1e5;
    }
  }
  return 0;
}
/** the exposure under which the stars are splatted (encodeStars): a day's sky (EV 14.6) hides them */
const STARS_MIN_EV = 15.5;
/** realtime pass under the temporal reprojection: rays prefiltered over their pixel, not their block */
const FLAG_REPROJECT = 16;
/** the far field's LUT is there (trace.wgsl: farLut) */
const FLAG_LUT = 32;
const FLAG_AERIAL = 64; // (trace.wgsl FLAG_AERIAL: the aerial perspective's table written this frame)
const FLAG_CLOUD_AMORTISED = 128; // (trace.wgsl: the clouds' march a texel in four this frame — Q5 VIPER C2)
/** (PLAN-J5 J5-1, a measure) trace.wgsl FLAG_CLOUD_LIGHT_OFF: the clouds' sunward march off at run time, its code compiled — renderer.cloudLightRuntimeOff */
const FLAG_CLOUD_LIGHT_OFF = 256;
const FLAG_CLOUD_DIAGONAL = 512;
const FLAG_CLOUD_WIND_JUMP = 1024;
/** the features under which the far field's LUT is not used: radio, polarization, jet, hot spot, hot flow,
 *  the wormhole, bodies — what a ray between two clean samples could meet unseen */
const LUT_BLOCKERS = 1 | 2 | 4 | 8 | 16 | 32 | 128;
/** the flight's shake the cockpit's mask allows for [px]: its line of sight's turn, its up's roll (in its margin) */
const SHAKE_PX = 10;
/** the aerial perspective's table: directions across the image, slices along them (trace.wgsl AP_Z) */
const AERIAL_SIZE: [number, number, number] = [96, 54, 32];

/**
 * Bun's dev server sometimes serves a `type: "text"` import as an asset URL after a hot reload
 * (the production bundle inlines it). Accept both.
 */
async function wgsl(src: string): Promise<string> {
  if (/^(\/|https?:)\S*\.wgsl$/.test(src.trim())) return (await fetch(src.trim())).text();
  return src;
}

// (the sky's assets fetched before Renderer.create() even returns: their megabytes download while
// the shaders compile; loadSky consumes the buffers, wrapped back as Responses for its loaders)
const skyPrefetch = new Map<string, Promise<ArrayBuffer>>();
/** the sky's prefetch settled (its downloads in or failed): what the downloads ahead of need wait for — they
 *  would otherwise share the link with it and hold the real sky back (PLAN-TITRE-AAA E0) */
let skyPrefetched: Promise<unknown> = Promise.resolve();
/** Resolves once the sky's prefetch has settled, and at least `ms` from now. */
export const afterSkyPrefetch = (ms: number) => Promise.all([skyPrefetched, new Promise((r) => setTimeout(r, ms))]).then(() => {});

/**
 * Starts the sky's downloads (the Gaia map, the star catalogues) ahead of loadSky — idempotent. `after`: they
 * begin once it settles (the ephemerides: needed first, not to share the link with these 7 MB), loadSky waiting
 * on them meanwhile rather than fetching them again.
 */
export function prefetchSkyAssets(get: (url: string, id: string) => Promise<Response>, after: Promise<unknown> = Promise.resolve()): void {
  const gate = after.then(
    () => {},
    () => {},
  );
  for (const [url, id] of [
    [milkyWayUrl, "sky"],
    [starLodUrl, "stars"],
    [starCatalogueUrl, "stars"],
  ] as const) {
    if (skyPrefetch.has(url)) continue;
    const p = gate.then(() => get(url, id)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${url}: ${r.status}`))));
    void p.catch(() => {
      if (skyPrefetch.get(url) === p) skyPrefetch.delete(url);
    });
    skyPrefetch.set(url, p);
  }
  skyPrefetched = Promise.allSettled(skyPrefetch.values());
}

/**
 * A prefetched asset as a fresh Response, or null. One-shot: the first call takes the download over
 * (the map forgets it — no megabytes retained after loadSky), so a second call for the same URL — a
 * second loadSky — gets null and fetches through the normal path.
 */
function prefetched(url: string): Promise<Response> | null {
  const pending = skyPrefetch.get(url);
  skyPrefetch.delete(url);
  return pending?.then((buf) => new Response(buf)) ?? null;
}

/** Retry a failed speculative request once through the normal loading path. */
function skyAsset(url: string, id: string): Promise<Response> {
  return prefetched(url)?.catch(() => loading.fetch(url, id)) ?? loading.fetch(url, id);
}

export function halfToFloat(h: number): number {
  const s = h & 0x8000 ? -1 : 1;
  const e = (h >> 10) & 0x1f;
  const m = h & 0x3ff;
  if (e === 0) return s * m * 2 ** -24;
  if (e === 31) return m ? NaN : s * Infinity;
  return s * (1 + m / 1024) * 2 ** (e - 15);
}

/** Order in which the offsets of a block×block tile are visited (greedy farthest point on the torus). */
export function interleaveOrder(b: number): [number, number][] {
  const cells: [number, number][] = [];
  for (let y = 0; y < b; y++) for (let x = 0; x < b; x++) cells.push([x, y]);
  if (b === 1) return cells;
  const order: [number, number][] = [cells.splice(Math.floor(cells.length / 2), 1)[0]!];
  while (cells.length) {
    let best = 0;
    let bestD = -1;
    cells.forEach(([x, y], i) => {
      let d = Infinity;
      for (const [ox, oy] of order) {
        const dx = Math.min(Math.abs(x - ox), b - Math.abs(x - ox));
        const dy = Math.min(Math.abs(y - oy), b - Math.abs(y - oy));
        d = Math.min(d, dx * dx + dy * dy);
      }
      if (d > bestD) {
        bestD = d;
        best = i;
      }
    });
    order.push(cells.splice(best, 1)[0]!);
  }
  return order;
}

export interface OfflineOptions {
  width: number;
  height: number;
  spp: number;
  tolerance: number; // adaptive RK4 local error tolerance (0 = fixed heuristic steps)
  eps: number; // heuristic step scale (upper bound when adaptive)
  maxSteps: number;
  noiseThreshold: number; // relative standard error at which a pixel stops sampling (0 = off)
  minSpp: number;
  shutter: number; // motion-blur exposure [M]
  budgetMs: number; // GPU time per frame
  /** the image's profile (display.wgsl cameraLook): absent, the live view's when the job starts — the image as the screen shows it */
  look?: "camera" | "neutral";
}

export interface OfflineStatus {
  width: number;
  height: number;
  progress: number; // 0..1
  spp: number;
  targetSpp: number;
  elapsed: number; // s
  eta: number; // s
  paused: boolean;
  done: boolean;
  error?: string;
}

export interface FrameStats {
  phase: "realtime" | "converging" | "converged" | "offline";
  block: number;
  spp: number;
  gpuMs: number;
  width: number;
  height: number;
  targetSpp?: number;
  qualityError?: string;
  offline?: OfflineStatus;
}

/** one frame of renderer.traceColumn's capture (staging buffers, the frame's stamp and valid stamp) */
interface ColFrame {
  acc: GPUBuffer;
  res: GPUBuffer;
  tem: GPUBuffer;
  mom: GPUBuffer;
  st: GPUBuffer;
  stamp: number;
  validFrom: number;
}

interface Target {
  width: number;
  height: number;
  /** the ground's ambient occlusion at half its size (Q4 L2a — system/gtao.ts; bound where the device takes it) */
  ao: GPUTexture | null;
  accum: GPUBuffer;
  moments: GPUBuffer;
  /**
   * the occlusion depth the raster passes test against (one f32 [M] a pixel; post.wgsl occlusion, after the
   * temporal pass: fresh each frame — a stale pixel's own depth is the ground a trunk now covers)
   */
  sceneDepth: GPUBuffer;
  /** its pass's bind group (made on first use) */
  sceneDepthBind: GPUBindGroup | null;
  /** the occlusion depth's with the cloud pass's clouds (post.wgsl occlusion), made again with its textures */
  sceneDepthCloudBind?: { tex: GPUTexture; bind: GPUBindGroup };
  /** the main trace pass's bind group holding the raster patch's distance texture of this frame (made when it changes) */
  hintBind?: { tex: GPUTexture; bind: GPUBindGroup };
  /** the cloud pass's buffers (half the target's size), their write bind group, and the tracer's bind group for the pass
   *  itself (the raster's distances bound, the buffers' stand-ins) — trace.wgsl clouds, system/cloud-pass.ts */
  cloudA?: GPUTexture;
  cloudB?: GPUTexture;
  cloudWrite?: GPUBindGroup;
  cloudBind?: { tex: GPUTexture; bind: GPUBindGroup };
  /** this frame's march (the pass writes it), the history kept, whether it holds a frame, its pass's bind group */
  cloudCurA?: GPUTexture;
  cloudCurB?: GPUTexture;
  cloudHistA?: GPUTexture;
  /** the history's distances (post.wgsl cloudTemporal: the cloud's distance averaged with its light) */
  cloudHistB?: GPUTexture;
  cloudHistValid?: boolean;
  cloudTemporalBind?: { buf: GPUBuffer; bind: GPUBindGroup };
  stamps: GPUBuffer;
  gather: GPUBuffer;
  hdr: GPUTexture;
  bloomTex: GPUTexture;
  bloomLevels: number;
  resolveBuf: GPUBuffer;
  /** where the Ranger was drawn in this target's image (x, y, w, h; w = 0: not drawn) — the bloom's source */
  shipRect: GPUBuffer;
  /** the lens flare's meter: its uniform (exposure, level) and result (mean excess, centroid) */
  flare: { u: GPUBuffer; out: GPUBuffer; bind: GPUBindGroup | null };
  /** the image through the depth of field (made when it is first on) */
  dof: { tex: GPUTexture; buf: GPUBuffer; bind: GPUBindGroup; endTex: GPUTexture } | null;
  polAcc: GPUBuffer; // Σ Stokes Q, U per pixel
  /** shadeLite's surfaces for its finishing pass (tracer-source.ts withLiteSplit) and their bind groups — made at the first lite pass */
  liteOut?: GPUTexture;
  /** the screen's water tiles' list, compacted each frame — its count the water's kernels' indirect dispatch (renderer
   *  encodeWaterTiles) */
  waterTiles?: { out: GPUBuffer; u: GPUBuffer; bind: GPUBindGroup; n: number };
  /** the ground's tiles by kernel (system/lite-tiles.ts) */
  liteTiles?: LiteTileLists;
  liteBinds?: {
    lut: GPUTexture | null;
    lite: GPUBindGroup;
    finish: GPUBindGroup;
    mat?: GPUBindGroup;
    light?: GPUBindGroup;
    water?: GPUBindGroup;
    waterFinish?: GPUBindGroup;
  };
  /** the deferred ground's material record (trace.wgsl matOut/matIn — withLiteDeferred) */
  liteMat?: GPUTexture[];
  /** the catalogue stars splatted by a realtime frame (R8: 3 × u32 fixed point per pixel; live view only) */
  stars: GPUBuffer;
  polGrid: GPUBuffer; // per tick cell Σ I, Q, U, n
  polGridBuf: GPUBuffer; // cell px, grid W, grid H, image W
  polGridPass: GPUBindGroup;
  beam: { level: number; tex: GPUTexture; buf: GPUBuffer; h: GPUBindGroup; v: GPUBindGroup } | null;
  denoise: { tex: GPUTexture; bufs: GPUBuffer[]; binds: GPUBindGroup[] } | null;
  /** the temporal reprojection's history (ping-pong) and its uniform (made on first use, live only) */
  /**
   * the temporal reprojection's history (ping-pong: idx the latest), its pre-exposure; held: the camera
   * stopped after moving, the refinement handed over to (the other image holds the hand-over, idx the
   * history it started from)
   */
  temporal: {
    hist: GPUTexture[];
    /** the ground's albedo history beside it (post.wgsl temporal, RASTER_DETAIL: r the albedo's luminance, g its coverage),
     *  ping-pong with hist; albOk: the one at idx was written with hist's — not after a copy, a hand-over, a resize */
    alb: GPUTexture[];
    albOk: boolean;
    buf: GPUBuffer;
    binds: GPUBindGroup[];
    /** the motion texture its binds read (PLAN-J1 J1-2: the raster's, or the 1 × 1 stand-in) and the frame before's, and how
     *  they are made again */
    motion: GPUTexture;
    motionPrev: GPUTexture;
    /** the identity its binds read and the frame before's (PLAN-J1: the history's rejection by identity — stand-ins when off) */
    ident: GPUTexture;
    identPrev: GPUTexture;
    mkBinds: (motion: GPUTexture, prev: GPUTexture) => GPUBindGroup[];
    idx: number;
    valid: boolean;
    pre: number;
    held: boolean;
    moving: boolean;
    /** the hand-over's first frame stamp: the pixels drawn since are the refinement's */
    from: number;
    /** the splatted stars over history k, into the image (post.wgsl stars) */
    starBinds: GPUBindGroup[];
  } | null;
  /** the camera's motion blur: its image and pass (on first use) — post.wgsl motionBlur */
  blur: { tex: GPUTexture; bind: GPUBindGroup; motion: GPUTexture } | null;
  /**
   * the temporal upsampling (post.wgsl taau — live, rendered under the canvas): its history at the canvas's size (ping-
   * pong: idx the latest), the image the display shows, its uniform, bind groups (by history and the native one read),
   * the display's bind groups on its image; on: drawn this frame (the display reads it)
   */
  taau: {
    w: number;
    h: number;
    hist: GPUTexture[];
    out: GPUTexture;
    buf: GPUBuffer;
    binds: Map<string, GPUBindGroup>;
    idx: number;
    valid: boolean;
    on: boolean;
    displayBinds: Map<GPURenderPipeline, GPUBindGroup>;
  } | null;
  /** the far field's LUT (live target): a ray every 8 pixels — directions + shift, clean flags */
  lut: { tex: GPUTexture[]; w: number; h: number; write: GPUBindGroup; read: GPUBindGroup } | null;
  traceBind: GPUBindGroup;
  /** the same, the light-probe buffer swapped for the planets' probe */
  probeBind: GPUBindGroup;
  postPasses: { pipeline: GPUComputePipeline; bind: GPUBindGroup; w: number; h: number; label?: string }[];
  displayBinds: Map<GPURenderPipeline, GPUBindGroup>;
}

interface OfflineJob {
  target: Target;
  settings: Settings;
  time: number;
  opts: OfflineOptions;
  sampleIndex: number;
  bandY: number;
  bandRows: number;
  elapsed: number; // active seconds
  lastTick: number;
  paused: boolean;
  done: boolean;
  error?: string;
  shown: boolean;
  /** the terrain tiles drawn when it started (EarthTiles.stamp): restarted when more come in */
  tiles: number;
  surface: number;
  scenery: number;
  /** the quality kernel failed: the error control off, the fixed steps for the whole job (no mix) */
  fixedSteps?: string;
  /** its image's profile is Camera (opts.look, else the live view's when it started — writeDisplay) */
  look: boolean;
}

/** Trees and buildings stand above the ground [m]: the nearest scenery's distance taken this much under the camera's height. */
const SCENERY_TOP_M = 60;
/** (J9) the near trees' shadow casters drawn again once the camera has moved this far [m] (their hand-over band ±4 m at 80 m) */
const NEAR_TSM_STEP_M = 8;
/** (J9) … and this often per unit of wind [Hz]: forest.wgsl forestSwayAt's crowns move at most ~0.45 m/s per unit (its amplitude
 *  min(0.02 h, 0.5) m at 1.2/√h Hz, the most at h = 25 m), a quarter of the map's 0.88 m texel in ~0.5 s */
const NEAR_TSM_SWAY_HZ = 2;

/** The camera's eye on its near body's axes [its radii] (float64): where the tracer's rays start (trace.wgsl nearCam). */
/** The relief's shadow map's axes (encodeSunShadow, encodeBodySunShadow): right across the Sun L and the vertical — any
 *  perpendicular when the Sun stands overhead —, up across the Sun and right. */
function sunAxes(L: Vec3, up: ArrayLike<number>): { r: number[]; u: number[] } {
  let r = [L[1] * up[2]! - L[2] * up[1]!, L[2] * up[0]! - L[0] * up[2]!, L[0] * up[1]! - L[1] * up[0]!];
  let rl = Math.hypot(...r);
  if (rl < 1e-6) {
    r = [L[1], -L[0], 0];
    rl = Math.hypot(...r) || 1;
  }
  r = r.map((x) => x / rl);
  const u = [r[1]! * L[2] - r[2]! * L[1], r[2]! * L[0] - r[0]! * L[2], r[0]! * L[1] - r[1]! * L[0]];
  return { r, u };
}

function bodyEye(near: { centre: Vec3; axes: Vec3[] }): Vec3 {
  return near.axes.map((a) => -(a[0]! * near.centre[0] + a[1]! * near.centre[1] + a[2]! * near.centre[2])) as Vec3;
}

/** The camera's place on its near body, in metres along the body's own axes (mPerM: metres per M): a rotation of the view leaves it unchanged. */
function placeOnBody(near: { centre: Vec3; radius: number; axes: Vec3[] }, mPerM: number): Vec3 {
  return bodyEye(near).map((x) => x * near.radius * mPerM) as Vec3;
}

/** the Sun's turn on the near body's axes [rad] past which the craft's light probe is written over whole (renderer probeDrift) */
const PROBE_SUN_JUMP = (0.25 * Math.PI) / 180;

/** Edmunds's water: turquoise on its shelves, blue where it is deep, as its far sea is drawn (trace.wgsl edmunds' coastWater) — fine rock in suspension,
 *  a glacier lake's: it gives back far more blue and green than the Earth's coasts */
const EDMUNDS_WATER: NearSeaView["sea"]["look"] = { absorption: [0.36, 0.05, 0.035], scattering: [0.03, 0.055, 0.06] };
/** how far its ground is white-balanced to its star (trace.wgsl bodyLite: wbAmt) */
/** how wide the spacecraft's jets strike the water [m]: the Ranger's hull, near enough the Lander's */
const SPACE_SPAN_M = 9;
const EDMUNDS_WB = 0.28;

export class Renderer {
  private device: GPUDevice;
  private context: GPUCanvasContext;
  private tracePipeline: GPUComputePipeline | null = null; // realtime kernel, every feature (the general one: compiled after the scene's own)
  private qualityPipeline: GPUComputePipeline | null = null; // + error-controlled integrator (compiled in the background)
  private traceLayout: GPUBindGroupLayout;
  private rasterHint = false;
  private rasterDummy: GPUTexture | null = null;
  private displayPipeline!: GPURenderPipeline; // SDR canvas (preferred format) — set from the async compile (auxCompiled)
  private sdrFormat: GPUTextureFormat;
  private hdrActive = false;
  private export8Pipeline: GPURenderPipeline | null = null;
  private export8Compile!: AsyncResource<GPURenderPipeline>;
  private export16Pipeline!: GPURenderPipeline;
  private postResolve!: GPUComputePipeline;
  private postGatherH!: GPUComputePipeline;
  private postDown!: GPUComputePipeline;
  private postDownShip!: GPUComputePipeline;
  private postDof!: GPUComputePipeline;
  private postFlare!: GPUComputePipeline;
  /** (bound where a target has no depth-of-field image yet) */
  private dofDummy: GPUTexture;
  private occlusionCloudDummy?: GPUTexture;
  private postUp!: GPUComputePipeline;
  private postPolGrid!: GPUComputePipeline;
  private postBeamH!: GPUComputePipeline;
  private postAtrous!: GPUComputePipeline;
  private postTemporal!: GPUComputePipeline;
  private postTaau!: GPUComputePipeline;
  /** the cloud pass's history (post.wgsl cloudTemporal — docs/PLAN-NUAGES-AAA.md N1b) */
  private postCloudTemporal: GPUComputePipeline | null = null;
  private cloudCT: GPUBuffer | null = null;
  private postMotion!: GPUComputePipeline;
  private postOcclusion!: GPUComputePipeline;
  private postStars!: GPUComputePipeline;
  private noise3d!: GPUTexture;
  /** the giants' turbulence tile (system/giant-tile.ts: PLAN-PLANETES-AAA P9 G8) in the noise texture: baked once a giant is
   *  near (its finer maps' reach), the time its bake took [ms] — on the clock and the GPU's */
  giantTile: { state: "none" | "baking" | "done"; ms: number; gpuMs: number } = { state: "none", ms: 0, gpuMs: 0 };
  /** the camera's anchor on the Earth's squashed axes [radii] (params 67: float32), null away from the Earth */
  private nearAnchor: Vec3 | null = null;
  /** the camera on the near body as the tracer has it this frame (PLAN-PLANETES-AAA P11 D5 — the giants' thunder, their
   *  flashes the shader's to the millisecond: system/giant-clouds.ts): the body, the camera on its axes [its radii, z
   *  squashed as the shader's], its metres a radius, the seconds clock (Params.zamo2.z); null: no near body */
  nearCamera: { id: string; c: Vec3; mR: number; tc: number; flow: GiantFlowClock } | null = null;
  private noiseSampler!: GPUSampler;
  private postBeamV!: GPUComputePipeline;
  /** the display's and the post chain's pipelines (async compiles, awaited with the tracer's core) */
  private auxCompiled: Promise<void>;
  private params = new ArrayBuffer(PARAM_VEC4S * 16);
  /** The spaceship carrying the camera, and the light probe that lights it. */
  readonly ship: ShipRenderer;
  readonly endurance: EnduranceRenderer;
  private enduranceLoading: Promise<void> | null = null;
  /** The International Space Station on its real orbit (station.ts, system/iss.ts). */
  readonly station: StationRenderer;
  /** The James Webb Space Telescope on its Sun–Earth L2 Halo orbit (jwst.ts, system/jwst.ts). */
  readonly jwst: JwstRenderer;
  /** SOHO about the Sun–Earth L1 (soho/renderer.ts, system/soho.ts), and what its visit shows of it (soho/pose.ts) */
  readonly soho: SohoRenderer;
  sohoLook: SohoLook = { ...SOHO_LOOK };
  /** Brand's Camp 3D outpost on Edmunds (-4° S, 123° E — camp.ts, lazily prepared within 50 km). */
  readonly camp: CampRenderer;
  /** Lot 5: AAA volumetric 3D clouds, rain shafts & valley fog on Edmunds (driven by Earth's full weather system). */
  readonly edmundsClouds: EdmundsCloudsRenderer;
  /** Lot 6: Procedural 3D K2 trees & forests on Edmunds (12 real 3D tree models from assets/trees/trees.bin). */
  readonly edmundsForest: EdmundsForestRenderer;
  /** one depth for the raster layers drawn after the occlusion depth (Edmunds' decors, forest, camp — PLAN-EDMUNDS-AAA E1) */
  readonly layerDepth: LayerDepth;
  /** Lots 7 & 8: Procedural stone arches, hoodoos, geysers, cascades, Wolf Edmunds' crash site, science stations & gliders. */
  readonly edmundsProps: EdmundsPropsRenderer;
  private edmundsWx: { wx: Float32Array; rain: number; wind: number; drift: Vec3; altKm: number } | null = null;
  readonly characterRenderer: CharacterRenderer;
  character: PlanetCharacter | null = null;
  /** the camera's place on one of Gargantua's worlds as the controller holds it, body-fixed [m] (controller/rig.ts cameraBodyPos):
   *  the ground patch from it, not from the map's coordinates 2 026 M from the hole — their last bits shook the ground */
  camBody: { body: string; qM: Vec3 } | null = null;
  private stationLoading: Promise<void> | null = null;
  /** the disk's reference luminance (log10 Y) of the last frame's parameters: the stars' scale */
  private walkStamp = -1;
  /** when the light probe last ran [ms, performance.now()]: the astronaut reads it while it is fresh */
  private envAt = -Infinity;
  /** the probe's and the vessel's shadow map's views, as the astronaut binds them (made once) */
  private characterViews: { env: GPUTextureView; shadow: GPUTextureView } | null = null;
  /** the key light's direction the astronaut was last lit from (camera axes) */
  private characterSun: Vec3 | null = null;
  private lastLogY = 0;
  /** the last frame's bodies (the stars' radius, temperature, brightness) */
  private lastBodies: GpuBody[] = [];
  /** the camera frame and time of the last image traced (the Endurance is drawn with them) */
  private lastCam: CameraFrame | null = null;
  private lastTime = 0;
  /** GPU time per pass (timestamp queries; off unless switched on) */
  readonly prof: GpuProfiler;
  private envPipeline: GPUComputePipeline | null = null;
  private envReset = true;
  /** frames left of a spread reset (every texel written over, one of each 2×2 block a frame) */
  private envSpread = 0;
  // the Ranger's light probe: what it saw last frame (unit vectors from the camera to what lights it,
  // world axes; its velocity; its place around the hole), to size its running mean
  private probeSeen: { side: string; things: Map<string, Vec3>; beta: Vec3; er: Vec3; time: number; sky: number } | null = null;
  /** the Sun's direction (probe's axes) when the probe was last written over whole (probeDrift: a jump of the clock) */
  private probeSunAt: Vec3 | null = null;
  /** (a measuring lever) false: a jump of the Sun not written over (the probe stale for minutes after a 5-minute clock jump), as before
   *  14 Nov 2026 */
  probeSunJump = true;
  /** the camera's axes (right, up, forward) in the Ranger's probe's axes */
  private shipProbeAxes: [Vec3, Vec3, Vec3] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  private envPhase = 0;
  /** the ship probe's refresh this frame: every texel (1), one of each 2×2 (2) or 4×4 (4) block */
  private envStride = 1;
  /** run it every nth frame (slow changes: 4) */
  private envEvery = 1;
  private envTick = 0;
  private shipLoading: Promise<void> | null = null;
  /** Where the camera sits on the ship now (the app sets it every frame: it moves between attach points). */
  shipPose: MountPose | null = null;
  /**
   * The flown ship seen from a spectator (controller/spectator.ts): its axes in the view camera's and its
   * origin there [m], its distance [m] — drawn within 20 km; null: the view is the ship's.
   */
  shipPlace: { S: M3; t: Vec3; dist: number } | null = null;
  /**
   * The flown ship (not a spectator's: main.ts): its body, its place on the body's axes [its radii] and its
   * height [km] — a prefetch hint only: the Earth's and a world's finer maps kept for the ground under its gear,
   * and the terrain tiles round it while the view is off the Earth's near patch. What is streamed and drawn
   * (tiles, surface, scenery) and where the rays start is the camera's.
   */
  shipFocus: { body: string; c: Vec3; altKm: number } | null = null;
  /** PLAN-J2 J2-2: the craft the free camera follows (main.ts subjectFocus) — its ground held as the flown craft's */
  subjectFocus: { body: string; c: Vec3; altKm: number } | null = null;
  /** our own craft flown on by its autopilot while another player is followed (game/heldcraft.ts): its ground held too, far from the view */
  heldFocus: { body: string; c: Vec3; altKm: number } | null = null;
  /** its ground held (true); false: the flown craft's alone, as before (the e2e's comparison — j2-contact-camera, phase ai) */
  anchorSubject = true;
  /**
   * CM3 (docs/PLAN-CHARGEMENT-MONDE.md): where a launch or a voyage will start, known before the craft is there (main.ts: the
   * title's free flight or walk, the voyage G's goal) — the Earth's place on its axes [equatorial radii], its height [km]: read
   * as the ship's focus when there is none (the Earth's high maps, the relief's windows round it while the view is off the
   * Earth's near patch). null: none.
   */
  departure: { body: "earth"; c: Vec3; altKm: number } | null = null;
  /** on foot: the view is the astronaut's — the ground and the scenery follow the view, not the vessel left on the ground */
  onFoot = false;
  /** the camera's velocity over the Earth's ground [m/s, on its axes] (the streaming's lead; null: off the Earth) */
  streamVelocity: Vec3 | null = null;
  /** the velocity over the Earth's ground [m/s, on its axes] of what carries the camera — the flown ship, its
   *  views riding with it (set by the app; null otherwise): the sim's own, true with the clock held */
  carrierVelocity: Vec3 | null = null;
  /** the camera's last place on the Earth [its radii] and when [ms]: its velocity measured from frame to frame */
  private eyeTrack: { c: Vec3; at: number } | null = null;
  streamingState = { leadM: 0, lookAheadSeconds: 6, gazeM: 0 };
  /** Whether a craft is drawn in this image, ours or another's: the one answer for the pass that draws it and for all that read its image after. */
  private craftDrawn(s: Settings) {
    return (s.ship || this.craftsShown) && this.ship.ready && !this.debugSkipShip;
  }
  /** The craft's image in this target, for what is laid over it, under it or round it; null: none drawn now — the image is still the last one's, whose
   *  outline showed round nothing (31 Dec 2026, the Golden Gate filmed on a rented card; tests/craft-image.test.ts, e2e craft-hidden). */
  private craftImage(t: Target, s: Settings) {
    if (!this.craftDrawn(s)) return null;
    const c = this.ship.target(t.hdr);
    return { image: c.resolved, scene: c.scene, rect: this.ship.rectFor(t.hdr), dist: c.box?.mot ?? null };
  }
  /** the spectator's view holds the flown ship (near enough to draw) */
  private get shipInView() {
    return !!this.shipPlace && this.shipPlace.dist < 2e4;
  }
  /**
   * The camera's velocity over the Earth's ground [m/s, on its axes], from its eye's place frame to frame (eye: on
   * the Earth's axes [its radii]; null: off it) — the ship's, a spectator's, a free camera's or a time warp's alike.
   * Smoothed over a quarter second; a jump (a teleport, a cut — faster than 12 km/s) starts it again from rest.
   */
  private cameraGroundVelocity(eye: Vec3 | null): Vec3 | null {
    if (!eye) {
      this.eyeTrack = null;
      return null;
    }
    const now = this.frameMs(),
      last = this.eyeTrack,
      v = this.streamVelocity ?? ([0, 0, 0] as Vec3);
    this.eyeTrack = { c: [...eye], at: now };
    // (riding with the ship: its velocity — a still image of a flight keeps its lead; measured, a held clock read 0)
    if (this.carrierVelocity) return [...this.carrierVelocity] as Vec3;
    if (!last) return [0, 0, 0];
    const dt = (now - last.at) / 1000;
    if (dt <= 0) return v;
    const step = eye.map((x, i) => ((x - last.c[i]!) * WGS84_A) / dt) as Vec3;
    if (dt > 0.5 || Math.hypot(...step) > 12000) return [0, 0, 0];
    const k = Math.min(1, dt / 0.25);
    return v.map((x, i) => x + (step[i]! - x) * k) as Vec3;
  }
  /**
   * Cinematic liquid throat: its clock [s] (advanced by the app, or by the video renderer) and the
   * splash left where the camera last went through (centre on the throat, clock then).
   */
  water = { clock: 0, splash: [0, 0, 1] as [number, number, number], splashAt: -1e9, side: 0 };
  private paramsF = new Float32Array(this.params);
  private paramsU = new Uint32Array(this.params);
  /** the weather near the camera's block of the params, as the kernel reads it (Params.wx: WX_VEC4S vec4s) */
  get weatherBlock(): Float32Array {
    return this.paramsF.subarray(PARAMS.wx, PARAMS.wx + PARAMS_SIZE.wx);
  }
  private paramBuf: GPUBuffer;
  private displayBuf: GPUBuffer;
  /** the blackbody's LUT, then the synchrotron's (one binding: the tracer's storage buffers are counted) */
  private bgTexture: GPUTexture;
  private mwTexture: GPUTexture;
  private starLodTexture: GPUTexture;
  /** the lens's dust (display.wgsl: lensDirtGlow) — black until loaded */
  private lensDirt: GPUTexture;
  /** the solar system's maps and Saturn's rings (placeholders until loaded, on first use) */
  private planetMaps: PlanetMaps;
  private mapsRequested = false;
  /** the Earth's maps (placeholders until loaded; the finer ones when the camera comes near it) */
  private earthMaps: EarthMaps;
  /** the clouds of the day over the Earth (PLAN-CIEL C2, system/day-clouds.ts): the real weather's, in
   *  the night cube's green — the day they are of (its date, its satellite layer), null: none in */
  dayCloudsOf: { date: string; layer: string; next: string | null; key: string } | null = null;
  /** the days' mosaics kept (new maps of the Earth, another half hour of the game: mixed again without fetching them again) —
   *  the two of the pair in force at most and the one before */
  private dayCloudsImages = new Map<string, { layer: string; img: ImageBitmap }>();
  /** the day being fetched, and a failure's (retried five minutes on) */
  private dayCloudsJob: string | null = null;
  private dayCloudsFail: { date: string; at: number } | null = null;
  /** off: the fixed map of clouds even with the real weather (a script's switch, an A/B) */
  dayCloudsOn = true;
  /** (Q5 C5) the next day's mosaic mixed in by the time after each region's pass (off: the game's day's alone — an A/B) */
  dayCloudsMixOn = true;
  /** the Moon's sunlight left by the Earth's shadow, over its disc (1: no lunar eclipse — PLAN-CIEL C6) */
  moonLight = 1;
  /** the Earth's real ground near the camera, streamed (src/system/earth-tiles.ts) */
  readonly earthTiles: EarthTiles;
  /** the near body's horizon maps, baked a band a frame from its finer maps' heights (H1: the Moon) */
  readonly horizonMaps: HorizonMaps;
  /** (H5) the Earth's horizons in 8 directions on the relief cache's levels 4–6 (system/earth-horizons.ts): made with the cache */
  earthHorizons: EarthHorizons | null = null;
  /** T7: the shore's distances (system/earth-shore.ts), with the wash */
  earthShore: EarthShore | null = null;
  /** the Moon's relief tiles round the camera (P6): drawn through the Earth's tiles' binding while the Moon is near */
  readonly moonTiles: MoonTiles;
  readonly earthSurface: EarthSurface;
  readonly earthScenery: EarthScenery;
  private surfaceSampler: GPUSampler;
  /** the sea's FFT waves (null: the device takes no more textures — the trains then), their sampler */
  readonly seaFft: SeaFft | null;
  private seaSampler: GPUSampler;
  /** the sea's state about the camera (the marine model's, else the wind's), the spectrum's key, the waves' clock */
  private marine = new MarineFeed();
  seaState: SeaState | null = null;
  /** a sea imposed (the tests', a scene's: null — the marine model's, else the wind's) */
  seaOverride: SeaState | null = null;
  /** a swell's height imposed [m] (a qualification's heavy sea), else none */
  seaSwell: number | null = null;
  private seaKey = "";
  private seaFftT = 0;
  private seaFftDue = false;
  /** the water the FFT's waves are of (the Earth's deep sea, Miller's knee-deep one) */
  private seaPhys: SeaPhysics = EARTH_SEA;
  /** the choppiness of the FFT's crests */
  private seaLambda = 0.9;
  /** each FFT cascade's Jacobian under which its crests leave foam (seaFftParams; sea/fft-gpu.ts) */
  private seaFoamJ = [-9, -9, -9, -9];
  /** the FFT's cascades computed this frame (the coarsest first: seaFftParams) */
  private seaFftActive = 4;
  /** the sea's surface as a mesh (PLAN-MER-WEBGPU S2): on (an A/B's switch), its frame this frame (seaParams; null: none) */
  seaSurfaceOn = true;
  /** the world's foam (PLAN-MER-WEBGPU S4): on; off — an A/B —, the cascades' own foam as before */
  seaFoamWorldOn = true;
  private seaSurf: {
    tuC: number[];
    tcC: number[];
    up: number[];
    tu: number[];
    tc: number[];
    hc: number;
    Re: number;
    cam: number[];
    abs: number[];
    map: number[];
    fwd: number[];
    weight: number;
    fov: number;
  } | null = null;
  private seaSurfNodes = new Float32Array(SEA_MAX_NODES * 4);
  private seaSurfU = new Float32Array(44);
  /** the camera on the sea's local axes [m] (seaParams), the world foam's frame (seaFftParams) and its last cells */
  private seaCamLocal: [number, number] = [0, 0];
  private seaFoamFrame: FoamFrame | null = null;
  private seaFoamLast: { cells: [number, number, number, number]; u0: number; c0: number } | null = null;
  /** the sea FFT's last parameters (seaFftParams: the cascades' offsets, the count computed) */
  private seaFftLast: Float32Array | null = null;
  /** the sea's anchor this frame [m, float64]: its whole kilometres along the waves' axes, and the camera's height [m] */
  private seaU0 = 0;
  private seaC0 = 0;
  private seaAltM = 0;
  /** the sea's significant height about the camera [m] (the ships' motion — controller/seatraffic.ts) */
  seaHs = 1;
  /** of it, the wind's own waves [m], where they go [rad, clockwise from the north] */
  seaChop = 0;
  seaChopTo = 0;
  /** the Earth's relief as it is in: another number, other heights */
  get reliefStamp() {
    return this.earthTiles.stamp;
  }
  private earthWant: EarthTier | null = null;
  /** the Earth's maps asked light (lightEarthMaps — the night's lights at 1024², the relief map at half its width) */
  private earthLight = false;
  /** the finest Earth tier this GPU's memory held (lowered when one ran out) */
  private earthCap: EarthTier | "none" = "high";
  /** the Earth maps' latest request (an older one landing late is dropped) */
  private earthJob = 0;
  /** the geoid's map in the tracer's table (gpu-tables.ts TABLE_GEOID), once */
  private geoidIn = false;
  /** (R2) the layered air's tables: the air they are for, their builder while in progress */
  private refrKey = "";
  private refrBuilder: RefrTableBuilder | null = null;
  /** the air the tables in the tracer's table are for ("" none yet) */
  refrPublished = "";
  /** the tables used (false: the exponential air's estimate — a measure's A/B) */
  refrTablesOn = true;
  /** (Q5 C1) the Earth's air's transmittance table: its builder while in progress, whether it is in the tracer's table */
  private tlutBuilder: TransmittanceLutBuilder | null = new TransmittanceLutBuilder();
  tlutPublished = false;
  /** (Q5 C3) the day's aerosols the tables in the tracer's table are for (over an ordinary day's), those wanted, and their
   *  source: "cams" (the real weather's, CAMS through Open-Meteo) or "ordinary" */
  tlutAerosols = 1;
  /** the aerosols wanted (over an ordinary day's): the tables being built for them when they differ from tlutAerosols */
  tlutWanted = 1;
  aerosolSource: "cams" | "ordinary" = "ordinary";
  /** the day's aerosols forced (a measure's: an optical depth at 550 nm; null: the weather's) */
  aerosolOverride: number | null = null;
  private aerosolFeed = new AerosolFeed();
  /** the table used (false: Chapman's column — a measure's A/B) */
  tlutOn = true;
  /** (C1, second lot) its multiple scattering used (false: the single scattering's isotropic stand-in — a measure's A/B) */
  msLutOn = true;
  private msPublished = true;
  /** the sea's water map in the tracer's table (gpu-tables.ts TABLE_WATER), once */
  waterIn = false;
  /** the orthophotos' levels last written to the tracer's table (gpu-tables.ts TABLE_ORTHO) */
  private orthoSent: Float32Array | null = null;
  /** the zoom's two windows last written there (TABLE_PHOTO_ZOOM) */
  private photoSent: Float32Array | null = null;
  /** the 2048² photographs' texture in the trace's bind groups: another once a zoom's layers come or go (earth-tiles.ts zoomTexture) */
  private imageryBound: GPUTexture | null = null;
  /** when its disk was last over 12 pixels [ms] */
  private earthSeenAt = 0;
  /** the finer maps of the body near the camera (one at a time), and the one being loaded */
  private hdMap!: HdMap;
  /** the finer maps loading ("name:mode"), and the generation published (each new set of them: H1b, BH-API hdGeneration) */
  private hdLoading: string | null = null;
  hdGeneration = 0;
  /** the world whose finer maps are coming (the loading status), null none */
  get hdLoadingName(): MapName | null {
    return (this.hdLoading?.split(":")[0] as MapName | undefined) ?? null;
  }
  // auto exposure: the light meter (a histogram of the image, read back), its state
  private meterPipeline!: GPUComputePipeline;
  // the cockpit's mask (mask.wgsl): its pipeline, its parameters, whether the live view's moments hold one
  private maskPipeline?: GPUComputePipeline;
  /** the mask's first pass (mask.wgsl cell): each 8 × 8 cell covered whole or not, into the target's maskCells */
  private maskCellPipeline?: GPUComputePipeline;
  private maskCells = new WeakMap<object, GPUBuffer>();
  private maskBuf!: GPUBuffer;
  private maskSet = new WeakMap<object, boolean>();
  /** the realtime frame (frameStamp) the flown craft's own mask was last drawn in; −1: not drawn */
  private ownMaskStamp = -1;
  private histBuf!: GPUBuffer;
  private histStage!: GPUBuffer;
  private meterPending = false;
  /** frames since the light meter last ran (METER_EVERY) */
  private meterTick = 0;
  /** the telescope's spot meter (main.ts sets it each frame): the target's disc — its centre (fractions of the
   *  width, the height) and its radius (a fraction of the height) —, the exposure set by it alone; null: the image's */
  meterSpot: { x: number; y: number; r: number; key?: string; solid?: boolean } | null = null;
  /** what the spot last metered (a target's name; "": none): another one, the exposure found again at once */
  private spotKey = "";
  private spotBuf!: GPUBuffer;
  /** the reading in flight was a spot's */
  private meterSpotUsed = false;
  /** the spot meter's sky behind the target [radiance]: the telescope's black point (0: none) */
  private spotSky = 0;
  /** the spot meter's last reading (the tests') */
  spotRead: { core: number; sky: number; total: number; m: number; gain: number; hist: number[] } | null = null;
  private meterPre = 1;
  private meterSkyUsed = 0;
  /** the meter's sky threshold read at the sky's absolute scale (sky-photometry.ts: not scaled with the exposure) */
  private meterSkyPhysical = false;
  private meterSkyPhysicalUsed = false;
  /** the auto exposure the meter's sky threshold was scaled with */
  private meterEVUsed = 0;
  private meterSky = 0;
  private meterIncident = 0;
  /** the camera near the Earth: the meter reads the image too (a sunset's sky, its lit clouds: not a backdrop) */
  private meterInAir = false;
  /** what the tone map adds before its curve (the film look: 2 stops over) */
  private meterGain = 1;
  /** the shadows kept from "AgX punchy"'s deepening (display.wgsl: agx): a landscape by day */
  private shadowKeep = 0;
  /** a day's landscape exposed over the meter's grey [EV] (space-eye.ts dayRaise) */
  private dayRaiseNow = 0;
  /** (a measure's lever: tests/e2e/probes/day-exposure) the day left at the meter's grey */
  dayRaiseOff = false;
  /** the Camera profile's daylight balance by day, 0 none … 1 whole (display.wgsl DAYLIGHT) */
  dayWhite = 0.6;
  private meterAt = 0;
  /** exposure the meter adds [EV] (auto exposure) */
  autoEV = 0;
  private autoEVSet = false;
  private autoEVDrawn = 0;
  /** when the scene last changed (not the meter's own redraws) [ms] */
  private sceneAt = 0;
  /** the meter asked for the last redraw */
  private evRedraw = false;
  /** called when assets loaded in the background change the image (the loop redraws) */
  onAssets: (() => void) | null = null;
  private catalogue: GPUBuffer;
  private bodyBuf!: GPUBuffer;
  /** the local patch for a body near the camera (off: traced like the others — for comparisons) */
  localPatchOn = true;
  /** re-entry glow on the Ranger: the air's flow in the camera frame, level 0…1 (from the controller) */
  shipPlasma: [number, number, number, number] = [0, 0, 1, 0];
  /** the camera's shake (the air buffeting the craft): the image's offset, a fraction of its size */
  shake: [number, number] = [0, 0];
  /** the flown craft's re-entry: its plasma and heat (ship.ts Reentry) */
  shipReentry: Reentry | null = null;
  /** the Ranger's thrusters firing (ship.ts: Thrust), or null */
  shipThrust: Thrust | null = null;
  /** The map's GPU (ui/map3d/gpu.ts): this device, and the tracer's maps as they stand (no second copy). */
  mapGpuSource() {
    return {
      device: this.device,
      textures: () => ({
        hi: this.planetMaps.hi,
        lo: this.planetMaps.lo,
        rings: this.planetMaps.rings,
        earthDay: this.earthMaps.cube,
        earthNight: this.earthMaps.night,
      }),
    };
  }

  /** the condensation trails (contrails.ts: segments in the ship's frame), or null */
  shipContrails: { data: Float32Array<ArrayBuffer>; n: number } | null = null;
  /** the last frame's local patch (inspection) */
  lastNear: ReturnType<typeof localPatch> = null;
  /** the body near the camera in the last camera frame is the Earth (its sky's and its clouds' shadow passes run then only) */
  private nearEarthNow = false;
  /** the planets' light probes (system/planet-probe.ts), by body id */
  readonly planetProbes = new Map<string, PlanetProbe>();
  private probeBuf!: GPUBuffer;
  private probeStage!: GPUBuffer;
  private probeBusy = false;
  private probeNext = 0;
  private probeAt = -Infinity;
  private bodyData = new Float32Array(MAX_BODIES * BODY_VEC4 * 4);
  private pathCount = 0;
  private pathFate = 0;
  private pathKey: { pts: [number, number, number][]; fate: string; at: number } | null = null;
  private skyBuilder: SkyTextureBuilder;
  private skyReady = false;
  private sampler: GPUSampler;
  private clampSampler: GPUSampler;

  private traceSource: string;
  /** the general tracer (realtime kernel + ship's probe, every feature compiled in): no longer what the
   *  first image waits for — on D3D12 it is minutes of compile (every function inlined), the scene's
   *  specialised kernel a fraction of that. Started once the scene's own has landed (or failed), the
   *  fallback of every later scene whose own is still compiling. */
  private generalCompile!: AsyncResource<[GPUComputePipeline, GPUComputePipeline]>;
  /** no tracer at all could be compiled before the first image (the scene's and the general one failed) */
  onTracerFailure?: (error: Error) => void;
  /** resolved when the first traced frame has completed on the GPU */
  private firstImage: Promise<void>;
  private resolveFirstImage!: () => void;
  /** Optional pipelines compile independently, after the first image or on demand. */
  private qualityCompile!: AsyncResource<GPUComputePipeline>;
  private lutCompile!: AsyncResource<GPUComputePipeline>;
  private lutQCompile!: AsyncResource<GPUComputePipeline>;
  private readonly variantQueue = new CompileQueue(60_000, true);
  private live: Target | null = null;
  private offline: OfflineJob | null = null;

  // live view state
  private frameStamp = 0;
  private epoch = 1;
  /** Oldest frame whose samples may still be shown (≥ epoch): while time runs, older samples are
   *  of a different moment of the flow and would smear it. */
  private validFrom = 1;
  private frameTimes: { stamp: number; time: number }[] = [];
  private sampleIndex = 0;
  private bandY = 0;
  private bandRows = 64;
  /** the refinement's trace pass's GPU time a row, last read back [ms] (0: not timed — no timestamps, or a new size) */
  private bandRowMs = 0;
  private realtimeBlock = 2;
  /** the realtime subsampling of the last realtime frame (one ray per block × block pixels) — the
   *  automatic choice, or the fixed one the settings ask for */
  get realtimeBlockNow() {
    return this.lastBlock;
  }
  private blockMs = new Map<number, { ms: number; at: number }>();
  private lastBlock = 2;
  private interleaveIndex = 0;
  private lastOffset: [number, number] = [0, 0];
  /** frames submitted and not yet done; when the last one finished */
  private inFlight = 0;
  private lastDoneAt = 0;
  /** The GPU has enough to do: the live view keeps two frames in flight (the CPU prepares the next one
   *  while the GPU draws — +60 % frame rate), the offline render one (its bands are sized by their time). */
  private get busy() {
    return this.inFlight >= (this.offline ? 1 : 2);
  }
  /** the live target holds a polarization buffer; the settings want one */
  private livePol = false;
  private wantPol = false;
  /** the display's refresh interval, measured by the main loop [ms] (0: not yet) */
  refreshMs = 0;
  /**
   * The frame time the automatic controls aim for [ms]: the quality's budget fitted to a whole number
   * of display refreshes, a tenth under — 16 ms on a 60 Hz screen is 15 (one refresh: no 30/60 judder),
   * on a 120 Hz one two refreshes, 15 —, and no less than the frame rate cap's interval.
   */
  frameBudget(s: Settings) {
    let b = Math.max(8, governedBudget(s, this.profile));
    const r = this.refreshMs;
    if (r > 4) b = Math.max(1, Math.round(b / r)) * r * 0.9;
    const cap = effectiveFpsCap(s, this.classFpsCap);
    if (cap > 0) b = Math.max(b, (1000 / cap) * 0.9);
    return b;
  }
  /** the last frame's GPU time [ms] */
  lastGpuMs = 0;
  /** the last completed frame drawn with the motion's denser rays (motionBlock): its time not the block's nor the
   *  scale's — the dynamic resolution (main.ts) and the automatic block (adaptBlock) leave it out */
  lastFrameDense = false;
  private lastPhase: FrameStats["phase"] = "realtime";
  /** the trace being encoded is a realtime frame's (dispatchTrace: the terrain cache's bakes keep its history) */
  private tracingRealtime = false;
  /** time spent over the budget, under it with room for a finer block [ms of frames] */
  private slowMs = 0;
  private fastMs = 0;
  /** the last frames' times (their median bounds a spike) */
  private recentMs: number[] = [];
  /** frames still to leave out of the measure (after new resources, a full probe reset) */
  private eventFrames = 0;
  private orders = new Map<number, [number, number][]>();

  private cache = { spin: NaN, rIn: 0, fmax: 1, temp: NaN, logY: 0, alpha: NaN, volColor: [1, 1, 1] as number[] };

  private constructor(
    device: GPUDevice,
    context: GPUCanvasContext,
    format: GPUTextureFormat,
    src: {
      trace: string;
      display: string;
      post: string;
      sky: string;
      ship: string;
      endurance: string;
      station: string;
      jwst: string;
      soho: string;
      edmundsClouds: string;
      edmundsForest: string;
      layerDepth: string;
      overlay: string;
      seafft: string;
    },
  ) {
    this.device = device;
    // (the sea's FFT waves: where the device takes their texture — sea/fft-gpu.ts)
    this.seaFft = device.limits.maxSampledTexturesPerShaderStage >= SEA_TEXTURE_LIMIT ? new SeaFft(device, src.seafft) : null;
    // (anisotropic: the grazing sea's footprint is an ellipse many times longer than wide — PLAN-MER-WEBGPU S1, trace.wgsl seaTap)
    this.seaSampler = device.createSampler({
      magFilter: "linear",
      minFilter: "linear",
      mipmapFilter: "linear",
      addressModeU: "repeat",
      addressModeV: "repeat",
      maxAnisotropy: 8,
    });
    this.context = context;
    this.sdrFormat = format;
    this.traceSource = src.trace;

    const traceModule = device.createShaderModule({ code: src.trace, label: "trace" });
    // (kept on the instance: read back at start-up for their compilation messages, not re-parsed)
    const displayModule = (this.displayModule = device.createShaderModule({ code: src.display, label: "display" }));
    const postModule = (this.postModule = device.createShaderModule({ code: src.post, label: "post" }));
    // (the raster patch's distances for the ground march: where the device takes the one more texture; an empty one — no
    // hint, 0 — bound otherwise)
    this.rasterHint = device.limits.maxSampledTexturesPerShaderStage >= RASTER_HINT_TEXTURE_LIMIT;
    this.sunShadow = device.limits.maxSampledTexturesPerShaderStage >= SUN_SHADOW_TEXTURE_LIMIT;
    // (the cloud pass's buffers — docs/PLAN-NUAGES-AAA.md N1 —: per target, half its size; stand-ins where it writes them)
    this.cloudPass = device.limits.maxSampledTexturesPerShaderStage >= CLOUD_PASS_TEXTURE_LIMIT;
    if (this.cloudPass) {
      this.cloudDummies = (["rgba32float", "rgba32float"] as const).map((format) =>
        device.createTexture({ label: "cloud pass: none", size: [1, 1], format, usage: GPUTextureUsage.TEXTURE_BINDING }),
      );
      this.cloudWriteLayout = device.createBindGroupLayout({
        label: "cloud pass write",
        entries: [
          { binding: 11, visibility: GPUShaderStage.COMPUTE, storageTexture: { access: "write-only", format: "rgba32float" } },
          { binding: 12, visibility: GPUShaderStage.COMPUTE, storageTexture: { access: "write-only", format: "rgba32float" } },
        ],
      });
    }
    // (the clouds' transmittance map — N3 —: one for all the targets, written by its kernel, read by the others; a
    // stand-in bound where it is written)
    this.cloudShadow = device.limits.maxSampledTexturesPerShaderStage >= CLOUD_SHADOW_TEXTURE_LIMIT;
    if (this.cloudShadow) {
      const U = GPUTextureUsage;
      this.csmTex = device.createTexture({
        label: "clouds' shadow map",
        size: [CSM_N, CSM_N],
        format: "rgba32float",
        usage: U.STORAGE_BINDING | U.TEXTURE_BINDING,
      });
      this.csmHead = device.createTexture({
        label: "clouds' shadow map: frame",
        size: [CSM_VEC4S, 1],
        format: "rgba32float",
        usage: U.STORAGE_BINDING | U.COPY_SRC,
      });
      this.csmDummy = device.createTexture({
        label: "clouds' shadow map: none",
        size: [1, 1],
        format: "rgba32float",
        usage: U.TEXTURE_BINDING,
      });
    }
    // (the trees' and buildings' shadow map — drawn by the scenery raster, bound to the tracer from the start: a stand-in
    // until the scenery raster first runs — its 16 MiB not taken on a device that never flies over the Earth's forests)
    // (the ground's occlusion — Q4 L2a —: bound where the device takes one more sampled texture; a target's own, a 1 × 1 stand-in
    // at 1 elsewhere — the offline target)
    // (the ground's detail scans — Q7 L8 —: bound where the device takes one more sampled texture, their files loaded now)
    this.detailBound = device.limits.maxSampledTexturesPerShaderStage >= DETAIL_TEXTURE_LIMIT;
    if (this.detailBound) {
      this.detail = new DetailScans(device);
      this.detail.load();
    }
    // (V2c — the trees' impostors: bound where the device takes one more sampled texture than the deferred ground's light kernel;
    // their texture made now, empty, baked when the forest is first drawn)
    if (device.limits.maxSampledTexturesPerShaderStage >= IMPOSTOR_TEXTURE_LIMIT) {
      this.treeImpostors = new TreeImpostors(device);
      // (a placeholder until their first bake — 9 Dec 2026, the iPad's memory —: the bind groups holding it made again then)
      this.treeImpostors.onTexture = () => {
        if (this.live) this.bindTarget(this.live);
        if (this.offline) this.bindTarget(this.offline.target);
      };
    }
    this.gtaoBound = device.limits.maxSampledTexturesPerShaderStage >= GTAO_TEXTURE_LIMIT;
    if (this.gtaoBound) {
      this.gtao = new Gtao(device);
      this.gtaoDummy = device.createTexture({
        label: "ground occlusion: none",
        size: [1, 1],
        format: "r32float",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING,
      });
    }
    this.treeShadow = device.limits.maxSampledTexturesPerShaderStage >= TREE_SHADOW_TEXTURE_LIMIT;
    if (this.treeShadow)
      this.tsmTex = device.createTexture({
        label: "trees' shadow map: none yet",
        size: [1, 1, 2],
        format: "depth32float",
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
    // (the orthophotos' filtered texture — T9a —: wrapped both ways — its window the whole layer, a torus —, trilinear,
    // anisotropic to 16)
    this.orthoRead = device.limits.maxSampledTexturesPerShaderStage >= ORTHO_TEXTURE_LIMIT;
    if (this.orthoRead)
      this.orthoSampler = device.createSampler({
        magFilter: "linear",
        minFilter: "linear",
        mipmapFilter: "linear",
        maxAnisotropy: 16,
        addressModeU: "repeat",
        addressModeV: "repeat",
        label: "orthophotos",
      });
    // (the near body's horizon maps — H2 —: a stand-in until a body's are made)
    this.horizonRead = device.limits.maxSampledTexturesPerShaderStage >= HORIZON_TEXTURE_LIMIT;
    if (this.horizonRead)
      this.horizonDummy = device.createTexture({
        label: "horizon maps: none",
        size: [1, 1, 1],
        format: "rgba8unorm",
        usage: GPUTextureUsage.TEXTURE_BINDING,
      });
    if (this.sunShadow)
      this.sunDummy = device.createTexture({
        label: "relief shadow map: none",
        size: [1, 1],
        format: "depth32float",
        usage: GPUTextureUsage.TEXTURE_BINDING,
      });
    if (this.rasterHint)
      this.rasterDummy = device.createTexture({
        label: "raster hint: none",
        size: [1, 1],
        format: "r32float",
        usage: GPUTextureUsage.TEXTURE_BINDING,
      });
    // explicit layout shared by the realtime and quality variants of the tracer
    const C = GPUShaderStage.COMPUTE;
    this.traceLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: C, buffer: { type: "uniform" } },
        { binding: 1, visibility: C, buffer: { type: "storage" } },
        { binding: 3, visibility: C, texture: { sampleType: "float" } },
        { binding: 4, visibility: C, sampler: { type: "filtering" } },
        { binding: 5, visibility: C, buffer: { type: "storage" } },
        { binding: 6, visibility: C, buffer: { type: "storage" } },
        { binding: 7, visibility: C, buffer: { type: "storage" } },
        { binding: 8, visibility: C, texture: { sampleType: "float" } },
        { binding: 9, visibility: C, texture: { sampleType: "float" } },
        { binding: 10, visibility: C, buffer: { type: "read-only-storage" } },
        { binding: 11, visibility: C, buffer: { type: "storage" } },
        { binding: 14, visibility: C, buffer: { type: "storage" } },
        { binding: 15, visibility: C, buffer: { type: "read-only-storage" } },
        { binding: 16, visibility: C, texture: { sampleType: "float", viewDimension: "2d-array" } },
        { binding: 17, visibility: C, texture: { sampleType: "float" } },
        { binding: 18, visibility: C, texture: { sampleType: "float", viewDimension: "2d-array" } },
        { binding: 19, visibility: C, texture: { sampleType: "float", viewDimension: "cube" } },
        { binding: 20, visibility: C, texture: { sampleType: "float", viewDimension: "cube" } },
        { binding: 21, visibility: C, texture: { sampleType: "float" } },
        { binding: 22, visibility: C, texture: { sampleType: "float" } },
        { binding: 23, visibility: C, texture: { sampleType: "float" } },
        { binding: 24, visibility: C, texture: { sampleType: "float", viewDimension: "3d" } },
        { binding: 25, visibility: C, sampler: { type: "filtering" } },
        { binding: 26, visibility: C, texture: { sampleType: "depth" } },
        { binding: 28, visibility: C, texture: { sampleType: "uint", viewDimension: "2d-array" } },
        ...(device.limits.maxSampledTexturesPerShaderStage >= RASTER_HINT_TEXTURE_LIMIT
          ? [{ binding: RASTER_HINT_BINDING, visibility: C, texture: { sampleType: "unfilterable-float" } as GPUTextureBindingLayout }]
          : []),
        ...(device.limits.maxSampledTexturesPerShaderStage >= SUN_SHADOW_TEXTURE_LIMIT
          ? [{ binding: SUN_SHADOW_BINDING, visibility: C, texture: { sampleType: "depth" } as GPUTextureBindingLayout }]
          : []),
        ...(device.limits.maxSampledTexturesPerShaderStage >= CLOUD_PASS_TEXTURE_LIMIT
          ? CLOUD_PASS_BINDINGS.map((binding) => ({
              binding,
              visibility: C,
              texture: { sampleType: "unfilterable-float" } as GPUTextureBindingLayout,
            }))
          : []),
        ...(device.limits.maxSampledTexturesPerShaderStage >= CLOUD_SHADOW_TEXTURE_LIMIT
          ? [{ binding: CLOUD_SHADOW_BINDING, visibility: C, texture: { sampleType: "unfilterable-float" } as GPUTextureBindingLayout }]
          : []),
        ...(device.limits.maxSampledTexturesPerShaderStage >= TREE_SHADOW_TEXTURE_LIMIT
          ? [
              {
                binding: TREE_SHADOW_BINDING,
                visibility: C,
                texture: { sampleType: "depth", viewDimension: "2d-array" } as GPUTextureBindingLayout,
              },
            ]
          : []),
        // (the ground's occlusion — Q4 L2a)
        ...(device.limits.maxSampledTexturesPerShaderStage >= DETAIL_TEXTURE_LIMIT
          ? [
              {
                binding: DETAIL_BINDING,
                visibility: C,
                texture: { sampleType: "float", viewDimension: "2d-array" } as GPUTextureBindingLayout,
              },
              { binding: DETAIL_SAMPLER_BINDING, visibility: C, sampler: { type: "filtering" } as GPUSamplerBindingLayout },
            ]
          : []),
        // (the trees' impostors — PLAN-VEGETATION-V2 V2c)
        ...(device.limits.maxSampledTexturesPerShaderStage >= IMPOSTOR_TEXTURE_LIMIT
          ? [
              {
                binding: IMPOSTOR_BINDING,
                visibility: C,
                texture: { sampleType: "float", viewDimension: "2d-array" } as GPUTextureBindingLayout,
              },
            ]
          : []),
        ...(device.limits.maxSampledTexturesPerShaderStage >= GTAO_TEXTURE_LIMIT
          ? [{ binding: GTAO_BINDING, visibility: C, texture: { sampleType: "unfilterable-float" } as GPUTextureBindingLayout }]
          : []),
        // (the orthophotos' filtered texture and its sampler — T9a)
        ...(device.limits.maxSampledTexturesPerShaderStage >= ORTHO_TEXTURE_LIMIT
          ? [
              {
                binding: ORTHO_BINDINGS[0],
                visibility: C,
                texture: { sampleType: "float", viewDimension: "2d-array" } as GPUTextureBindingLayout,
              },
              { binding: ORTHO_BINDINGS[1], visibility: C, sampler: { type: "filtering" } as GPUSamplerBindingLayout },
              {
                binding: ORTHO_BINDINGS[2],
                visibility: C,
                texture: { sampleType: "float", viewDimension: "2d-array" } as GPUTextureBindingLayout,
              },
            ]
          : []),
        // (the near body's horizon maps — H2 —: its map and its caps)
        ...(device.limits.maxSampledTexturesPerShaderStage >= HORIZON_TEXTURE_LIMIT
          ? HORIZON_BINDINGS.map((binding) => ({
              binding,
              visibility: C,
              texture: { sampleType: "float", viewDimension: "2d-array" } as GPUTextureBindingLayout,
            }))
          : []),
        ...(device.limits.maxStorageBuffersPerShaderStage >= SCENERY_STORAGE_LIMIT
          ? [{ binding: 32, visibility: C, buffer: { type: "read-only-storage" } as GPUBufferBindingLayout }]
          : []),
        ...(device.limits.maxSampledTexturesPerShaderStage >= SEA_TEXTURE_LIMIT
          ? [
              { binding: 33, visibility: C, texture: { sampleType: "float", viewDimension: "2d-array" } as GPUTextureBindingLayout },
              { binding: 34, visibility: C, sampler: { type: "filtering" } as GPUSamplerBindingLayout },
            ]
          : []),
        ...(device.limits.maxSampledTexturesPerShaderStage >= SURFACE_TEXTURE_LIMIT
          ? [
              { binding: 29, visibility: C, texture: { sampleType: "float", viewDimension: "2d-array" } as GPUTextureBindingLayout },
              { binding: 30, visibility: C, texture: { sampleType: "uint", viewDimension: "2d-array" } as GPUTextureBindingLayout },
              { binding: 31, visibility: C, sampler: { type: "filtering" } as GPUSamplerBindingLayout },
            ]
          : []),
      ],
    });
    // (the disk's turbulence: a tiling noise baked once)
    this.noise3d = bakeNoise3d(device);
    // (the frame's small compute pipelines asked now, off the frame — B5)
    this.askSmallPipes();
    this.giantTile = { state: "none", ms: 0, gpuMs: 0 };
    // (the detail scans' — linear between their mips: system/detail-scans.ts detailRead, one read a level pair)
    this.detailSampler = device.createSampler({
      magFilter: "linear",
      minFilter: "linear",
      mipmapFilter: "linear",
      addressModeU: "repeat",
      addressModeV: "repeat",
    });
    this.noiseSampler = device.createSampler({
      magFilter: "linear",
      minFilter: "linear",
      addressModeU: "repeat",
      addressModeV: "repeat",
      addressModeW: "repeat",
    });
    this.aerialTex = [0, 1].map(() =>
      device.createTexture({
        size: AERIAL_SIZE,
        dimension: "3d",
        format: "rgba16float",
        usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
      }),
    );
    this.aerialSampler = device.createSampler({ magFilter: "linear", minFilter: "linear" });
    // (the light probes' kernels — env — read the aerial perspective's table too: earthLook is theirs as well; never
    // with its flag on — the table stands for the camera's rays only —, but bound)
    this.envReadLayout = device.createBindGroupLayout({ entries: this.aerialReadLayout() });
    this.envRead = device.createBindGroup({ layout: this.envReadLayout, entries: this.aerialRead() });
    const layout = device.createPipelineLayout({ bindGroupLayouts: [this.traceLayout, this.envReadLayout] });
    // (the far field's LUT: written by its own pass, read by the main kernel — a second bind group)
    this.lutWriteLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: C, storageTexture: { access: "write-only", format: "rgba32float" } },
        { binding: 1, visibility: C, storageTexture: { access: "write-only", format: "r32float" } },
        ...this.aerialReadLayout(),
      ],
    });
    this.lutReadLayout = device.createBindGroupLayout({
      entries: [
        { binding: 2, visibility: C, texture: { sampleType: "unfilterable-float" } },
        { binding: 3, visibility: C, texture: { sampleType: "unfilterable-float" } },
        // (the aerial perspective's table: trace.wgsl apInA, apInB, apSamp)
        ...this.aerialReadLayout(),
      ],
    });
    // (the aerial perspective's table: written by its own pass — trace.wgsl aerial —, one for the live view)
    this.aerialWriteLayout = device.createBindGroupLayout({
      entries: [
        { binding: 7, visibility: C, storageTexture: { access: "write-only", format: "rgba16float", viewDimension: "3d" } },
        { binding: 8, visibility: C, storageTexture: { access: "write-only", format: "rgba16float", viewDimension: "3d" } },
      ],
    });
    this.aerialLayout = device.createPipelineLayout({ bindGroupLayouts: [this.traceLayout, this.aerialWriteLayout] });
    this.aerialWrite = device.createBindGroup({
      layout: this.aerialWriteLayout,
      entries: [
        { binding: 7, resource: this.aerialTex[0]!.createView() },
        { binding: 8, resource: this.aerialTex[1]!.createView() },
      ],
    });

    this.mainLayout = device.createPipelineLayout({ bindGroupLayouts: [this.traceLayout, this.lutReadLayout] });
    // (shadeLite's: its group 1 the LUT's with liteOut — tracer-source.ts withLiteSplit)
    this.liteGroup1Layout = device.createBindGroupLayout({
      label: "earth lite: group 1",
      entries: [
        { binding: 2, visibility: C, texture: { sampleType: "unfilterable-float" } },
        { binding: 3, visibility: C, texture: { sampleType: "unfilterable-float" } },
        ...this.aerialReadLayout(),
        { binding: LITE_OUT_BINDING, visibility: C, storageTexture: { access: "write-only", format: LITE_OUT_FORMAT } },
      ],
    });
    this.liteLayout = device.createPipelineLayout({ bindGroupLayouts: [this.traceLayout, this.liteGroup1Layout] });
    // (deferred — withLiteDeferred, the device taking the record's four textures more —: the material's kernel writes it, the
    // light's reads it and writes liteOut)
    this.liteDeferred = device.limits.maxSampledTexturesPerShaderStage >= LITE_DEFERRED_TEXTURE_LIMIT;
    if (this.liteDeferred) {
      const lutAerial: GPUBindGroupLayoutEntry[] = [
        { binding: 2, visibility: C, texture: { sampleType: "unfilterable-float" } },
        { binding: 3, visibility: C, texture: { sampleType: "unfilterable-float" } },
        ...this.aerialReadLayout(),
      ];
      this.liteMatGroup1Layout = device.createBindGroupLayout({
        label: "earth lite (deferred): material's group 1",
        entries: [
          ...lutAerial,
          ...LITE_MAT_OUT.map((b) => ({
            binding: b,
            visibility: C,
            storageTexture: { access: "write-only" as const, format: "rgba32float" as const },
          })),
        ],
      });
      this.liteLightGroup1Layout = device.createBindGroupLayout({
        label: "earth lite (deferred): light's group 1",
        entries: [
          ...lutAerial,
          ...LITE_MAT_IN.map((b) => ({ binding: b, visibility: C, texture: { sampleType: "unfilterable-float" as const } })),
          { binding: LITE_OUT_BINDING, visibility: C, storageTexture: { access: "write-only", format: LITE_OUT_FORMAT } },
        ],
      });
      this.liteMatLayout = device.createPipelineLayout({ bindGroupLayouts: [this.traceLayout, this.liteMatGroup1Layout] });
      this.liteLightLayout = device.createPipelineLayout({ bindGroupLayouts: [this.traceLayout, this.liteLightGroup1Layout] });
      // (the staged water's E2 — tracer-source.ts withWaterReflDeferred —: the water's kernels write the sea's reflections' record to
      // the material record's first three textures, shadeWaterFinish reads them back)
      this.waterGroup1Layout = device.createBindGroupLayout({
        label: "earth water (reflections deferred): group 1",
        entries: [
          ...lutAerial,
          { binding: LITE_OUT_BINDING, visibility: C, storageTexture: { access: "write-only", format: LITE_OUT_FORMAT } },
          ...LITE_MAT_OUT.slice(0, WATER_REFL_RECORD).map((b) => ({
            binding: b,
            visibility: C,
            storageTexture: { access: "write-only" as const, format: "rgba32float" as const },
          })),
        ],
      });
      this.waterFinishGroup1Layout = device.createBindGroupLayout({
        label: "earth water: finishing's group 1 (reflections)",
        entries: [
          ...lutAerial,
          ...LITE_MAT_IN.slice(0, WATER_REFL_RECORD).map((b) => ({
            binding: b,
            visibility: C,
            texture: { sampleType: "unfilterable-float" as const },
          })),
        ],
      });
      this.waterLayout = device.createPipelineLayout({ bindGroupLayouts: [this.traceLayout, this.waterGroup1Layout] });
      this.waterFinishLayout = device.createPipelineLayout({ bindGroupLayouts: [this.traceLayout, this.waterFinishGroup1Layout] });
    }
    if (this.cloudWriteLayout)
      this.cloudsLayout = device.createPipelineLayout({ bindGroupLayouts: [this.traceLayout, this.cloudWriteLayout] });
    this.lutLayout = device.createPipelineLayout({ bindGroupLayouts: [this.traceLayout, this.lutWriteLayout] });
    // (compiled asynchronously: the tracer is a huge shader — on Windows (D3D12) one takes a
    // minute or more, and a synchronous compile stalls the GPU process until the browser's watchdog kills it)
    const mkTrace = (quality: boolean) =>
      device.createComputePipelineAsync({
        // (the loads' trace reads « trace <entry> <key> » as a kernel of the tracer — load/trace.ts pipelineLane)
        label: `trace main${quality ? " (quality)" : ""} general`,
        layout: this.mainLayout,
        compute: { module: traceModule, entryPoint: "main", constants: { QUALITY_PIPELINE: quality ? 1 : 0 } },
      });
    const mkLut = (quality: boolean) =>
      device.createComputePipelineAsync({
        label: `trace lut${quality ? " (quality)" : ""} general`,
        layout: this.lutLayout,
        compute: { module: traceModule, entryPoint: "lut", constants: { QUALITY_PIPELINE: quality ? 1 : 0 } },
      });
    {
      const tx = [
        device.createTexture({ size: [1, 1], format: "rgba32float", usage: GPUTextureUsage.TEXTURE_BINDING }),
        device.createTexture({ size: [1, 1], format: "r32float", usage: GPUTextureUsage.TEXTURE_BINDING }),
      ];
      this.lutDummy = device.createBindGroup({
        layout: this.lutReadLayout,
        entries: [{ binding: 2, resource: tx[0]!.createView() }, { binding: 3, resource: tx[1]!.createView() }, ...this.aerialRead()],
      });
    }
    // (the first image needs only the scene's specialised realtime kernel — compiled at the first frame,
    // once the scene's features are known (traceVariant) —, not the general one: the general kernel, the
    // LUT and the quality kernel compile in the background; until they land a still view stays on the
    // realtime path and the LUT pass is skipped — see frame() and dispatchTrace)
    this.firstImage = new Promise<void>((resolve) => (this.resolveFirstImage = resolve));
    // (B2: stage 0 first — ≈ 1 s on the M1 Max among the start's work —, before any scene asks the tracer's kernels)
    this.stage0 = new Stage0(device);
    // (PLAN-SCANNER-AAA SC1: the scanner — stage 0's module with its own entry — compiled once stage 0 is in, off the start's path)
    this.scanPass = new ScanPass(device, this.stage0);
    void this.stage0.compile().then(() => this.scanPass?.compile());
    // (D32: the Earth's coastlines and borders, fetched and unpacked off the frame)
    void this.stage0.loadOutlines();
    this.generalCompile = new AsyncResource(
      async () => {
        const t0 = performance.now();
        const pipelines = await Promise.all([
          mkTrace(false),
          device.createComputePipelineAsync({
            layout,
            label: "trace env general",
            compute: { module: traceModule, entryPoint: "env", constants: { QUALITY_PIPELINE: 0 } },
          }),
        ]).catch((e) => {
          this.noteCompile("general main + env", FEATURES_ALL, t0, false);
          throw e;
        });
        this.noteCompile("general main + env", FEATURES_ALL, t0, true);
        gpuDiagnostics.record("pipeline-compiled", `general tracer (main + env): ${((performance.now() - t0) / 1000).toFixed(1)} s`);
        return pipelines;
      },
      () => {
        const p = this.generalCompile.value;
        if (p) [this.tracePipeline, this.envPipeline] = p;
        else {
          gpuDiagnostics.record("optional-pipeline-failure", this.generalCompile.error);
          console.warn("General tracer unavailable:", this.generalCompile.error);
          // (nothing drawn yet: neither the scene's kernel nor the general one — the start has failed)
          if (!this.firstFrameDoneAt && !this.lost)
            this.onTracerFailure?.(new Error(this.generalCompile.error ?? "the ray tracer could not be compiled"));
        }
        this.onAssets?.();
      },
      // (minutes on a slow D3D12 driver: its landing late still taken)
      900_000,
      () => !this.lost,
    );
    // (the general kernel's start, held while the frame's own compiles run: retried when the queue goes idle)
    this.variantQueue.onIdle = () => this.maybeStartGeneral();
    // (D38: the compiles ahead start at a quiet moment — main.ts says when)
    this.variantQueue.quiet = () => this.compileQuiet();
    // (a machine that compiles slowly: the frame's own kernels side by side — compileParallel)
    this.variantQueue.parallel = () => this.compileParallel();
    // (a compile timed out but landing later, the device still there: taken after all)
    const optional = (label: string, make: () => Promise<GPUComputePipeline>, publish: (p: GPUComputePipeline) => void) => {
      const compile = async () => {
        const t0 = performance.now();
        try {
          const p = await make();
          this.noteCompile(label, FEATURES_ALL, t0, true);
          return p;
        } catch (e) {
          this.noteCompile(label, FEATURES_ALL, t0, false);
          throw e;
        }
      };
      const resource = new AsyncResource(
        compile,
        () => {
          if (resource.value) publish(resource.value);
          else {
            gpuDiagnostics.record("optional-pipeline-failure", resource.error);
            console.warn("Optional tracer pipeline unavailable:", resource.error);
          }
          this.onAssets?.();
        },
        undefined,
        () => !this.lost,
      );
      return resource;
    };
    this.qualityCompile = optional(
      "general main (quality)",
      () => mkTrace(true),
      (p) => {
        this.qualityPipeline = p;
        // (its LUT at once, not at the next completed frame: a converged view submits none)
        if (this.lutWanted) void this.lutQCompile.start();
      },
    );
    this.lutCompile = optional(
      "general lut",
      () => mkLut(false),
      (p) => {
        this.lutPipeline = p;
      },
    );
    this.lutQCompile = optional(
      "general lut (quality)",
      () => mkLut(true),
      (p) => {
        this.lutQPipeline = p;
      },
    );
    this.traceModule = traceModule;
    this.tracePipeLayout = layout;
    this.characterRenderer = new CharacterRenderer(device);
    this.ship = new ShipRenderer(device, src.ship);
    // (PLAN-J3 J3-2: the craft seen through the air of its distance — the tracer's aerial table, read by ship.wgsl shipAir)
    this.ship.setAerial(this.aerialTex[0]!, this.aerialTex[1]!, this.aerialSampler);
    this.endurance = new EnduranceRenderer(device, src.endurance);
    this.station = new StationRenderer(device, src.station);
    this.jwst = new JwstRenderer(device, src.jwst);
    this.soho = new SohoRenderer(device, src.soho);
    this.camp = new CampRenderer(device, src.jwst);
    this.edmundsClouds = new EdmundsCloudsRenderer(device, src.edmundsClouds);
    this.edmundsForest = new EdmundsForestRenderer(device, src.edmundsForest);
    this.edmundsProps = new EdmundsPropsRenderer(device, src.jwst);
    this.layerDepth = new LayerDepth(device, src.layerDepth);
    this.station.onLoaded = () => this.invalidate();
    this.ship.onLoaded = () => this.invalidate();
    this.endurance.onLoaded = () => this.invalidate();
    // (the imagery filtered where the device takes its textures — T9: the relief's texture its heights alone then)
    this.earthTiles = new EarthTiles(device, device.limits.maxSampledTexturesPerShaderStage >= ORTHO_TEXTURE_LIMIT);
    // (the streets laid on the national relief's tiles — street-level.ts in the decode worker, street-level-book.ts's order: the tiles
    // own their ground; the page hands them the street cells cached about a tile, with their building cells (the façades), and tells
    // them each street cell the streets' pool hands — a tile come before its cells levelled again from its survey)
    this.earthTiles.setStreetCells((cx, cy) => this.streetCellRead(cx, cy));
    this.streetCellUnlisten?.();
    this.streetCellUnlisten = onStreetCell((c) => void this.earthTiles.streetCellsArrived([[c.x, c.y]]));
    this.horizonMaps = new HorizonMaps(device);
    // (its maps made or dropped: the bind groups holding them rebuilt — the tracer reads them, H2)
    this.horizonMaps.onChange = () => {
      if (!this.horizonRead) return;
      if (this.live) this.bindTarget(this.live);
      if (this.offline) this.bindTarget(this.offline.target);
    };
    this.earthTiles.onChange = () => {
      if (!this.offline) this.invalidate("tiles");
    };
    // (another window's texture — the detail's reach —: the bind groups holding the old one rebuilt)
    this.earthTiles.onResize = () => {
      if (this.live) this.bindTarget(this.live);
      if (this.offline) this.bindTarget(this.offline.target);
      if (!this.offline) this.invalidate("tilesResize");
    };
    this.moonTiles = new MoonTiles(device);
    this.moonTiles.onChange = () => {
      if (!this.offline) this.invalidate("moon");
    };
    // (the tracer's binding 28 the Moon's atlas while it is drawn, the Earth's else: the bind groups rebuilt)
    this.moonTiles.onSwitch = () => {
      if (this.live) this.bindTarget(this.live);
      if (this.offline) this.bindTarget(this.offline.target);
      if (!this.offline) this.invalidate("moonSwitch");
    };
    this.earthSurface = new EarthSurface(device, undefined, device.limits.maxSampledTexturesPerShaderStage >= SURFACE_TEXTURE_LIMIT);
    this.surfaceSampler = device.createSampler({ magFilter: "linear", minFilter: "linear", mipmapFilter: "linear", maxAnisotropy: 4 });
    this.earthSurface.onChange = () => {
      if (this.live) this.bindTarget(this.live);
      if (this.offline) this.bindTarget(this.offline.target);
      if (!this.offline) this.invalidate("surface");
    };
    this.earthSurface.onContent = () => {
      if (!this.offline) this.invalidate("surfaceContent");
    };
    this.earthScenery = new EarthScenery(device);
    // (PLAN-J8 J8-8: the near mesh cells' records' region in its buffer, while they are on — on by default)
    if (this.nearCellsWant) this.earthScenery.setRegion(NEAR_REGION_BYTES);
    this.earthScenery.onChange = () => {
      if (this.live) this.bindTarget(this.live);
      if (this.offline) this.bindTarget(this.offline.target);
      if (!this.offline) this.invalidate("scenery");
    };
    this.earthScenery.onContent = () => {
      if (!this.offline) this.invalidate("sceneryContent");
    };
    this.prof = new GpuProfiler(device);
    // (on whenever the GPU has timestamps: no measurable cost, and the realtime subsampling uses it)
    this.prof.enabled = this.prof.supported;
    this.ship.prof = this.prof;
    const mkDisplay = (fmt: GPUTextureFormat, label: string) =>
      device.createRenderPipelineAsync({
        label,
        layout: "auto",
        vertex: { module: displayModule, entryPoint: "vs" },
        fragment: { module: displayModule, entryPoint: "fs", targets: [{ format: fmt }] },
        primitive: { topology: "triangle-list" },
      });
    const mkPost = (entryPoint: string) =>
      device.createComputePipelineAsync({ layout: "auto", compute: { module: postModule, entryPoint } });
    // The live display/post chain is awaited at create. The 8-bit export compiles on demand;
    // rgba16float remains in the core because the HDR canvas uses it too. Vessel constructors
    // still create synchronous pipelines: model readiness does not defer that compilation work.
    this.dofDummy = device.createTexture({ size: [1, 1], format: "rgba16float", usage: GPUTextureUsage.TEXTURE_BINDING });
    this.export8Compile = new AsyncResource(
      () => mkDisplay("rgba8unorm", "8-bit export"),
      () => {
        this.export8Pipeline = this.export8Compile.value;
      },
    );
    this.auxCompiled = Promise.all([
      mkDisplay(format, "SDR canvas").then((p) => (this.displayPipeline = p)),
      mkDisplay("rgba16float", "HDR canvas and 16-bit export").then((p) => (this.export16Pipeline = p)),
      mkPost("resolve").then((p) => (this.postResolve = p)),
      mkPost("gatherH").then((p) => (this.postGatherH = p)),
      mkPost("down").then((p) => (this.postDown = p)),
      mkPost("downShip").then((p) => (this.postDownShip = p)),
      mkPost("dof").then((p) => (this.postDof = p)),
      mkPost("flareMeter").then((p) => (this.postFlare = p)),
      mkPost("up").then((p) => (this.postUp = p)),
      mkPost("polgrid").then((p) => (this.postPolGrid = p)),
      mkPost("beamH").then((p) => (this.postBeamH = p)),
      mkPost("atrous").then((p) => (this.postAtrous = p)),
      mkPost("temporal").then((p) => (this.postTemporal = p)),
      mkPost("taau").then((p) => (this.postTaau = p)),
      mkPost("cloudTemporal").then((p) => (this.postCloudTemporal = p)),
      mkPost("motionBlur").then((p) => (this.postMotion = p)),
      mkPost("occlusion").then((p) => (this.postOcclusion = p)),
      mkPost("stars").then((p) => (this.postStars = p)),
      mkPost("beamV").then((p) => (this.postBeamV = p)),
      mkPost("meter").then((p) => (this.meterPipeline = p)),
    ]).then(() => {});
    // (the cockpit's mask: an optimisation, not waited for — a browser that refuses its shader keeps it off, the
    // renderer starting all the same)
    const maskModule = device.createShaderModule({ code: maskWGSL, label: "mask" });
    Promise.all(
      (["cell", "main"] as const).map((entryPoint) =>
        device.createComputePipelineAsync({ layout: "auto", compute: { module: maskModule, entryPoint } }),
      ),
    )
      .then(([cell, main]) => {
        this.maskCellPipeline = cell;
        this.maskPipeline = main;
      })
      .catch((e) => console.warn("cockpit mask unavailable:", e));
    this.maskBuf = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.histBuf = device.createBuffer({ size: 512, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
    this.histStage = device.createBuffer({ size: 512, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    this.spotBuf = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });

    // (the tracer's read-only tables, one buffer — gpu-tables.ts, PLAN-MONDE M9: the bodies; after them the
    // light probe's harmonics, copied there on the GPU — see dispatchEnv —; the colours' LUTs; the path)
    this.bodyBuf = device.createBuffer({
      size: TABLE_VEC4S * 16,
      // (COPY_SRC: read back by the e2e — terrainCacheLevel, T4's fade)
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    });
    // (the mountains' warp's grids in it, after the walking grid: system/warp-grid.ts)
    this.warpOut = new WarpGrid(device, this.bodyBuf, TABLE_WARP, traceWGSL);
    // (Saturn's rings' optical depth every kilometre: Cassini's — system/ring-profile.ts, PLAN-PLANETES-AAA P9; none yet: −1, the
    // ring map's alone)
    device.queue.writeBuffer(this.bodyBuf, TABLE_RING * 16, new Float32Array(RING_N).fill(-1));
    void loadRingProfile().then((f) => {
      if (f) device.queue.writeBuffer(this.bodyBuf, TABLE_RING * 16, f);
      if (f) device.queue.writeBuffer(this.bodyBuf, TABLE_RINGSUM * 16, ringOpacitySums(f));
    });
    // (the giants' zonal winds: system/giant-winds.ts)
    device.queue.writeBuffer(this.bodyBuf, TABLE_WIND * 16, GIANT_WINDS);
    // (their cloud tops by latitude: system/giant-tops.ts)
    device.queue.writeBuffer(this.bodyBuf, TABLE_TOPS * 16, GIANT_TOPS_TABLE);
    this.paramBuf = device.createBuffer({ size: this.params.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.probeBuf = device.createBuffer({ size: PROBE_W * PROBE_H * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    this.probeStage = device.createBuffer({ size: PROBE_W * PROBE_H * 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    // (17 vec4s: the image's profile — look — after the heat haze's)
    this.displayBuf = device.createBuffer({ size: 512, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.chart = new ChartOverlay(device, src.overlay);
    this.magneto = new ChartOverlay(device, src.overlay, true);
    this.deepSky = new DeepSkyPass(device);
    // (trace.wgsl: the colours' LUTs at LUT_OFF — the synchrotron's from LUT_N = BB_LUT_SIZE)
    const lut = buildBlackbodyLUT();
    const sync = buildSynchrotronLUT();
    device.queue.writeBuffer(this.bodyBuf, TABLE_LUT * 16, lut);
    device.queue.writeBuffer(this.bodyBuf, TABLE_LUT * 16 + lut.byteLength, sync);
    // trilinear + anisotropic: sky lookups use explicit gradients from the lensed pixel footprint
    this.sampler = device.createSampler({
      magFilter: "linear",
      minFilter: "linear",
      mipmapFilter: "linear",
      maxAnisotropy: 16,
      addressModeU: "repeat",
    });
    this.clampSampler = device.createSampler({ magFilter: "linear", minFilter: "linear" });
    const placeholder = () => {
      const t = device.createTexture({
        size: [1, 1],
        format: "rgba8unorm",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      });
      device.queue.writeTexture({ texture: t }, new Uint8Array([0, 0, 0, 255]), {}, [1, 1]);
      return t;
    };
    this.bgTexture = placeholder();
    this.mwTexture = placeholder();
    this.starLodTexture = placeholder();
    this.lensDirt = placeholder();
    this.planetMaps = placeholderMaps(device);
    this.earthMaps = placeholderEarth(device);
    this.hdMap = placeholderHd(device);
    // empty catalogue: grid 1, no stars
    this.catalogue = device.createBuffer({ size: 64, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(this.catalogue, 0, new Uint32Array([0x31525453, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
    this.skyBuilder = new SkyTextureBuilder(device, src.sky);
  }

  /**
   * Loads the real sky (Gaia DR2 Milky Way map + Hipparcos/HYG catalogue) in the background; the
   * procedural sky is shown until it is ready. Its downloads may already be running (started
   * before Renderer.create() returned — prefetchSkyAssets): the buffers then come from there.
   */
  async loadSky(): Promise<void> {
    const stars = Promise.all([
      loadPackedTexture(this.device, starLodUrl, (u) => skyAsset(u, "stars")),
      loadStarCatalogue(this.device, starCatalogueUrl, (u) => skyAsset(u, "stars")),
    ]);
    const [bitmap, [lod, cat]] = await Promise.all([
      loading.track(
        "sky",
        "",
        skyAsset(milkyWayUrl, "sky")
          .then((r) => r.blob())
          .then((b) => createImageBitmap(b, { colorSpaceConversion: "none", premultiplyAlpha: "none" })),
      ),
      loading.track("stars", "", stars),
    ]);
    // (lightSky: its finest level left out on a small machine — the frames have run meanwhile, the toggle read: skyLight)
    this.skyBuiltLight = this.skyLight;
    this.mwTexture = this.skyBuilder.build(bitmap, "log16", this.device.limits.maxTextureDimension2D, this.skyLight ? 1 : 0);
    bitmap.close();
    this.starLodTexture = lod;
    // (the lens's dust: shown by the glare over white, with the flare — display.wgsl lensDirtGlow)
    await fetch(lensDirtUrl)
      .then((r) => r.blob())
      .then((b) => createImageBitmap(b))
      .then((bmp) => {
        const tex = this.device.createTexture({
          size: [bmp.width, bmp.height],
          format: "rgba8unorm",
          usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
        });
        this.device.queue.copyExternalImageToTexture({ source: bmp }, { texture: tex }, [bmp.width, bmp.height]);
        this.lensDirt = tex;
      })
      .catch(() => {});
    this.catalogue = cat.buffer;
    this.catalogueCount = cat.count;
    this.catalogueCountWord = cat.countWord;
    this.issPointOn = false;
    this.skyReady = true;
    if (this.live) this.bindTarget(this.live);
    if (this.offline) this.bindTarget(this.offline.target);
    this.invalidate();
  }

  /** the lightening lightSky (PLAN-REGLAGES-MACHINES M2, Sam's decision of 9 Dec 2026): the Milky Way's map without its finest level —
   *  2048×1024 instead of 4096×2048, 21 MiB instead of 85 on the iPad — asked (set each frame), and as built (null: not yet) */
  private skyLight = false;
  private skyBuiltLight: boolean | null = null;
  private skyRemaking = false;
  /** (lightSky changed once the sky is in) the Milky Way's map made again at the size asked — its file read again, the Service
   *  Worker's copy —, the old one destroyed once the GPU is done with it */
  private async remakeSky() {
    if (this.skyRemaking) return;
    this.skyRemaking = true;
    try {
      while (this.skyBuiltLight !== null && this.skyBuiltLight !== this.skyLight) {
        const light = this.skyLight;
        const bitmap = await fetch(milkyWayUrl)
          .then((r) => r.blob())
          .then((b) => createImageBitmap(b, { colorSpaceConversion: "none", premultiplyAlpha: "none" }));
        const old = this.mwTexture;
        this.mwTexture = this.skyBuilder.build(bitmap, "log16", this.device.limits.maxTextureDimension2D, light ? 1 : 0);
        bitmap.close();
        this.skyBuiltLight = light;
        if (this.live) this.bindTarget(this.live);
        if (this.offline) this.bindTarget(this.offline.target);
        this.device.queue.onSubmittedWorkDone().then(() => old.destroy());
        this.invalidate();
      }
    } catch (e) {
      console.warn("The sky's map not made again:", e);
    } finally {
      this.skyRemaking = false;
    }
  }

  /** Loads the solar system's maps in the background, the first time a scene needs them. */
  private requestPlanetMaps() {
    this.mapsRequested = true;
    loading.stage("maps", t("Planets & moons — the solar system's maps"), { weight: 3 });
    loading
      .track(
        "maps",
        "",
        loadPlanetMaps(this.device, (u) => loading.fetch(u, "maps")),
      )
      .then((maps) => {
        this.planetMaps = maps;
        if (this.live) this.bindTarget(this.live);
        if (this.offline) this.bindTarget(this.offline.target);
        this.invalidate();
        this.onAssets?.();
      })
      .catch((e) => console.warn("Planet maps unavailable:", e));
  }

  /** Loads the Earth's maps of a tier in the background (the ones it has kept till they are in). */
  private requestEarthMaps(tier: EarthTier) {
    this.earthWant = tier;
    const light = this.earthLight;
    const token = ++this.earthJob;
    const first = !this.earthMaps.tier;
    if (first) loading.stage("earth", t("The Earth — day, night, clouds and relief"), { weight: 3 });
    // (out of GPU memory while the maps load: the tier below, or none — not a lost device)
    this.device.pushErrorScope("out-of-memory");
    const fetcher = first ? (u: string) => loading.fetch(u, "earth") : undefined;
    // (the geoid with them: the ground and the sea over the ellipsoid — system/geoid.ts — before the ground is stood on)
    // (none — its file refused —: N stays 0 on both sides, the sea on the ellipsoid as before)
    const geoidJob = loadGeoid(fetcher).catch((e) => (console.warn("Geoid unavailable:", e), null));
    // (the sea's water by region — T7, system/water-kd.ts —, beside them; none: the clear water everywhere, as before)
    if (!this.waterIn)
      void loadWaterKd(fetcher)
        .then((t) => {
          if (this.waterIn) return;
          this.device.queue.writeBuffer(this.bodyBuf, TABLE_WATER * 16, t);
          this.waterIn = true;
        })
        .catch((e) => console.warn("The sea's water map unavailable:", e));
    const job = Promise.all([loadEarthMaps(this.device, tier, fetcher, light), geoidJob]).then(([maps, geoid]) => {
      if (geoid && !this.geoidIn) {
        this.device.queue.writeBuffer(this.bodyBuf, TABLE_GEOID * 16, geoidTable(geoid, seaTide()));
        this.geoidIn = true;
      }
      return maps;
    });
    const oom = this.device.popErrorScope();
    (first ? loading.track("earth", "", job) : job)
      .then(async (maps) => {
        // (a later request won — another tier, or none): these are not used
        if (token !== this.earthJob) return [maps.cube, maps.night, maps.elev].forEach((t) => t.destroy());
        if (await oom) {
          [maps.cube, maps.night, maps.elev].forEach((t) => t.destroy());
          console.warn(`Out of GPU memory for the Earth's ${tier} maps`);
          this.earthCap = tier === "high" ? "med" : "none";
          if (tier === "high") this.requestEarthMaps("med");
          else this.releaseEarthMaps();
          return;
        }
        const old = this.earthMaps;
        this.earthMaps = maps;
        // (a new night cube: the day's clouds made in it again)
        this.dayCloudsOf = null;
        // (the ground the ship stands on: the heights drawn — the terrain tiles over the map; the maps'
        // tier, hence the hardware's on a weak one, deliberately: quality-policy.ts, earthMapQuality)
        if (maps.heights) {
          const { map, W, H } = maps.heights;
          // (the runways graded: the gear rolls on them — game/sites.ts)
          // (J2-2: the contact ground — the drawn one wherever it holds the contact's level, the world's tiles held round the
          // flown craft else: never the camera's choice — earth-tiles.ts groundAt, setAnchors)
          const ground = earthHeightSampler(
            map,
            W,
            H,
            (q, foot) => this.earthTiles.groundAt(q, foot),
            runwayGrade,
            (q) => !!this.earthTiles.dryAt(Math.asin(Math.min(Math.max(q[2], -1), 1)), Math.atan2(q[1], q[0])),
          );
          setGroundRelief("earth", ground);
          this.earthGroundOf = ground;

          // (a craft put there waits for it: the contact's level in — one coarser near enough —, its cell's buildings)
          setGroundHere("earth", (lat, lon) => {
            const at = this.earthTiles.contactAt(lat, lon);
            return at.z >= at.contactZ - 1 && (!this.nearCellsWant || (this.nearMeshes?.hasCell(lat, lon) ?? false));
          });
          // (a tile that will not load — offline, refused: the map's heights there, as the ground had them)
          this.earthTiles.fallback = tileFallbackSampler(map, W, H);
          // (the sea's own life — game/seasim.ts —: its ships where the water is deep enough for each — the oceans' mask's
          // distance to the land: the map holds no bathymetry —, read once)
          if (!this.seaMaskAsked) {
            this.seaMaskAsked = true;
            loadSeaMask(OCEAN_MASK_URL).then(
              () => (this.seaMask = "ok"),
              (e) => {
                this.seaMask = String(e);
                console.warn("the sea's mask:", e);
              },
            );
          }
          // (the relief's ceiling round the camera: the map's highest in 1° cells)
          this.mapCells = new MapCells(map, W, H);
        }
        if (this.live) this.bindTarget(this.live);
        if (this.offline) {
          this.bindTarget(this.offline.target);
          // (an offline render begun before them: begun again)
          Object.assign(this.offline, { sampleIndex: 0, bandY: 0, done: false });
        }
        // (the old ones once the frames drawing with them are done)
        void this.device.queue.onSubmittedWorkDone().then(() => [old.cube, old.night, old.elev].forEach((t) => t.destroy()));
        this.invalidate();
        this.onAssets?.();
      })
      .catch((e) => console.warn("Earth maps unavailable:", e));
  }

  /**
   * The clouds of the day wanted now (the real weather chosen, the Earth's maps in, a mosaic that day): the
   * day's fetched and made if it is not here; true when they are in (the tracer reads them).
   */
  private dayCloudsWanted(s: Settings, time: number): boolean {
    if (s.weather !== "real" || !this.dayCloudsOn || !this.earthMaps.tier) return false;
    // (Q5 C5: the two days the game's time falls between, region by region — each seen near 13:30 local solar time —,
    // mixed again every half hour of the game)
    const p0 = dayCloudsPair(utcOf(time), Date.now());
    if (!p0) return false;
    // (the mix off — a measure's A/B —: the first day's alone)
    const pair = this.dayCloudsMixOn ? p0 : { ...p0, b: null };
    const key = `${pair.a.date}|${pair.b?.date ?? ""}|${Math.round(pair.hours * 2) / 2}`;
    if (this.dayCloudsOf?.key === key) return true;
    const need = [pair.a, ...(pair.b ? [pair.b] : [])].filter((d) => !this.dayCloudsImages.has(d.date));
    const failed = (d: { date: string }) => this.dayCloudsFail?.date === d.date && Date.now() - this.dayCloudsFail.at < 5 * 60e3;
    // (the next day's failing: the first alone)
    const ready = need.length === 0 || (need.length === 1 && need[0] === pair.b && failed(pair.b!));
    // (its two pipelines asked ahead, while the day's images download — B5: never compiled in the frame)
    const pipesIn = dayCloudsReady(this.device, this.earthMaps.night.format);
    if (ready && pipesIn) {
      const a = this.dayCloudsImages.get(pair.a.date)!;
      const b = pair.b ? (this.dayCloudsImages.get(pair.b.date) ?? null) : null;
      buildDayClouds(this.device, a.img, this.earthMaps.cube, this.earthMaps.night, b?.img ?? null, pair.hours);
      this.dayCloudsOf = { date: pair.a.date, layer: pair.a.layer, next: b ? pair.b!.date : null, key };
      // (the others let go: the first day's, the next's and the day before's kept)
      const keep = [-1, 0, 1].map((k) => new Date(pair.a.day + k * 86400e3).toISOString().slice(0, 10));
      for (const [d, v] of this.dayCloudsImages)
        if (!keep.includes(d)) {
          v.img.close();
          this.dayCloudsImages.delete(d);
        }
      this.invalidate();
      return true;
    }
    const next = need.find((d) => !failed(d));
    if (next && this.dayCloudsJob === null) this.loadDayClouds(next);
    // (meanwhile the mix in the night cube, if it is of the same first day)
    return this.dayCloudsOf?.date === pair.a.date;
  }

  /** The air's refractivity at sea level (n − 1): 2.93·10⁻⁴ at 15 °C and 1013.25 hPa, as the density —
   *  the real weather's temperature at the ground when it is in (refraction.ts). */
  /** (R2) the air in force: the real weather's (its model's, its METAR's), else the drawn refractivity's temperature, standard */
  airState(s: Settings): AirState {
    const w = s.weather === "real" ? this.weatherReal : undefined;
    if (w?.model) return airOfModel(w.model);
    if (w?.air) return airOfModel({ T: w.air.T, Td: w.air.Td, p: w.air.qnh, pMsl: w.air.qnh });
    return { pMsl: 101325, tGround: 15, rh: 0.5 };
  }
  /** the tables for the air in force: a new builder when the air changed (to 0.1 °C, 10 Pa, 1 %), a slice of ~2 ms a frame,
   *  published whole — the tracer's table and refraction.ts's at once */
  private stepRefrTable(s: Settings) {
    // (off — a measure's A/B —: the header put to 0, the exponential air drawn and computed; on again: published anew)
    if (!this.refrTablesOn) {
      if (this.refrPublished) {
        this.device.queue.writeBuffer(this.bodyBuf, TABLE_REFR * 16, new Float32Array(4));
        setRefractionTable(null);
        this.refrPublished = "";
        this.refrKey = "";
      }
      return;
    }
    const a = this.airState(s);
    const key = `${Math.round(a.pMsl / 10)}|${a.tGround.toFixed(1)}|${a.rh.toFixed(2)}`;
    if (key !== this.refrKey) {
      this.refrKey = key;
      this.refrBuilder = new RefrTableBuilder(a);
    }
    const f = this.refrBuilder?.step(2);
    if (!f) return;
    this.device.queue.writeBuffer(this.bodyBuf, TABLE_REFR * 16, f as Float32Array<ArrayBuffer>);
    setRefractionTable(f);
    this.refrPublished = key;
    this.refrData = f;
    this.refrBuilder = null;
  }
  /** (Q5 C1) the transmittance table built a slice a frame (~2 ms), published whole — the tracer's table and earth-air.ts's at
   *  once; off: its header put to 0 (Chapman's column, drawn and computed) */
  private stepTransmittanceLut(aerosolPlace: { lat: number; lon: number; ms: number } | null) {
    if (!this.tlutOn) {
      if (this.tlutPublished) {
        this.device.queue.writeBuffer(this.bodyBuf, TABLE_TLUT * 16, new Float32Array(4));
        setTransmittanceLut(null);
        this.tlutPublished = false;
      }
      return;
    }
    // (C3: the day's aerosols — the real weather's place and hour, CAMS's —: the tables built again when they change by 5 %)
    const aod = this.aerosolOverride ?? (aerosolPlace ? this.aerosolFeed.peek(aerosolPlace.lat, aerosolPlace.lon, aerosolPlace.ms) : null);
    this.aerosolSource = this.aerosolOverride === null && aod !== null ? "cams" : "ordinary";
    const want = +((aod ?? AOD_DEFAULT) / AOD_DEFAULT).toFixed(2);
    if (Math.abs(want - this.tlutWanted) > 0.05 * Math.max(this.tlutWanted, 0.2)) {
      this.tlutWanted = want;
      this.tlutBuilder = new TransmittanceLutBuilder(want);
    }
    if (this.tlutPublished && this.tlutBuilder?.aerosols !== this.tlutAerosols && this.tlutBuilder) {
      const f = this.tlutBuilder.step(2);
      if (f) {
        this.device.queue.writeBuffer(this.bodyBuf, TABLE_TLUT * 16, f as Float32Array<ArrayBuffer>);
        setTransmittanceLut(f);
        this.tlutAerosols = this.tlutBuilder.aerosols;
        this.msPublished = true;
      }
      return;
    }
    if (this.tlutPublished) {
      // (the multiple scattering's header alone put to 0 or back: its A/B)
      if (this.msLutOn !== this.msPublished && this.tlutBuilder?.done) {
        const f = this.tlutBuilder.done;
        this.device.queue.writeBuffer(
          this.bodyBuf,
          (TABLE_TLUT + MSLUT_OFF) * 16,
          (this.msLutOn ? f.slice(4 * MSLUT_OFF, 4 * MSLUT_OFF + 4) : new Float32Array(4)) as Float32Array<ArrayBuffer>,
        );
        this.msPublished = this.msLutOn;
      }
      return;
    }
    const f = (this.tlutBuilder ??= new TransmittanceLutBuilder()).step(2);
    if (!f) return;
    this.device.queue.writeBuffer(this.bodyBuf, TABLE_TLUT * 16, f as Float32Array<ArrayBuffer>);
    setTransmittanceLut(f);
    this.tlutPublished = true;
    this.tlutAerosols = this.tlutBuilder!.aerosols;
    this.msPublished = true;
  }
  refractivity(s: Settings): number {
    const m = s.weather === "real" ? this.weatherReal?.model : undefined;
    return seaRefractivity(m ? m.T : 15);
  }

  /** The satellites' mosaic of the day in force (the map's weather layer), or null. */
  dayCloudsMosaic(): { img: ImageBitmap; date: string; layer: string } | null {
    const d = this.dayCloudsOf ? this.dayCloudsImages.get(this.dayCloudsOf.date) : undefined;
    return d && this.dayCloudsOf ? { img: d.img, date: this.dayCloudsOf.date, layer: d.layer } : null;
  }

  private loadDayClouds(w: { date: string; layer: string }) {
    this.dayCloudsJob = w.date;
    fetch(dayCloudsUrl(w.layer, w.date))
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`${r.status}`))))
      .then((b) => createImageBitmap(b, { colorSpaceConversion: "none", premultiplyAlpha: "none" }))
      .then((img) => {
        this.dayCloudsImages.get(w.date)?.img.close();
        this.dayCloudsImages.set(w.date, { layer: w.layer, img });
        this.dayCloudsJob = null;
        // (mixed on the next frame: dayCloudsWanted)
        this.invalidate();
      })
      .catch((e) => {
        console.warn(`The clouds of ${w.date} unavailable:`, e);
        this.dayCloudsFail = { date: w.date, at: Date.now() };
        this.dayCloudsJob = null;
      });
  }

  /** Frees the Earth's maps (it is a few pixels across, or out of the scene): the placeholder back. */
  private releaseEarthMaps() {
    this.earthWant = null;
    this.earthJob++;
    const old = this.earthMaps;
    if (!old.tier) return;
    this.earthMaps = placeholderEarth(this.device);
    this.dayCloudsOf = null;
    if (this.live) this.bindTarget(this.live);
    if (this.offline) this.bindTarget(this.offline.target);
    void this.device.queue.onSubmittedWorkDone().then(() => [old.cube, old.night, old.elev].forEach((t) => t.destroy()));
    this.invalidate();
  }

  /** Frees the GPU at once (the page going away). */
  release() {
    this.earthScenery.dispose();
    this.earthSurface.dispose();
    this.horizonMaps.cancel();
    this.earthHorizons?.dispose();
    this.earthShore?.dispose();
    this.terrainSurfaceCache?.dispose();
    this.terrainRaster?.dispose();
    this.buildingFar?.dispose();
    this.buildingFar = null;
    this.streetFar?.dispose();
    this.streetSceneUnlisten?.();
    this.streetSceneUnlisten = null;
    this.streetFar = null;
    this.nearMeshes?.dispose();
    this.nearMeshes = null;
    this.sceneryRaster?.dispose();
    // (marked first: its loss then read as the page's own release, not recovered — gpu-loss.ts)
    markReleased(this.device);
    this.device.destroy();
  }

  /** Frees the finer maps (the camera left their world): the placeholder back. */
  private releaseHd() {
    const old = this.hdMap;
    if (old.mode === "full") this.groundHeights(old, null);
    this.hdMap = placeholderHd(this.device);
    this.hdLoading = null;
    if (this.live) this.bindTarget(this.live);
    if (this.offline) this.bindTarget(this.offline.target);
    void this.device.queue.onSubmittedWorkDone().then(() => (old.color.destroy(), old.relief.destroy()));
    this.invalidate();
  }

  /** The ground a craft stands on: a world's measured heights while its finer maps are drawn (or not). */
  private groundHeights(m: HdMap, on: HdMap | null) {
    // (Titan's seas: their map to the CPU too — the ground the walker and the gear stand on, terrain.ts titanRelief)
    if (m.name === "titan") {
      // (and its radar's tiles — imagery alone: its albedo's detail, moon-tiles.ts WORLDS.titan)
      this.moonTiles.fallback = null;
      if (on) this.moonTiles.setWorld("titan");
      else this.moonTiles.clear();
      const url = HD_SETS.titan?.seas;
      if (!on || !url) setTitanSeas(null);
      else
        void seasPixels(url).then(
          (p) => this.hdMap === on && setTitanSeas(p.px, p.W, p.H),
          () => {},
        );
      return;
    }
    const id = m.name && m.dem ? SOLAR_BODIES.find((b) => b.map === m.name)?.id : undefined;
    if (!id) return;
    const g = on?.dem ? mapHeightSampler(on.dem.map, on.dem.W, on.dem.H) : null;
    // (the Moon, Mars: their relief tiles round the camera over the global map — moon-tiles.ts, the tracer's moonH; Venus: its
    // radar's imagery tiles over its global relief)
    if (WORLDS[id]) {
      if (g) this.moonTiles.setWorld(id);
      this.moonTiles.fallback = g;
      if (!g) this.moonTiles.clear();
      const t = this.moonTiles;
      setGroundHeights(
        id,
        g
          ? (q) => {
              const f = t.heightAt(q, 0.05);
              return f.rem >= 1 ? g(q) : f.h + (f.rem > 1e-4 ? f.rem * g(q) : 0);
            }
          : null,
      );
      return;
    }
    setGroundHeights(id, g);
  }

  /** Streams in a world's finer maps (the previous ones freed once loaded): all of them ("full": the near or pinned world — its
   *  heights the CPU's ground), or its relief alone ("relief": a world looked at from afar, H1b — the CPU's ground untouched). */
  private requestHd(name: MapName, mode: HdMode) {
    const key = `${name}:${mode}`;
    if ((this.hdMap.name === name && this.hdMap.mode === mode) || this.hdLoading === key) return;
    this.hdLoading = key;
    loadHdMap(this.device, name, this.tier, mode)
      .then((m) => {
        // (superseded while it loaded: both its textures freed — the relief leaked before)
        if (!m || this.hdLoading !== key) {
          if (m) m.color.destroy(), m.relief.destroy();
          return;
        }
        // (published at once: the world, its mode, its relief — the horizon maps restart on it, read once baked)
        const old = this.hdMap;
        if (old.mode === "full") this.groundHeights(old, null);
        this.hdMap = m;
        this.hdGeneration++;
        this.hdLoading = null;
        if (m.mode === "full") this.groundHeights(m, m);
        if (this.live) this.bindTarget(this.live);
        if (this.offline) this.bindTarget(this.offline.target);
        void this.device.queue.onSubmittedWorkDone().then(() => (old.color.destroy(), old.relief.destroy()));
        this.invalidate();
        this.onAssets?.();
      })
      .catch((e) => {
        if (this.hdLoading === key) this.hdLoading = null;
        console.warn("Finer maps unavailable:", e);
      });
  }

  get realSkyLoaded() {
    return this.skyReady;
  }

  /** what the browser gave to draw with at the last asking: a card, the processor in its place, nothing (undefined: not asked yet) —
   *  the start's failure page says it (ui/startfail.ts) */
  static drawsWith: "card" | "processor" | "none" | undefined;

  static async create(canvas: HTMLCanvasElement): Promise<Renderer> {
    let device: GPUDevice | null = null;
    let abandoned = false;
    let cancelTimeout!: () => void;
    let rejectLost!: (error: Error) => void;
    // (180 s of the page seen: a tab left in the background while it starts is not declared hung)
    const unavailable = new Promise<never>((_, reject) => {
      rejectLost = reject;
      cancelTimeout = visibleTimeout(180_000, () => reject(new Error(`Graphics startup timed out after 180 s (${gpuDiagnostics.stage})`)));
    });
    try {
      return await Promise.race([
        Renderer.createGraphics(canvas, (created) => {
          device = created;
          if (abandoned) {
            markReleased(created);
            created.destroy();
            throw new Error("Graphics startup already terminated");
          }
          void created.lost.then((info) =>
            rejectLost(new Error(`GPU lost during startup (${info.reason}): ${info.message || "No explanation supplied by browser"}`)),
          );
        }),
        unavailable,
      ]);
    } catch (error) {
      abandoned = true;
      if (device) markReleased(device);
      (device as GPUDevice | null)?.destroy();
      throw error;
    } finally {
      cancelTimeout();
    }
  }

  private static async createGraphics(canvas: HTMLCanvasElement, onDevice: (device: GPUDevice) => void): Promise<Renderer> {
    gpuDiagnostics.enter("webgpu-availability");
    if (!navigator.gpu) throw new Error(t("WebGPU is not available in this browser."));
    loading.stage("gpu", t("WebGPU — the graphics device"), { weight: 0.5, indeterminate: true, eta: 0.5 });
    loading.stage("shaders", t("Shaders — geodesics, disk, sky, Ranger"), { weight: 1 });
    gpuDiagnostics.enter("adapter-request");
    // (asked again for ~8 s when none comes: after a loss Safari gave none at once — the iPad, 9 Dec 2026 —; the last try
    // without the power preference — gpu-loss.ts adapterPatiently)
    const gpu = navigator.gpu;
    const adapter = await adapterPatiently(
      (k) => gpu.requestAdapter(k < ADAPTER_WAITS.length ? { powerPreference: "high-performance" } : {}),
      ADAPTER_WAITS,
      undefined,
      (k, ms) => gpuDiagnostics.record("adapter-retry", `no adapter at try ${k + 1}: again in ${ms} ms`),
    );
    Renderer.drawsWith = !adapter ? "none" : drawsOnProcessor(adapter.info) ? "processor" : "card";
    if (!adapter) throw new Error(t("No WebGPU adapter found."));
    // (which GPU, said at once — a Windows laptop on its integrated GPU is told how to move to the dedicated one before
    // the shaders' long compile there, not after it: gpu-choice.ts)
    gpuChoice.observe({
      vendor: adapter.info?.vendor ?? "",
      architecture: adapter.info?.architecture,
      description: adapter.info?.description,
    });
    gpuDiagnostics.setContext({
      adapter: {
        vendor: adapter.info?.vendor,
        architecture: adapter.info?.architecture,
        device: adapter.info?.device,
        description: adapter.info?.description,
        features: [...adapter.features].sort(),
        limits: Object.fromEntries(
          [
            "maxStorageBuffersPerShaderStage",
            "maxBufferSize",
            "maxStorageBufferBindingSize",
            "maxTextureDimension2D",
            "maxComputeInvocationsPerWorkgroup",
            "maxComputeWorkgroupStorageSize",
          ].map((key) => [key, (adapter.limits as unknown as Record<string, number>)[key]]),
        ),
      },
    });
    // (the tracer's bind group holds 8 storage buffers — WebGPU's default, every adapter's: PLAN-MONDE M9;
    // before, 10 shut out a part of Android and Safari)
    gpuDiagnostics.enter("device-request");
    const device = await adapter.requestDevice({
      // (the GPU profiler's timestamps, when the adapter has them)
      // (and the compressed textures it samples: the colour maps' KTX2, transcoded to BC7 or ASTC)
      requiredFeatures: (["timestamp-query", "texture-compression-bc", "texture-compression-astc"] as GPUFeatureName[]).filter((f) =>
        adapter.features.has(f),
      ),
      requiredLimits: {
        maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize,
        maxBufferSize: adapter.limits.maxBufferSize,
        maxTextureDimension2D: adapter.limits.maxTextureDimension2D,
        maxSampledTexturesPerShaderStage: Math.min(
          Math.max(
            AERIAL_TEXTURE_LIMIT,
            RASTER_HINT_TEXTURE_LIMIT,
            SUN_SHADOW_TEXTURE_LIMIT,
            CLOUD_PASS_TEXTURE_LIMIT,
            CLOUD_SHADOW_TEXTURE_LIMIT,
            TREE_SHADOW_TEXTURE_LIMIT,
            HORIZON_TEXTURE_LIMIT,
            ORTHO_TEXTURE_LIMIT,
            GTAO_TEXTURE_LIMIT,
            DETAIL_TEXTURE_LIMIT,
            LITE_DEFERRED_TEXTURE_LIMIT,
            IMPOSTOR_TEXTURE_LIMIT,
          ),
          adapter.limits.maxSampledTexturesPerShaderStage,
          // (a test's cap — the page's hash gpuTextures=N —: a device with fewer, its features' stand-ins drawn)
          Number(new URLSearchParams(location.hash.slice(1)).get("gpuTextures")) || Number.POSITIVE_INFINITY,
        ),
        maxStorageBuffersPerShaderStage: Math.min(SCENERY_STORAGE_LIMIT, adapter.limits.maxStorageBuffersPerShaderStage),
      },
    });
    onDevice(device);
    // (PLAN-RENDU-VIDEO-AAA RV1: every pipeline compiled on it counted until it settles — renderer.frameCompleteness)
    trackPipelines(device);
    // (the device lost — a driver reset, the GPU's memory exhausted —: said to the page, which saves the
    // flight and makes the renderer again; nothing more is sent to it. Who lost it is read from the page's own
    // marks, never from the browser's reason: Safari reports a real loss as "destroyed" — gpu-loss.ts, 9 Dec 2026)
    const lost = device.lost.then((info) => {
      const kind = lossKind(device, info.reason);
      gpuDiagnostics.record(`device-lost:${info.reason}:${kind}`, info.message || "Browser supplied no explanation", recovers(kind));
      if (kind === "lost") rememberLoss();
      console.error("WebGPU device lost:", info.message);
      return info;
    });
    // Capture errors from canvas setup and constructors as well as later frame submissions (an error
    // repeated every frame is counted by the diagnostic, its write deferred — not one write a frame).
    device.addEventListener("uncapturederror", (e) => {
      gpuDiagnostics.record("uncaptured-gpu-error", (e as GPUUncapturedErrorEvent).error);
    });
    gpuDiagnostics.enter("canvas-configuration");
    const context = canvas.getContext("webgpu");
    if (!context) throw new Error(t("Could not create a WebGPU canvas context."));
    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format, alphaMode: "opaque" });
    loading.done("gpu");
    gpuDiagnostics.enter("shader-download");
    const src = {
      trace: composeTracer(await wgsl(traceWGSL), await wgsl(forestSource), device.limits),
      seafft: await wgsl(seafftWGSL),
      display: await wgsl(displayWGSL),
      post: await wgsl(postWGSL),
      sky: await wgsl(skyWGSL),
      ship: await wgsl(shipWGSL),
      endurance: await wgsl(enduranceWGSL),
      station: await wgsl(stationWGSL),
      jwst: await wgsl(jwstWGSL),
      soho: await wgsl(sohoWGSL),
      edmundsClouds: await wgsl(edmundsCloudsWGSL),
      edmundsForest: await wgsl(edmundsForestWGSL),
      layerDepth: await wgsl(layerDepthWGSL),
      overlay: await wgsl(overlayWGSL),
    };
    loading.set("shaders", 0.3);
    device.pushErrorScope("validation");
    gpuDiagnostics.enter("pipeline-creation");
    const r = new Renderer(device, context, format, src);
    r.tier = guessTier(adapter);
    // (what the adapter is and can do: the benchmark's report)
    const info = (adapter as GPUAdapter & { info?: GPUAdapterInfo }).info;
    const lim = adapter.limits as unknown as Record<string, number>;
    r.adapter = {
      vendor: info?.vendor ?? "",
      architecture: info?.architecture ?? "",
      device: info?.device ?? "",
      description: info?.description ?? "",
      fallback: !!(info as (GPUAdapterInfo & { isFallbackAdapter?: boolean }) | undefined)?.isFallbackAdapter,
      features: [...adapter.features].sort(),
      limits: Object.fromEntries(
        [
          "maxStorageBuffersPerShaderStage",
          "maxSampledTexturesPerShaderStage",
          "maxBufferSize",
          "maxStorageBufferBindingSize",
          "maxTextureDimension2D",
          "maxComputeInvocationsPerWorkgroup",
          "maxComputeWorkgroupStorageSize",
          "maxBindGroups",
        ].map((k) => [k, lim[k] ?? 0]),
      ),
    };
    // (this adapter's tier measured an earlier session: start from it rather than the guess — the
    // measure corrects the guess's known blindnesses, Apple's especially — plan §3.4)
    const remembered = rememberedLevel(adapterId(r.adapter));
    if (remembered !== null && remembered !== r.tier.level) r.tier = tierAt(remembered, `${r.tier.label} · remembered`);
    void lost.then((info) => {
      r.earthScenery.dispose();
      r.earthSurface.dispose();
      r.terrainSurfaceCache?.dispose();
      r.terrainRaster?.dispose();
      r.buildingFar?.dispose();
      r.buildingFar = null;
      r.streetFar?.dispose();
      r.streetFar = null;
      r.streetSceneUnlisten?.();
      r.streetSceneUnlisten = null;
      r.nearMeshes?.dispose();
      r.nearMeshes = null;
      r.sceneryRaster?.dispose();
      // (a loss simulated — the e2e's, __bh.gpu.lose(): the device destroyed — told as a real one; the page's own
      // release not recovered; every other loss recovered, whatever the browser's reason — gpu-loss.ts)
      const kind = lossKind(device, info.reason);
      r.lost = kind === "lost" ? info.message || t("the GPU was reset") : kind;
      if (r.offline) r.offline.error = r.lost;
      if (recovers(kind)) r.onLost?.(r.lost);
    });
    // (errors the code did not scope: counted, the first ones told — a silent black image otherwise;
    // the console has the first ten, the diagnostic counts them all)
    device.addEventListener("uncapturederror", (e) => {
      const err = (e as GPUUncapturedErrorEvent).error;
      const m = err.message;
      r.gpuErrors++;
      // (an allocation refused: counted apart — a Studio film's larger canvas checked by it, PLAN-RENDU-VIDEO-AAA RV6)
      if (typeof GPUOutOfMemoryError !== "undefined" && err instanceof GPUOutOfMemoryError) {
        r.gpuOutOfMemory++;
        r.gpuOutOfMemoryLast = m;
      }
      if (r.gpuErrors <= 10) console.error("WebGPU error:", m);
      if (r.gpuErrors <= 3) r.onGpuError?.(m);
    });
    // (the pipelines compile in the GPU process: the display and post chain awaited below; the tracer —
    // the scene's specialised kernel — at the first frame, the general one after it; optional LUT/quality
    // pipelines start later. Their independent failures preserve realtime
    // rendering and are exposed through pipelineStatus, the HUD and offlineStatus.error.)
    loading.stage("pipelines", t("Compiling the ray tracer — first image"), {
      weight: 4,
      indeterminate: true,
      eta: 3,
      remaining: () => r.sceneCompileEta(),
    });
    // (its failure held as a value: told after the WGSL's own messages, which name the line; the
    // display's and the post chain's async compiles are part of what the first frame needs)
    const tracerFailure = r.auxCompiled.then(
      () => null,
      (e: Error) => e,
    );
    // (the shaders' own messages, which name the line: the modules the constructor already made
    // are read back — the tracer's 6 362 lines are not parsed twice — and all in parallel, the
    // loading bar advancing as each answers)
    const modules: [string, GPUShaderModule][] = [
      ["trace", r.traceModule],
      ["display", r.displayModule],
      ["post", r.postModule],
      ["sky", r.skyBuilder.module],
      ["ship", r.ship.module],
      ["endurance", r.endurance.module],
      ["station", r.station.module],
      ["character", r.characterRenderer.module],
      ["overlay", r.chart.module],
    ];
    let checked = 0;
    gpuDiagnostics.enter("shader-validation");
    const failures = await Promise.all(
      modules.map(async ([name, module]) => {
        const info = await module.getCompilationInfo();
        loading.set("shaders", 0.3 + (0.7 * ++checked) / modules.length);
        const errors = info.messages.filter((m) => m.type === "error");
        return errors.length
          ? `${tf("{0}.wgsl failed to compile:", name)}\n${errors.map((m) => `  ${m.lineNum}:${m.linePos} ${m.message}`).join("\n")}`
          : null;
      }),
    );
    const failure0 = failures.find((f) => f !== null);
    if (failure0) throw new Error(failure0);
    gpuDiagnostics.enter("core-pipeline-compilation");
    const failure = await tracerFailure;
    if (failure) throw new Error(tf("The ray tracer's pipelines failed to compile: {0}", failure.message));
    const err = await device.popErrorScope();
    if (err) throw new Error(tf("WebGPU pipeline creation failed: {0}", err.message));
    loading.done("shaders");
    // (the scene's tracer compiles from the first frame on: "first-frame" once it has landed)
    gpuDiagnostics.enter("tracer-compilation");
    return r;
  }

  /** Extended-range output currently active on the canvas. */
  get hdr() {
    return this.hdrActive;
  }

  /**
   * Switches the canvas between SDR (preferred 8-bit format) and extended range (rgba16float with
   * tone mapping "extended": values above 1 are shown brighter than SDR white on EDR/HDR screens).
   */
  private configureOutput(s: Settings) {
    const screenHdr = globalThis.matchMedia?.("(dynamic-range: high)").matches ?? false;
    const want = s.hdr === "on" || (s.hdr === "auto" && screenHdr);
    if (want === this.hdrActive) return;
    this.hdrActive = want;
    this.context.configure(
      want
        ? { device: this.device, format: "rgba16float", alphaMode: "opaque", toneMapping: { mode: "extended" } }
        : { device: this.device, format: this.sdrFormat, alphaMode: "opaque" },
    );
  }

  /** the sky chart's lines over the image (skychart.ts) */
  private chart: ChartOverlay;
  /** deep-sky survey compositing pass for the AAA telescope (telescope/deep-sky-pass.ts) */
  readonly deepSky: DeepSkyPass;
  private chartDirty = false;
  /** Updates deep-sky render parameters and marks the overlay dirty so paused frames redraw immediately. */
  setDeepSkyParams(p: Partial<DeepSkyRenderParams>) {
    Object.assign(this.deepSky.params, p);
    this.chartDirty = true;
  }
  /** Marks the deep-sky pass dirty after a cutout upload or clear. */
  markDeepSkyDirty() {
    this.chartDirty = true;
  }
  /** the sky chart's lines from now on (skychart.ts's segments; none: null) — redrawn at once, even over a
   *  still image */
  setChart(segs: Float32Array | null, count: number) {
    if (!segs && !this.chart.active) return;
    this.chart.set(segs, count);
    this.chartDirty = true;
  }
  /** the magnetospheres' diagram (AM7): the near body's field lines, magnetopause and bow shock, lines in space behind what
   *  hides them (chartoverlay.ts in its depth mode) */
  private magneto: ChartOverlay;
  /** the diagram's labels this frame (ui/overlay.ts draws them): their anchor in the image's NDC, their name (English: the overlay
   *  translates), their colour */
  magnetoLabels: { x: number; y: number; text: string; colour: string; note?: string }[] = [];
  /** the solar wind the Earth's diagram drew from (solar-wind.ts; null: none drawn) */
  magnetoWind: ReturnType<typeof solarWindFor> | null = null;
  private updateMagneto(
    s: Settings,
    cam: CameraFrame,
    near: ReturnType<typeof localPatch>,
    bodies: GpuBody[],
    aspect: number,
    tanH: number,
    sceneMs: number,
  ) {
    const id = near ? bodies[near.index]?.id : undefined;
    if (!s.magnetosphere || !near || !id || !(id in SHELLS)) {
      if (this.magneto.active) {
        this.magneto.set(null, 0);
        this.magneto.setVolume(null);
      }
      this.magnetoLabels = [];
      return;
    }
    const body = id as keyof typeof SHELLS;
    const C = near.centre,
      A = near.axes;
    const R = near.radius;
    const out: number[] = [];
    const proj = (p: Vec3) => {
      const z = p[0] * cam.fwd[0] + p[1] * cam.fwd[1] + p[2] * cam.fwd[2];
      // (not within half a radius of the camera: a shell passing by it drew long straight strokes across the image)
      if (z <= 0.5) return null;
      return [
        (p[0] * cam.right[0] + p[1] * cam.right[1] + p[2] * cam.right[2]) / (z * tanH * aspect),
        (p[0] * cam.up[0] + p[1] * cam.up[1] + p[2] * cam.up[2]) / (z * tanH),
        Math.hypot(p[0], p[1], p[2]) * R,
      ];
    };
    // (a stroke: a soft halo under a fine core — the overlay keeps the stronger of the two —, its colour and alpha per segment;
    // farther than the planet's centre, dimmer: the depth read at a glance)
    const back = Math.hypot(C[0], C[1], C[2]) * R;
    const line = (pts: Vec3[], col: (i: number) => number[], width: number, glow: number) => {
      let a = proj(pts[0]!);
      for (let i = 1; i < pts.length; i++) {
        const b = proj(pts[i]!);
        if (a && b && Math.max(Math.abs(a[0]!), Math.abs(a[1]!), Math.abs(b[0]!), Math.abs(b[1]!)) < 4) {
          const c = col(i);
          const k = c[3]! * (a[2]! > back ? 0.55 : 1);
          out.push(a[0]!, a[1]!, b[0]!, b[1]!, c[0]!, c[1]!, c[2]!, k * 0.16, glow, 0, a[2]!, b[2]!);
          out.push(a[0]!, a[1]!, b[0]!, b[1]!, c[0]!, c[1]!, c[2]!, k, width, 0, a[2]!, b[2]!);
        }
        a = b;
      }
    };
    // (the body's axes → the camera's: the centre plus each coordinate along its axis there, in its radii)
    const toCam = (q: Vec3): Vec3 => [
      C[0] + q[0] * A[0][0] + q[1] * A[1][0] + q[2] * A[2][0],
      C[1] + q[0] * A[0][1] + q[1] * A[1][1] + q[2] * A[2][1],
      C[2] + q[0] * A[0][2] + q[1] * A[1][2] + q[2] * A[2][2],
    ];
    const dirCam = (q: Vec3): Vec3 => [
      q[0] * A[0][0] + q[1] * A[1][0] + q[2] * A[2][0],
      q[0] * A[0][1] + q[1] * A[1][1] + q[2] * A[2][1],
      q[0] * A[0][2] + q[1] * A[1][2] + q[2] * A[2][2],
    ];
    const lines = fieldLines(body);
    let lo = Infinity,
      hi = -Infinity;
    for (const f of lines) for (const v of f.logB) (lo = Math.min(lo, v)), (hi = Math.max(hi, v));
    const cl = Math.hypot(C[0], C[1], C[2]) || 1;
    const view: Vec3 = [C[0] / cl, C[1] / cl, C[2] / cl];
    // (the field's strength along each line, log |B|: pale gold at the planet, orange, magenta, violet far out)
    const ramp = (t: number) => {
      const P = [
        [0.52, 0.38, 1.0],
        [0.92, 0.32, 0.72],
        [1.0, 0.62, 0.3],
        [1.0, 0.9, 0.62],
      ];
      const x = Math.min(Math.max(t, 0), 1) * 3,
        i = Math.min(Math.floor(x), 2),
        f = x - i;
      return P[i]!.map((c, k) => c + (P[i + 1]![k]! - c) * f);
    };
    // (the field's direction along the lines — its pulses run with it: out of the southern hemisphere into the northern at the
    // Earth, the other way at Jupiter, its north polarity reversed —; a pulse every 3 radii, 0.6 radius a second: a diagram's
    // clock)
    const M = MAGNETOSPHERES[body];
    const zD = M.model.dipoleNorth;
    const now = this.frameMs() / 1000;
    lines.forEach((f, idx) => {
      // (one longitude in two: the layers carry the shape, the lines the field's direction)
      if (idx % 2) return;
      // (a loop seen edge-on, a straight stroke through the planet: faded out)
      const n = dirCam(f.normal);
      const edge = Math.abs(n[0] * view[0] + n[1] * view[1] + n[2] * view[2]);
      const fade = Math.min(Math.max((edge - 0.12) / 0.3, 0), 1);
      if (fade <= 0) return;
      const p0 = f.points[0]!;
      const south = p0[0] * zD[0] + p0[1] * zD[1] + p0[2] * zD[2] < 0;
      const dir = (south ? 1 : -1) * -M.model.northPolarity;
      const arc = [0];
      for (let i = 1; i < f.points.length; i++) {
        const a = f.points[i - 1]!,
          b = f.points[i]!;
        arc.push(arc[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
      }
      line(
        f.points.map(toCam),
        (i) => {
          const t = ((f.logB[i - 1]! + f.logB[i]!) / 2 - lo) / Math.max(hi - lo, 1e-6);
          const ph = ((((arc[i]! - dir * 0.6 * now * Math.max(1, f.L / 3)) / 3) % 1) + 1) % 1;
          const pulse = 0.45 + 1.1 * Math.exp(-(((ph - 0.5) / 0.06) ** 2));
          return [...ramp(t), Math.min((0.16 + 0.34 * t) * fade * pulse, 1)];
        },
        1.1,
        3.5,
      );
    });
    // (the Earth's boundaries from the real solar wind — NOAA's, propagated to the bow shock: Shue et al. 1998 —, the typical
    // wind's without data; the other bodies' their typical standoffs)
    const wind = body === "earth" ? solarWindFor(sceneMs) : null;
    this.magnetoWind = wind;
    const standoff = wind ? wind.r0 : M.standoff,
      flaring = wind ? wind.alpha : M.flaring,
      shock = wind ? wind.shock : M.shock;
    // (the boundaries and the belts: glowing layers — overlay.wgsl fsMagVol)
    const V = VOLUMES[body];
    const dip = dirCam(zD as Vec3);
    const L = near.light;
    // (their labels: at the noses towards the Sun, upstream, down the tail, the belts on either side across the view)
    const labels: { at: Vec3; text: string; colour: string; note?: string }[] = [];
    const along = (d: Vec3, k: number): Vec3 => [C[0] + d[0] * k, C[1] + d[1] * k, C[2] + d[2] * k];
    const Ls = [L[0]!, L[1]!, L[2]!] as Vec3;
    labels.push({ at: along(Ls, standoff), text: "Magnetopause", colour: "rgba(140, 210, 255, 0.95)" });
    labels.push({ at: along(Ls, shock), text: "Bow shock", colour: "rgba(220, 228, 240, 0.9)" });
    // (the wind's figures beside its label: NOAA's now, an old reading, or the typical one — said so)
    const fmt = (x: number, d = 0) => x.toFixed(d);
    const windNote = wind
      ? ` · ${fmt(wind.v)} km/s · ${fmt(wind.n, 1)} cm⁻³ · Bz ${wind.bz >= 0 ? "+" : ""}${fmt(wind.bz, 1)} nT · ${fmt(wind.pd, 1)} nPa · ${wind.source === "typical" ? "typical" : wind.source === "live" ? "NOAA" : "NOAA (old)"}`
      : "";
    labels.push({ at: along(Ls, shock * 1.6), text: "Solar wind", colour: "rgba(255, 214, 140, 0.9)", note: windNote });
    labels.push({ at: along(Ls, -standoff * 2.2), text: "Magnetotail", colour: "rgba(140, 210, 255, 0.8)" });
    const ex = [dip[1] * view[2] - dip[2] * view[1], dip[2] * view[0] - dip[0] * view[2], dip[0] * view[1] - dip[1] * view[0]];
    const el = Math.hypot(ex[0]!, ex[1]!, ex[2]!);
    if (V && el > 1e-3) {
      const e = ex.map((x) => x / el) as Vec3;
      if (V.so > 0) labels.push({ at: along(e, V.outer), text: "Outer radiation belt · electrons", colour: "rgba(120, 200, 255, 0.95)" });
      if (V.si > 0)
        labels.push({ at: along(e, -V.inner * 1.15), text: "Inner radiation belt · protons", colour: "rgba(255, 180, 120, 0.95)" });
      if (V.torus > 0)
        labels.push({
          at: along(e, -V.torus),
          text: body === "jupiter" ? "Io plasma torus" : "Plasma torus",
          colour: "rgba(255, 130, 130, 0.95)",
        });
    }
    this.magnetoLabels = [];
    // (a label behind the planet — its line of sight through the body's sphere before it — left out)
    const hidden = (a: Vec3) => {
      const la = Math.hypot(a[0], a[1], a[2]);
      const u: Vec3 = [a[0] / la, a[1] / la, a[2] / la];
      const b = u[0] * C[0] + u[1] * C[1] + u[2] * C[2];
      const h = b * b - (C[0] * C[0] + C[1] * C[1] + C[2] * C[2]) + 1;
      return h > 0 && b - Math.sqrt(h) < la;
    };
    for (const l of labels) {
      if (hidden(l.at)) continue;
      const q = proj(l.at);
      if (q && Math.abs(q[0]!) < 0.95 && Math.abs(q[1]!) < 0.92)
        this.magnetoLabels.push({ x: q[0]!, y: q[1]!, text: l.text, colour: l.colour, note: l.note });
    }
    this.magneto.setVolume(
      new Float32Array([
        ...cam.right,
        tanH,
        ...cam.up,
        aspect,
        ...cam.fwd,
        now,
        ...C,
        R,
        ...dip,
        V ? 1 : 0,
        L[0]!,
        L[1]!,
        L[2]!,
        standoff,
        flaring,
        shock,
        V?.torus ?? 0,
        V?.st ?? 0,
        V?.inner ?? 0,
        V?.outer ?? 0,
        V?.si ?? 0,
        V?.so ?? 0,
      ]),
    );
    this.magneto.set(new Float32Array(out), out.length / 12);
    this.chartDirty = true;
  }
  /** where the image lies in an output of outW × outH (uv_out = uv · (sx, sy) + (ox, oy)): writeDisplay's */
  private displayView(target: Target, outW: number, outH: number, letterbox: boolean): [number, number, number, number] {
    if (!letterbox) return [1, 1, 0, 0];
    const k = Math.min(outW / target.width, outH / target.height);
    const sx = (target.width * k) / outW,
      sy = (target.height * k) / outH;
    return [sx, sy, (1 - sx) / 2, (1 - sy) / 2];
  }
  private encodeDeepSky(
    enc: GPUCommandEncoder,
    s: Settings,
    t: Target,
    view: GPUTextureView,
    format: GPUTextureFormat,
    outW: number,
    outH: number,
    letterbox: boolean,
  ) {
    if (!s.telescope || !this.deepSky.active) return;
    const cam = this.lastCam ?? cameraFrame(s);
    const craft = this.craftImage(t, s);
    const ship = craft && { view: craft.image.createView(), scene: craft.scene.createView(), rect: craft.rect };
    this.deepSky.encode(
      enc,
      s,
      cam,
      this.lastTime,
      view,
      format,
      outW,
      outH,
      this.displayView(t, outW, outH, letterbox),
      t.moments,
      t.sceneDepth,
      t.width,
      t.height,
      this.rasterPrimaryOn,
      this.hdrActive && format === "rgba16float",
      ship,
      this.prof.pass("deep sky").timestampWrites,
    );
  }

  /** (the lines' widths are CSS pixels of the view: output pixels per CSS pixel on the page, or — an export —
   *  per CSS pixel of the image as the page shows it) */
  private encodeChart(
    enc: GPUCommandEncoder,
    s: Settings,
    t: Target,
    view: GPUTextureView,
    format: GPUTextureFormat,
    outW: number,
    outH: number,
    letterbox: boolean,
    toCanvas = true,
  ) {
    if (!this.chart.active && !this.magneto.active) return;
    const cv = this.context.canvas as HTMLCanvasElement;
    const css = Math.max(cv.clientWidth || cv.width, 1);
    const shown = toCanvas ? css : this.offline ? this.displayView(t, cv.width, cv.height, true)[0] * css : css;
    const craft = this.craftImage(t, s);
    const ship = craft && { view: craft.image.createView(), scene: craft.scene.createView(), rect: craft.rect };
    this.chart.encode(
      enc,
      view,
      format,
      outW,
      outH,
      this.displayView(t, outW, outH, letterbox),
      t.moments,
      t.width,
      t.height,
      outW / shown,
      ship,
    );
    this.magneto.encode(
      enc,
      view,
      format,
      outW,
      outH,
      this.displayView(t, outW, outH, letterbox),
      t.moments,
      t.width,
      t.height,
      outW / shown,
    );
  }

  private get canvasPipeline() {
    return this.hdrActive ? this.export16Pipeline : this.displayPipeline;
  }

  get size() {
    return { width: this.live?.width ?? 0, height: this.live?.height ?? 0 };
  }

  /**
   * The camera's predicted free fall (black-hole frame, flat map of BL coordinates), drawn by the
   * tracer as a thin glowing dashed tube so that it is lensed like the rest of the scene. Points are
   * resampled to ≤ 256; w = fraction along the path (dashes, colour towards the end).
   */
  setCameraPath(path: { pts: [number, number, number][]; fate: string; at: number } | null) {
    if (path === this.pathKey) return false;
    this.pathKey = path;
    if (!path || path.pts.length < 2) {
      const changed = this.pathCount !== 0;
      this.pathCount = 0;
      return changed;
    }
    const n = Math.min(PATH_MAX, path.pts.length);
    const data = new Float32Array((PATH_MAX + PATH_MAX / PATH_CHUNK) * 4);
    for (let i = 0; i < n; i++) {
      const src = path.pts[Math.round((i * (path.pts.length - 1)) / (n - 1))]!;
      data.set([src[0], src[1], src[2], i / (n - 1)], i * 4);
    }
    // bounding sphere of each chunk of segments [16k, 16k + 16]
    for (let c = 0; c * PATH_CHUNK < n - 1; c++) {
      const i0 = c * PATH_CHUNK;
      const i1 = Math.min(n - 1, i0 + PATH_CHUNK);
      const ctr = [0, 0, 0];
      for (let i = i0; i <= i1; i++) for (let k = 0; k < 3; k++) ctr[k]! += data[i * 4 + k]! / (i1 - i0 + 1);
      let rad = 0;
      for (let i = i0; i <= i1; i++)
        rad = Math.max(rad, Math.hypot(data[i * 4]! - ctr[0]!, data[i * 4 + 1]! - ctr[1]!, data[i * 4 + 2]! - ctr[2]!));
      data.set([ctr[0]!, ctr[1]!, ctr[2]!, rad], (PATH_MAX + c) * 4);
    }
    this.device.queue.writeBuffer(this.bodyBuf, TABLE_PATH * 16, data);
    this.pathCount = n;
    this.pathFate = path.fate === "horizon" || path.fate === "star" ? 1 : path.fate === "escape" ? 2 : 0; // (red end: falls in)
    return true;
  }

  /** Largest offline render the device can hold (accumulation buffer + texture limits). */
  get maxRender() {
    const l = this.device.limits;
    return {
      dimension: l.maxTextureDimension2D,
      pixels: Math.floor(Math.min(l.maxBufferSize, l.maxStorageBufferBindingSize) / 16),
    };
  }

  /**
   * Realtime frames keep the samples of the last MAX_SAMPLE_AGE M of simulated time only: each pixel
   * is refreshed once every block² frames, so with time running older samples would show the disk
   * where it was up to seconds ago (smeared rotation). Still time: everything since the epoch.
   */
  private updateValidFrom(time: number) {
    const ft = this.frameTimes;
    ft.push({ stamp: this.frameStamp, time });
    while (ft.length > 1 && (ft[0]!.stamp < this.epoch || Math.abs(time - ft[0]!.time) > MAX_SAMPLE_AGE)) ft.shift();
    this.validFrom = Math.max(this.epoch, ft[0]!.stamp);
  }

  /** Scene changed: previous samples of the live view become stale. */
  /** PLAN-J2 J2-0: the global invalidations since the start (each `invalidate()`; the sharpness probe's rows carry it) */
  invalidations = 0;
  /** PLAN-J2 J2-4, step A: the same by cause (`scene` — the frame's scene changed: the camera, a setting, `__bh.touch()` —, `tiles`,
   *  `tilesResize`, `moon`, `moonSwitch`, `surface`, `surfaceContent`, `scenery`, `sceneryContent`, `imagery`; `other` every other
   *  caller) */
  invalidationsBy: Record<string, number> = {};
  invalidate(cause = "other") {
    this.invalidations++;
    // (?? {}: a renderer made without its fields' initialisers — a test's Object.create — counts too)
    const by = (this.invalidationsBy ??= {});
    by[cause] = (by[cause] ?? 0) + 1;
    this.frameTimes.length = 0;
    this.validFrom = this.frameStamp + 1;
    this.epoch = this.frameStamp + 1;
    this.sampleIndex = 0;
    this.bandY = 0;
  }

  // ------------------------------------------------------------------------------------ targets
  private createTarget(width: number, height: number, polarization = true, live = false): Target {
    const d = this.device;
    const px = width * height;
    const polAcc = d.createBuffer({ size: polarization ? px * 8 : 16, usage: GPUBufferUsage.STORAGE });
    const polGrid = d.createBuffer({
      size: Math.max(16, Math.ceil(width / 6) * Math.ceil(height / 6) * 16),
      usage: GPUBufferUsage.STORAGE,
    });
    const polGridBuf = d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const accum = d.createBuffer({ size: px * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    // (copied from by rasterColumn — a diagnostic)
    const moments = d.createBuffer({ size: px * 8, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }); // Σ l², depth
    // the occlusion depth (COPY_SRC: the overlay's labels' few texels read back — labelProbeFor)
    const sceneDepth = d.createBuffer({ size: px * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    // (words past the image: the sky's discs' rectangles — trace.wgsl main's layers z ≥ 1, renderer discRects —, then the frame
    // the raster's open sea was last seen — the last word but one — and its sea drawn — its last word: trace.wgsl shadeWater, renderer
    // seaProbe)
    // (… and before those last four words, the list of the screen's 8 × 8 tiles holding water — trace.wgsl screenTileBase, renderer
    // encodeWaterTiles —, the ground's by kernel before it; two words before the list for its counts, the water's in the second:
    // system/lite-tiles.ts, system/screen-tiles.ts)
    const tiles = Math.ceil(width / 8) * Math.ceil(height / 8);
    const stamps = d.createBuffer({
      size: (px + 4 * SKY_DISCS_MAX + 12 + 2 + tiles + 4) * 4,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
    });
    // realtime reconstruction of stale pixels (live view only): horizontal pass of the gather
    const gather = d.createBuffer({ size: live ? px * 16 : 16, usage: GPUBufferUsage.STORAGE });
    const stars = d.createBuffer({
      size: live ? px * 12 : 16,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    });
    const bloomLevels = Math.max(2, Math.min(8, Math.floor(Math.log2(Math.min(width, height))) - 3));
    const usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC;
    // (render attachment: the spaceship is composited over mip 0)
    const hdr = d.createTexture({
      size: [width, height],
      format: "rgba16float",
      mipLevelCount: bloomLevels,
      usage: usage | GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_DST,
    });
    const bloomTex = d.createTexture({
      size: [Math.max(1, width >> 1), Math.max(1, height >> 1)],
      format: "rgba16float",
      mipLevelCount: bloomLevels - 1,
      usage,
    });
    const resolveBuf = d.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const shipRect = d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const ao = this.gtaoBound
      ? d.createTexture({
          label: "ground occlusion",
          size: [Math.max(1, Math.ceil(width / 2)), Math.max(1, Math.ceil(height / 2))],
          format: "r32float",
          usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING,
        })
      : null;
    const t: Target = {
      ao,
      width,
      height,
      accum,
      moments,
      sceneDepth,
      sceneDepthBind: null,
      stamps,
      gather,
      stars,
      hdr,
      bloomTex,
      bloomLevels,
      resolveBuf,
      shipRect,
      dof: null,
      flare: {
        u: d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
        out: d.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE }),
        bind: null,
      },
      polAcc,
      polGrid,
      polGridBuf,
      polGridPass: null as unknown as GPUBindGroup,
      beam: null,
      denoise: null,
      temporal: null,
      blur: null,
      taau: null,
      lut: live ? this.makeLut(width, height) : null,
      traceBind: null as unknown as GPUBindGroup,
      probeBind: null as unknown as GPUBindGroup,
      postPasses: [],
      displayBinds: new Map(),
    };
    this.bindTarget(t);
    return t;
  }

  private destroyTarget(t: Target | null) {
    if (!t) return;
    for (const b of [
      t.accum,
      t.moments,
      t.sceneDepth,
      t.stamps,
      t.gather,
      t.stars,
      t.resolveBuf,
      t.shipRect,
      t.polAcc,
      t.polGrid,
      t.polGridBuf,
    ])
      b.destroy();
    this.ship.forget(t.hdr);
    t.dof?.tex.destroy();
    t.flare.u.destroy();
    t.flare.out.destroy();
    t.dof?.buf.destroy();
    t.hdr.destroy();
    t.bloomTex.destroy();
    t.beam?.tex.destroy();
    t.beam?.buf.destroy();
    t.denoise?.tex.destroy();
    t.denoise?.bufs.forEach((b) => b.destroy());
    t.temporal?.hist.forEach((h) => h.destroy());
    t.temporal?.alb.forEach((h) => h.destroy());
    t.blur?.tex.destroy();
    this.dropTaau(t);
    this.dropClouds(t);
    t.lut?.tex.forEach((x) => x.destroy());
    t.temporal?.buf.destroy();
    t.liteOut?.destroy();
    for (const m of t.liteMat ?? []) m.destroy();
    t.waterTiles?.out.destroy();
    t.waterTiles?.u.destroy();
    LiteTiles.destroy(t.liteTiles);
  }

  /** the tiles the tracer reads (binding 28): the Moon's while they are drawn, else the Earth's */
  private get tilesTexture() {
    return this.moonTiles.active ? this.moonTiles.texture : this.earthTiles.texture;
  }

  /** The trace kernels' bind group entries for a target; `binding14` is the buffer of the probe or of the light probe. */
  private traceEntries(t: Target, binding14: GPUBuffer, raster?: GPUTexture, clouds = true, csm = true): GPUBindGroupEntry[] {
    return [
      { binding: 0, resource: { buffer: this.paramBuf } },
      { binding: 1, resource: { buffer: t.accum } },
      { binding: 3, resource: this.bgTexture.createView() },
      { binding: 4, resource: this.sampler },
      { binding: 5, resource: { buffer: t.moments } },
      { binding: 6, resource: { buffer: t.stamps } },
      { binding: 7, resource: { buffer: t.stars } },
      { binding: 8, resource: this.mwTexture.createView() },
      { binding: 9, resource: this.starLodTexture.createView() },
      { binding: 10, resource: { buffer: this.catalogue } },
      { binding: 11, resource: { buffer: t.polAcc } },
      { binding: 14, resource: { buffer: binding14 } },
      { binding: 15, resource: { buffer: this.bodyBuf } },
      { binding: 16, resource: srgbView(this.planetMaps.hi, "2d-array") },
      { binding: 17, resource: this.planetMaps.rings.createView({ dimension: "2d", format: SRGB }) },
      { binding: 18, resource: srgbView(this.planetMaps.lo, "2d-array") },
      { binding: 19, resource: srgbView(this.earthMaps.cube, "cube") },
      { binding: 20, resource: this.earthMaps.night.createView({ dimension: "cube" }) },
      { binding: 21, resource: this.earthMaps.elev.createView() },
      { binding: 22, resource: this.hdMap.color.createView({ format: hdColorFormat(this.hdMap.color) }) },
      { binding: 23, resource: this.hdMap.relief.createView() },
      { binding: 24, resource: this.noise3d.createView({ dimension: "3d" }) },
      { binding: 25, resource: this.noiseSampler },
      { binding: 26, resource: this.ship.shadowView },
      { binding: 28, resource: this.tilesTexture.createView({ dimension: "2d-array" }) },
      ...(this.earthScenery.supported ? [{ binding: 32, resource: { buffer: this.earthScenery.buffer } }] : []),
      ...(this.seaFft
        ? [
            { binding: 33, resource: this.seaFft.texture.createView({ dimension: "2d-array" }) },
            { binding: 34, resource: this.seaSampler },
          ]
        : []),
      ...(this.earthSurface.supported
        ? [
            { binding: 29, resource: this.earthSurface.colorView() },
            { binding: 30, resource: this.earthSurface.cover.createView({ dimension: "2d-array" }) },
            { binding: 31, resource: this.surfaceSampler },
          ]
        : []),
      ...(this.rasterHint ? [{ binding: RASTER_HINT_BINDING, resource: (raster ?? this.rasterDummy!).createView() }] : []),
      // (the relief's shadow map: the raster's own, with its distances; a stand-in elsewhere)
      ...(this.sunShadow
        ? [{ binding: SUN_SHADOW_BINDING, resource: ((raster && this.terrainRaster?.sunDepth) || this.sunDummy!).createView() }]
        : []),
      // (the cloud pass's buffers: read by the kernels; stand-ins where the pass writes them, and before they exist)
      ...(this.cloudPass
        ? CLOUD_PASS_BINDINGS.map((binding, i) => ({
            binding,
            resource: ((clouds && (i === 0 ? t.cloudA : t.cloudB)) || this.cloudDummies[i]!).createView(),
          }))
        : []),
      // (the clouds' shadow map: the stand-in for its own kernel, which writes it)
      ...(this.cloudShadow ? [{ binding: CLOUD_SHADOW_BINDING, resource: ((csm && this.csmTex) || this.csmDummy!).createView() }] : []),
      ...(this.treeShadow ? [{ binding: TREE_SHADOW_BINDING, resource: this.tsmTex!.createView({ dimension: "2d-array" }) }] : []),
      ...(this.gtaoBound ? [{ binding: GTAO_BINDING, resource: (t.ao ?? this.gtaoDummy!).createView() }] : []),
      ...(this.detailBound
        ? [
            { binding: DETAIL_BINDING, resource: this.detail!.texture.createView({ dimension: "2d-array" }) },
            { binding: DETAIL_SAMPLER_BINDING, resource: this.detailSampler },
          ]
        : []),
      ...(this.treeImpostors
        ? [{ binding: IMPOSTOR_BINDING, resource: this.treeImpostors.texture.createView({ dimension: "2d-array" }) }]
        : []),
      ...(this.orthoRead
        ? [
            {
              binding: ORTHO_BINDINGS[0],
              resource: this.earthTiles.orthoTexture.createView({ dimension: "2d-array", format: "rgba8unorm-srgb" }),
            },
            { binding: ORTHO_BINDINGS[1], resource: this.orthoSampler! },
            // (T9b: the fine levels' 2048² windows' imagery — a stand-in at the normal reach)
            {
              binding: ORTHO_BINDINGS[2],
              resource: this.earthTiles.imagery2k.createView({ dimension: "2d-array", format: "rgba8unorm-srgb" }),
            },
          ]
        : []),
      ...(this.horizonRead
        ? HORIZON_BINDINGS.map((binding, i) => ({
            binding,
            resource: ((i === 0 ? this.horizonMaps.map : this.horizonMaps.pole) ?? this.horizonDummy!).createView({
              dimension: "2d-array",
            }),
          }))
        : []),
    ];
  }

  /** A target's cloud-pass textures released (destroyTarget, or before they are made at a new size). */
  private dropClouds(t: Target) {
    for (const x of [t.cloudA, t.cloudB, t.cloudCurA, t.cloudCurB, t.cloudHistA, t.cloudHistB]) x?.destroy();
    t.cloudA = t.cloudB = t.cloudCurA = t.cloudCurB = t.cloudHistA = t.cloudHistB = undefined;
    t.cloudWrite = undefined;
    t.cloudTemporalBind = undefined;
    t.cloudHistValid = false;
  }

  private bindTarget(t: Target) {
    this.eventFrames = 3; // (new resources: the next frames' times are not the scene's)
    const d = this.device;
    this.imageryBound = this.earthTiles?.imagery2k ?? null;
    t.hintBind = undefined;
    t.cloudBind = undefined;
    this.csmBind0 = undefined;
    this.clvBind0 = undefined;
    // (the cloud pass's textures: the live view's only — the pass runs there alone —, made again when its size changes —
    // not at every rebinding, an asset streamed in: their history kept)
    const cw = Math.ceil(t.width / 2);
    const ch = Math.ceil(t.height / 2);
    const cloudsLive = t.gather.size > 16;
    if (this.cloudPass && this.cloudWriteLayout && cloudsLive && (t.cloudA?.width !== cw || t.cloudA?.height !== ch)) {
      this.dropClouds(t);
      const size = [cw, ch];
      const U = GPUTextureUsage;
      const mk = (label: string, usage: number) => d.createTexture({ label, size, format: "rgba32float", usage });
      // (this frame's march, the history's result the kernels read, the history kept for the next frame)
      t.cloudCurA = mk("cloud pass: light, cover", U.STORAGE_BINDING | U.TEXTURE_BINDING | U.COPY_SRC);
      t.cloudCurB = mk("cloud pass: distance, bound, depth", U.STORAGE_BINDING | U.TEXTURE_BINDING | U.COPY_SRC);
      t.cloudA = mk("clouds: light, cover", U.STORAGE_BINDING | U.TEXTURE_BINDING | U.COPY_SRC | U.COPY_DST);
      t.cloudB = mk("clouds: distance, bound, depth", U.STORAGE_BINDING | U.TEXTURE_BINDING | U.COPY_SRC | U.COPY_DST);
      t.cloudHistA = mk("clouds' history", U.TEXTURE_BINDING | U.COPY_DST);
      t.cloudHistB = mk("clouds' history: distances", U.TEXTURE_BINDING | U.COPY_DST);
      t.cloudHistValid = false;
      t.cloudTemporalBind = undefined;
      t.cloudWrite = d.createBindGroup({
        layout: this.cloudWriteLayout,
        entries: [
          { binding: 11, resource: t.cloudCurA.createView() },
          { binding: 12, resource: t.cloudCurB.createView() },
        ],
      });
    }
    t.traceBind = d.createBindGroup({ layout: this.traceLayout, entries: this.traceEntries(t, this.ship.envBuf) });
    t.probeBind = d.createBindGroup({ layout: this.traceLayout, entries: this.traceEntries(t, this.probeBuf) });
    t.polGridPass = d.createBindGroup({
      layout: this.postPolGrid.getBindGroupLayout(0),
      entries: [
        { binding: 4, resource: { buffer: t.accum } },
        { binding: 7, resource: { buffer: t.polAcc } },
        { binding: 8, resource: { buffer: t.polGrid } },
        { binding: 9, resource: { buffer: t.polGridBuf } },
      ],
    });
    this.bindDisplay(t);

    // resolve → downsample hdr[0] → … → hdr[n-1] → upsample into bloom[k-1] = hdr[k] + tent(bloom[k])
    this.bindPost(t);
  }

  private bindDisplay(t: Target) {
    const d = this.device;
    t.displayBinds.clear();
    t.taau?.displayBinds.clear();
    for (const p of [this.displayPipeline, this.export8Pipeline, this.export16Pipeline]) {
      if (!p) continue;
      t.displayBinds.set(
        p,
        d.createBindGroup({
          layout: p.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: t.hdr.createView() },
            { binding: 1, resource: { buffer: this.displayBuf } },
            { binding: 2, resource: t.bloomTex.createView({ baseMipLevel: 0, mipLevelCount: 1 }) },
            { binding: 3, resource: this.clampSampler },
            { binding: 4, resource: { buffer: t.polGrid } },
            // (the Ranger, composited here over the traced image: shipOn in the display's params)
            { binding: 5, resource: this.ship.target(t.hdr).resolved.createView() },
            { binding: 6, resource: this.ship.target(t.hdr).plume.createView() },
            { binding: 7, resource: (t.dof?.tex ?? this.dofDummy).createView() },
            { binding: 8, resource: t.bloomTex.createView() },
            { binding: 9, resource: { buffer: t.flare.out } },
            { binding: 10, resource: this.lensDirt.createView() },
            // (PLAN-J1 J1-5: where the craft is in the scene already — its image's rest composited here)
            { binding: 11, resource: this.ship.target(t.hdr).scene.createView() },
            { binding: 12, resource: this.ship.target(t.hdr).hullDist.createView() },
          ],
        }),
      );
    }
  }

  /** The depth of field's image and pass for a target (on first use), the display rebound to it. */
  private ensureDof(t: Target) {
    if (t.dof) return t.dof;
    const d = this.device;
    // (half resolution: the blur has no fine detail; the display mixes it over the sharp image)
    const tex = d.createTexture({
      size: [Math.ceil(t.width / 2), Math.ceil(t.height / 2)],
      format: "rgba16float",
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
    });
    const buf = d.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const bind = d.createBindGroup({
      layout: this.postDof.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: t.hdr.createView() },
        { binding: 1, resource: this.clampSampler },
        { binding: 2, resource: tex.createView() },
        { binding: 11, resource: { buffer: t.moments } },
        { binding: 17, resource: { buffer: buf } },
        { binding: 20, resource: this.endurance.depthTexture().createView() },
      ],
    });
    t.dof = { tex, buf, bind, endTex: this.endurance.depthTexture() };
    this.bindDisplay(t);
    return t.dof;
  }

  private bindPost(t: Target) {
    const d = this.device;
    t.flare.bind = d.createBindGroup({
      layout: this.postFlare.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: t.hdr.createView() },
        { binding: 18, resource: { buffer: t.flare.u } },
        { binding: 19, resource: { buffer: t.flare.out } },
      ],
    });
    const hdrMip = (l: number) => t.hdr.createView({ baseMipLevel: l, mipLevelCount: 1 });
    const bloomMip = (l: number) => t.bloomTex.createView({ baseMipLevel: l - 1, mipLevelCount: 1 });
    const mipSize = (l: number) => [Math.max(1, t.width >> l), Math.max(1, t.height >> l)] as const;
    const n = t.bloomLevels;
    const live = t.gather.size > 16;
    t.postPasses = [];
    if (live) {
      t.postPasses.push({
        label: "gather",
        pipeline: this.postGatherH,
        w: t.width,
        h: t.height,
        bind: d.createBindGroup({
          layout: this.postGatherH.getBindGroupLayout(0),
          entries: [
            { binding: 4, resource: { buffer: t.accum } },
            { binding: 5, resource: { buffer: t.resolveBuf } },
            { binding: 6, resource: { buffer: t.stamps } },
            { binding: 11, resource: { buffer: t.moments } },
            { binding: 13, resource: { buffer: t.gather } },
          ],
        }),
      });
    }
    t.postPasses.push({
      label: "resolve",
      pipeline: this.postResolve,
      w: t.width,
      h: t.height,
      bind: d.createBindGroup({
        layout: this.postResolve.getBindGroupLayout(0),
        entries: [
          { binding: 2, resource: hdrMip(0) },
          { binding: 4, resource: { buffer: t.accum } },
          { binding: 5, resource: { buffer: t.resolveBuf } },
          { binding: 6, resource: { buffer: t.stamps } },
          { binding: 7, resource: { buffer: t.polAcc } },
          { binding: 11, resource: { buffer: t.moments } },
          { binding: 13, resource: { buffer: t.gather } },
        ],
      }),
    });
    for (let l = 1; l < n; l++) {
      const [w, h] = mipSize(l);
      // (the first level takes the Ranger and its jets over the traced image: the glare is the whole
      // picture's — without them, the blurred scene behind would show through the hull)
      const pipeline = l === 1 ? this.postDownShip : this.postDown;
      t.postPasses.push({
        label: `bloom down ${l}`,
        pipeline,
        w,
        h,
        bind: d.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: hdrMip(l - 1) },
            { binding: 1, resource: this.clampSampler },
            { binding: 2, resource: hdrMip(l) },
            ...(l === 1
              ? [
                  { binding: 14, resource: this.ship.target(t.hdr).resolved.createView() },
                  { binding: 15, resource: this.ship.target(t.hdr).plume.createView() },
                  { binding: 16, resource: { buffer: t.shipRect } },
                ]
              : []),
          ],
        }),
      });
    }
    for (let l = n - 2; l >= 1; l--) {
      const [w, h] = mipSize(l);
      t.postPasses.push({
        label: `bloom up ${l}`,
        pipeline: this.postUp,
        w,
        h,
        bind: d.createBindGroup({
          layout: this.postUp.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: l === n - 2 ? hdrMip(n - 1) : bloomMip(l + 1) },
            { binding: 1, resource: this.clampSampler },
            { binding: 2, resource: bloomMip(l) },
            { binding: 3, resource: hdrMip(l) },
          ],
        }),
      });
    }
  }

  resize(width: number, height: number) {
    if (width < 1 || height < 1) return;
    width = Math.max(8, Math.floor(width));
    height = Math.max(8, Math.floor(height));
    if (this.live && width === this.live.width && height === this.live.height && this.livePol === this.wantPol) return;
    const old = this.live;
    // (its last image kept for the new target's history — encodeTemporal)
    if (old?.temporal?.valid) this.keepHistory(old);
    // (its polarization buffer — 8 bytes a pixel — only while polarization is drawn)
    this.livePol = this.wantPol;
    this.live = this.createTarget(width, height, this.livePol, true);
    if (old) this.device.queue.onSubmittedWorkDone().then(() => this.destroyTarget(old));
    this.blockMs.clear(); // (their times were measured at the old size)
    this.bandRowMs = 0;
    this.invalidate();
  }

  async setBackgroundImage(file: Blob) {
    const bmp = await createImageBitmap(file, { colorSpaceConversion: "none" });
    // linear half floats + mips (footprint-filtered lookups)
    const tex = this.skyBuilder.build(bmp, "srgb", this.device.limits.maxTextureDimension2D);
    const old = this.bgTexture;
    this.bgTexture = tex;
    if (this.live) this.bindTarget(this.live);
    if (this.offline) this.bindTarget(this.offline.target);
    this.device.queue.onSubmittedWorkDone().then(() => old.destroy());
    this.invalidate();
  }

  // ------------------------------------------------------------------------------------ uniforms
  private logYs = new Map<number, number>();
  /** log10 Y of a blackbody at T (cached: it integrates the spectrum) */
  private logYOf(T: number) {
    let v = this.logYs.get(T);
    if (v === undefined) this.logYs.set(T, (v = blackbodyLogY(T)));
    return v;
  }

  private diskConstants(s: Settings) {
    const c = this.cache;
    if (c.spin !== s.spin) {
      c.spin = s.spin;
      c.rIn = isco(s.spin);
      c.fmax = ntFluxMax(s.spin, c.rIn).fmax;
    }
    if (c.temp !== s.diskTemp) {
      c.temp = s.diskTemp;
      c.logY = blackbodyLogY(s.diskTemp);
    }
    if (c.alpha !== s.hotFlowAlpha) {
      c.alpha = s.hotFlowAlpha;
      c.volColor = powerLawRGB(s.hotFlowAlpha);
    }
    return c;
  }

  private writeParams(
    t: Target,
    s: Settings,
    time: number,
    o: {
      block: number;
      eps: number;
      steps: number;
      y0: number;
      y1: number;
      accumulate: boolean;
      sampleIndex: number;
      flags: number;
      offset?: [number, number];
      tol?: number;
      noise?: number;
      minSpp?: number;
      shutter?: number;
      /** the catalogue stars splatted (R8): radiance → fixed point (0: drawn by the rays) */
      stars?: number;
      /** a planet's light probe: a camera at its centre, the planet itself left out */
      probe?: { cam: CameraFrame; hide: string; slice?: number };
    },
  ) {
    const f = this.paramsF;
    const u = this.paramsU;
    // (debugFeatureBits: B5's measure — the hole's features' code in the kernel, their settings off —, 0 in play)
    const feats = this.featuresOf(s) | (this.debugFeatureBits & 31);
    this.featureKey = feats | ((this.costViewMode & 15) << 16) | (this.tuneKey << TUNE_SHIFT);
    // (B1: the key's inputs, named, beside its bits — system/kernel-key.ts composes the same key from them, checked below)
    const ki = Object.assign(this.keyInputs, NO_KEY_INPUTS);
    ki.features = feats;
    ki.costView = this.costViewMode & 15;
    ki.tune = this.tuneKey;
    // (the live frame's camera: the frame's description's — computed once at frame()'s start, PLAN-J1 J1-1 —; an offline job's,
    // another instant's, its own)
    const fd = this.frameDesc;
    const cam = o.probe?.cam ?? (t === this.live && fd?.view && fd.simTime === time ? fd.view : cameraFrame(s));
    if (!o.probe) (this.lastCam = cam), (this.lastTime = time);
    // (none flown: a craft of the fleet near the camera brings the craft's pass and its light probe)
    if (!o.probe) this.craftsShown = !s.ship && (this.shipInView || this.shipOthers(s).some((q) => Math.hypot(...q.t) < 2e4));
    const dc = this.diskConstants(s);
    const a = s.spin;
    const tanH = Math.tan((s.fov * Math.PI) / 360);
    const pixelAngle = (2 * tanH) / t.height;
    if (!o.probe && t === this.live) this.livePixelAngle = pixelAngle;
    const set = (i: number, x: number, y: number, z: number, w: number) => f.set([x, y, z, w], i * 4);

    set(PARAMS_V4.res, t.width, t.height, o.block, o.sampleIndex);
    set(PARAMS_V4.cam, cam.r, gpuTheta(cam.theta), cam.phi, tanH);
    set(PARAMS_V4.camRight, ...cam.right, t.width / t.height);
    set(PARAMS_V4.camUp, ...cam.up, pixelAngle);
    set(PARAMS_V4.camFwd, ...cam.fwd, o.stars ?? 0);
    set(PARAMS_V4.zamo, cam.zamo.alpha, cam.zamo.omega, cam.zamo.varpi, cam.zamo.sqrtSig);
    // (y: the aerial table's scale — trace.wgsl apScale)
    // (z: the scene's clock in seconds, modulo 4 096 s, from the float64 time — the giants' lightning, P11 D4: a flash's
    // milliseconds, the M's float32 too coarse — ~30 s — after decades of the game)
    set(
      PARAMS_V4.zamo2,
      cam.zamo.sqrtSigOverDel,
      this.aerialPreExposed ? preExposure(this.ev(s)) : 0,
      (time * 4.925490947e-6 * s.massSolar) % 4096,
      0,
    );
    set(PARAMS_V4.boost, ...cam.beta, cam.gamma);
    set(PARAMS_V4.bh, a, horizon(a), dc.rIn, Math.max(s.diskOuter, dc.rIn + 0.5));
    set(PARAMS_V4.disk, s.diskTemp, dc.fmax, s.turbulence, dc.logY);
    if (!o.probe) this.lastLogY = dc.logY;
    set(PARAMS_V4.integ, o.eps, o.steps, this.escapeRadius(s), captureTolerance(a));
    // The GPU's "now" in float32: the absolute time only drives the disk's flow, the hot spot and the
    // jet (periodic patterns); bodies and the mouth get their places at `time` from the CPU (float64)
    // and are turned by Ω·Δt along the rays. After many flow periods it wraps (a rare jump of the
    // disk's pattern), so that it keeps its precision over years of simulated time.
    const wrap = Math.max(s.flowPeriod, 1) * 1024;
    const tGpu = time > wrap ? time % wrap : time;
    // (auto exposure, Gargantua's universe: the sky — an artistic backdrop — keeps its brightness on screen; ours — 15 Dec 2026,
    // sky-photometry.ts —: one absolute scale, the stars as the eye adapted to a dark night sees them, under any exposure)
    const skyPhysical = !this.skyPhotometryOff && s.wormhole && cam.region === "throat" && cam.ell < 0;
    if (!o.probe) this.skyPhysicalNow = skyPhysical;
    const lumSun0 = 10 ** (blackbodyLogY(5772) - dc.logY);
    if (!o.probe) this.skyAnchorEV = skyAnchorEV(lumSun0, (6.957e8 / AU_M) ** 2);
    // (PLAN-PHARES-AAA PH3: a lux in the scene's irradiance — the full sunlight's 100 000 lux the Sun's π L☉ (R☉/AU)²)
    if (!o.probe) this.luxUnit = (Math.PI * lumSun0 * (6.957e8 / AU_M) ** 2) / 1e5;
    const bg = s.bgIntensity * (skyPhysical ? skyAnchorScale(lumSun0, (6.957e8 / AU_M) ** 2) : this.skyScale(s));
    set(PARAMS_V4.time, tGpu, s.flowPeriod, bg, pixelAngle * 0.35 * s.starSize);
    set(PARAMS_V4.vol, s.hotFlow ? 1 : 0, s.hotFlowHR, s.hotFlowAlpha, s.hotFlowIntensity);
    set(PARAMS_V4.region, o.y0, o.y1, o.accumulate ? 1 : 0, Math.random());
    set(PARAMS_V4.misc, s.limbDarkening ? 1 : 0, s.diskEmission === "bolometric" ? 1 : 0, s.diskBrightness, s.diskTau);
    set(PARAMS_V4.jet, s.jet ? 1 : 0, Math.sqrt(1 - 1 / (s.jetLorentz * s.jetLorentz)), s.jetWidth, s.jetIntensity);
    set(16, s.jetLength, s.jetCutoff, s.jetKnots, 0);
    // (the raster material's cut parts — trace.wgsl liteSkip —: the word's bits as they are in the float, read by bitcast — as a
    // float's value, over 2²⁴ its low bits were lost: « liteSkip 1 », J0's ablation of the water, cut nothing since the bits above
    // 2²⁶ were set by default — PLAN-J2, J0-CONTRAT, 13 Nov 2026)
    new Uint32Array(f.buffer, f.byteOffset, f.length)[16 * 4 + 3] =
      (this.liteSkip | (this.skyOpen ? 0 : 4194304) | (this.groundSpecular ? 0 : 67108864) | (this.shoreWash ? 0 : 536870912)) >>> 0;
    // (Q5 VIPER C2: the clouds' march amortised — a texel in four a frame — while their history holds: a frame flag, not a
    // liteSkip bit — that word reaches the kernel through a float, its low bits lost under a bit 30)
    let weatherCut = false;
    if (!o.probe) {
      weatherCut = this.lastWeather !== s.weather;
      this.lastWeather = s.weather;
      if (s.weather === "custom") {
        for (let i = 0; i < WEATHER_DIAL_KEYS.length; i++) {
          const value = s[WEATHER_DIAL_KEYS[i]!];
          if (value !== this.manualClouds[i]) weatherCut = true;
          this.manualClouds[i] = value;
        }
      }
    }
    if (!o.probe && (weatherCut || s.cloudForm !== this.lastCloudForm || s.cloudDetail !== this.lastCloudDetail)) {
      this.lastCloudForm = s.cloudForm;
      this.lastCloudDetail = s.cloudDetail;
      this.cloudHistOk = false;
      if (this.live) this.live.cloudHistValid = false;
    }
    set(PARAMS_V4.ext, o.tol ?? 1e-5, o.noise ?? 0, o.shutter ?? 0, s.temporalBlend);
    set(PARAMS_V4.ext2, o.offset?.[0] ?? 0, o.offset?.[1] ?? 0, s.diskThickness, 1); // w: opaque 1.0 (compensated sums)
    set(PARAMS_V4.volColor, dc.volColor[0]!, dc.volColor[1]!, dc.volColor[2]!, 0);
    u.set([RENDER_MODES[s.renderMode], SHIFT_MODES[s.shiftMode], BG_MODES[s.background], s.disk ? 1 : 0], 21 * 4);
    const sky = skyMatrix(s);
    set(PARAMS_V4.skyX, ...sky[0], s.starBrightness * STAR_FLUX_SCALE);
    set(PARAMS_V4.skyY, ...sky[1], this.skyReady ? 1 : 0);
    // (w: the sky's absolute scale — trace.wgsl skyPhysical: the stars' veil off, the planets' points at the stars' gain, the
    // regolith's measured phase curve, the earthshine)
    set(PARAMS_V4.skyZ, ...sky[2], skyPhysical ? 1 : 0);
    // (polarization is not carried through the wormhole's gluing)
    set(PARAMS_V4.pol, s.polarization && !s.wormhole ? 1 : 0, s.polFraction, POL_FIELDS[s.polField], (s.polJetPitch * Math.PI) / 180);
    // returning radiation: offline renders only by default (≈ 6× the cost of the converged view)
    const ret = s.returningRadiation === "always" || (s.returningRadiation === "offline" && t !== this.live);
    set(PARAMS_V4.ret, ret ? 1 : 0, s.diskAlbedo, 3000, s.diskThickness > 0 ? s.diskHaze : 0);
    set(PARAMS_V4.radio, BANDS[s.band], s.radioTau, s.radioNuS, s.radioTe / 0.593);
    set(PARAMS_V4.radio2, s.radioJet, s.hotFlowHR, s.diskThickness > 0 ? s.diskSmoke : 0, 0);
    set(PARAMS_V4.spot, s.hotSpot ? 1 : 0, Math.max(s.spotRadius, horizon(a) + 1.5 * s.spotSize), s.spotSize, s.spotTau);
    set(PARAMS_V4.spot2, s.spotTemp, s.spotBrightness, (s.spotPhase * Math.PI) / 180, s.spotHeight);
    setSceneTime(time);
    const m = mouth(s, time);
    set(PARAMS_V4.wh, s.wormhole ? 1 : 0, m.w.rho, m.w.a, m.w.M);
    set(PARAMS_V4.wh2, s.wormhole && cam.region === "throat" ? 1 : 0, cam.ell, m.rGlue, m.lGlue);
    set(PARAMS_V4.whN, ...cam.n, m.lFar);
    set(PARAMS_V4.whC, ...m.C, m.omega);
    set(PARAMS_V4.whX, ...m.ex, 0);
    set(PARAMS_V4.whY, ...m.ey, 0);
    set(PARAMS_V4.whZ, ...m.ez, 0);
    // bodies (the companion star, a system's planets): places now, in float64 on the CPU — ours where
    // the light shows them from the camera (our mouth, seen from Gargantua's side)
    const bodies = sceneBodies(s, time, s.wormhole ? (homePosition(s) ?? [0, 0, 0]) : null);
    if (o.probe) {
      const k = bodies.findIndex((b) => b.id === o.probe!.hide);
      if (k >= 0) bodies[k]!.where = 3;
    }
    // planets lit as their light probes measured (the light they receive, in the far view's terms:
    // E/(π B) of the disk's reference radiance)
    for (const b of bodies) {
      const p = this.planetProbes.get(b.id);
      if (!p || b.kind !== BODY_PLANET || b.light >= 0 || !(p.tColour > 0)) continue;
      // (the light's colour temperature, rounded: log Y integrates a spectrum — cached per value)
      const T = Math.round(p.tColour / 50) * 50;
      const yRef = 10 ** (this.logYOf(T) - dc.logY) * s.diskBrightness;
      if (yRef > 0) {
        b.illum = p.eMax / (Math.PI * yRef);
        b.lightDir = p.worldDir;
        b.lightT = T;
      }
    }
    // a body near the camera: the local patch (floating origin), not a traced sphere
    const dRdL = s.wormhole && cam.region === "throat" ? radius(m.w, cam.ell)[1] : 1;
    const near =
      this.localPatchOn && !o.probe
        ? localPatch(
            cam,
            bodies.slice(0, MAX_BODIES),
            (k) =>
              bodies[k]!.where === 2 || bodies[k]!.where === 4
                ? solarState(bodies[k]!.id, time).vel
                : bodyVelocity(s, bodies[k]!.id as unknown as Body, time),
            dRdL,
            { time, spin: s.spin, massSolar: s.massSolar, camBody: this.camBody ?? this.character?.cameraBodyPos() ?? undefined },
          )
        : null;
    if (near) bodies[near.index]!.where = 3;
    if (near && s.ship && this.shipPose) {
      // (the body seen from the camera's eye, not the ship's centre: its attach point, the outside
      // views' metres to kilometres — the ground where it is under the ship)
      const t = shipToCamera(this.shipPose, s.shipLookYaw, s.shipLookPitch).t;
      const k = 1 / (near.radius * 1476.625 * s.massSolar);
      near.centre = [0, 1, 2].map((i) => near.centre[i]! + (t[0] * cam.right[i]! + t[1] * cam.up[i]! + t[2] * cam.fwd[i]!) * k) as Vec3;
    }
    const earthSurface = near && bodies[near.index]?.id === "earth" ? patchGeodetic(near, WGS84_F) : null;
    // (the relief's ceiling round the camera — relief-ceiling.ts: the shell the ground's marches work in, radio2.w [m]
    // over the ellipsoid; 9 600 m at most, as before; 0: that)
    f[PARAMS_V4.radio2 * 4 + 3] = 0;
    // (under 300 km: higher, the march hardly runs and the horizons take in half the globe — 9 600 m)
    if (earthSurface && this.mapCells && this.reliefCeiling && earthSurface.h * WGS84_A < 300_000) {
      const alt = earthSurface.h * WGS84_A;
      let top = Math.max(this.earthTiles.top(), 0);
      top = Math.max(top, this.mapCells.around(earthSurface.lat, earthSurface.lon, horizonsReach(alt, 9600)));
      // (both above the sea: the ground over the ellipsoid higher by the geoid — 86 m at most, anywhere)
      f[PARAMS_V4.radio2 * 4 + 3] = Math.min(9600, top + detailMargin(top) + GEOID_MAX);
    }
    if (!o.probe) this.lastNear = near;
    set(PARAMS_V4.near0, ...(near?.centre ?? [0, 0, 0]), near ? 1 : 0);
    set(PARAMS_V4.near1, ...(near?.axes[0] ?? [1, 0, 0]), near?.index ?? 0);
    set(PARAMS_V4.near2, ...(near?.axes[1] ?? [0, 1, 0]), near?.radius ?? 0);
    // lit by the Ranger's probe when it runs (piloting: 1), else by the planet's own (2), else by its
    // source alone (0)
    const ownProbe = near ? this.planetProbes.get(bodies[near.index]!.id) : undefined;
    // (a star's planet: by its star alone — the Ranger's probe would bring the far scene's scale)
    const starLit = near ? bodies[near.index]!.light >= 0 : false;
    const lit = !near || starLit ? 0 : s.ship && this.ship.ready ? 1 : ownProbe ? 2 : 0;
    if (lit === 2) {
      const sh = new Float32Array(SH_BYTES / 4);
      ownProbe!.sh.forEach((c, k) => sh.set([...c, 0], 4 * k));
      // (then its dominant light, along the ZAMO axes like the harmonics)
      sh.set([...ownProbe!.dir, 1], 36);
      this.device.queue.writeBuffer(this.bodyBuf, this.bodyData.byteLength, sh);
    }
    set(PARAMS_V4.near3, ...(near?.axes[2] ?? [0, 0, 1]), lit);
    // metres per radius; the air (scale height, density, top), the clock of Miller's waves
    const nb = near ? GARGANTUA_SYSTEM.bodies.find((q) => q.id === bodies[near.index]!.id) : undefined;
    const mR = near ? near.radius * 1476.625 * s.massSolar : 1;
    set(PARAMS_V4.near4, ...(near?.light ?? [0, 0, 1]), mR);
    // (the giants' air the tracer's own — trace.wgsl setAir —: their near5 as before, none)
    const atm = nb?.surface?.kind === "gas" ? undefined : nb?.surface?.atmosphere;
    set(PARAMS_V4.near5, atm?.H ?? 8000, atm ? atm.rho0 / 1.225 : 0, atm ? 1 + (12 * atm.H) / mR : 1, 4.925490947e-6 * s.massSolar);
    // our universe: places relative to the camera there (else to the mouth); mapped bodies' albedo
    // over their map's mean
    const origin = s.wormhole && cam.region === "throat" && cam.ell < 0 ? homeOf(m.w, cam.ell, cam.n) : ([0, 0, 0] as Vec3);
    set(PARAMS_V4.ourCam, ...origin, 100 * m.w.rho);
    // (the hole's and the mouth's metrics in the kernel — O13 —, unless the camera is in our universe
    // beyond the mouth's Dneg region and the region is under a pixel: the Earth-only tracer)
    const dMouth = Math.hypot(...origin);
    const earthOnly = !o.probe && dMouth > 100 * m.w.rho && (100 * m.w.rho) / dMouth < pixelAngle;
    if (!earthOnly) (this.featureKey |= 512), (ki.holeMetrics = true);
    for (const b of bodies) {
      const map = b.surface >= SURFACE_MAPPED ? GARGANTUA_SYSTEM.bodies.find((q) => q.id === b.id)?.map : undefined;
      if (map) {
        if (!this.mapsRequested) this.requestPlanetMaps();
        b.brightness /= this.planetMaps.mean.get(map) ?? 0.25;
      }
    }
    packBodies(bodies, this.bodyData, origin);
    // (the Sun's record, its illum's word — a planet's —: how much of its corona shows, by what hides its disk from here — trace.wgsl)
    const sunAt = bodies.findIndex((b) => b.id === "sun");
    if (sunAt >= 0 && sunAt < MAX_BODIES) {
      const from = (b: GpuBody) => ({ pos: b.pos.map((x, i) => x - origin[i]!) as Vec3, radius: b.radius });
      const { pos, radius } = from(bodies[sunAt]!);
      const worlds = bodies.filter((b, k) => k >= ourStart(bodies) && b.kind === BODY_PLANET).map(from);
      this.bodyData[(BODY_VEC4 * sunAt + 3) * 4 + 1] = coronaShown(starShare(pos, radius, worlds));
    }
    if (!o.probe) this.lastBodies = bodies;
    // encodeTemporal measures motion after dispatch. Gate the checkerboard
    // here, before uploading the frame flags, from the very same two poses.
    const prevCloud = this.taPrev;
    let cloudMotion = Number.POSITIVE_INFINITY;
    let cloudParallax = Number.POSITIVE_INFINITY;
    if (
      (s.cloudDetail === "performance" || s.cloudDetail === "balanced") &&
      !o.probe &&
      t === this.live &&
      near &&
      prevCloud?.at &&
      prevCloud.near?.index === near.index &&
      prevCloud.region === cam.region &&
      prevCloud.tanH === tanH &&
      prevCloud.asp === t.width / t.height
    ) {
      const metres = 1476.625 * (s.massSolar || 1);
      const at = placeOnBody(near, metres);
      const last = prevCloud.at;
      const shift = Math.hypot(at[0] - last[0], at[1] - last[1], at[2] - last[2]);
      cloudParallax = shift > 0 ? shift / this.nearestSurfaceM(near, metres) : 0;
      cloudMotion = cloudMotionPx(cam, prevCloud, pixelAngle, cloudParallax);
    }
    this.cloudAmortizedNow =
      (performanceCloudHistory(s.cloudDetail, cloudMotion, t.cloudHistValid === true, !!o.probe) ||
        this.cloudAmortize === true ||
        (this.cloudAmortize === "still" && this.frameMotionPx < 0.5) ||
        (this.cloudAmortize === "moving" && this.frameMotionPx >= 0.5)) &&
      this.cloudHistoryOn &&
      this.cloudHistOk;
    this.cloudDiagonalNow =
      !this.cloudAmortizedNow &&
      this.cloudHistoryOn &&
      this.cloudHistOk &&
      t.cloudHistValid === true &&
      !o.probe &&
      t === this.live &&
      cloudDiagonal(s.cloudDetail, cloudMotion, cloudParallax / pixelAngle, pixelAngle, t.height);
    u.set(
      [
        this.frameStamp,
        t === this.live ? this.validFrom : 0,
        // (and the clouds' samples a layer while amortised, the high half: trace.wgsl CLOUD_N)
        o.flags |
          (this.cloudAmortizedNow ? FLAG_CLOUD_AMORTISED | (this.cloudSamples << 16) : 0) |
          (this.cloudDiagonalNow ? FLAG_CLOUD_DIAGONAL : 0) |
          (this.cloudLightRuntimeOff ? FLAG_CLOUD_LIGHT_OFF : 0),
        o.minSpp ?? 0,
      ],
      17 * 4,
    );

    if (bodies.length) (this.featureKey |= 128), (ki.bodies = true);
    // (the body near the camera, for the camera's rays: the other near paths out of the kernel — P7; the probes' frames
    // keep "any")
    if (!o.probe && this.nearKinds) {
      const nb = near ? bodies[near.index] : undefined;
      ki.nearKind = nb ? nearKindOf(nb) : 4;
      this.featureKey |= ki.nearKind << NEAR_KIND_SHIFT;
    }
    // (the Ranger's shadow on the near ground: its bounding sphere in the camera's axes; 0: none)
    // (the ship seen from outside — a spectator, the astronaut on foot — casts its shadow too)
    const sb = !o.probe && (s.ship || this.shipInView) && this.ship.ready && near ? this.ship.shadowBound : null;
    set(PARAMS_V4.shipShadow, sb?.c[0] ?? 0, sb?.c[1] ?? 0, sb?.c[2] ?? 0, sb?.r ?? 0);
    // (the far field's LUT: the live view, a scene with nothing a ray between clean samples could meet —
    // and a block of 2 at most: coarser, the tracer's few rays cost less than the LUT's pass, audit O1)
    this.lutWanted = t === this.live && !o.probe && (this.featureKey & LUT_BLOCKERS) === 0 && s.farFieldLut && o.block <= 2;
    const lutReady = (o.flags & FLAG_ADAPTIVE_RK) !== 0 ? this.lutQPipeline !== null : this.lutPipeline !== null;
    this.lutOn = this.lutWanted && lutReady; // (its pass skipped while the background compile runs — no FLAG_LUT on a LUT never written)
    if (this.lutOn) u[17 * 4 + 2] = (u[17 * 4 + 2] ?? 0) | FLAG_LUT;
    this.device.queue.writeBuffer(this.bodyBuf, 0, this.bodyData);
    const massive = bodies.findIndex((b) => b.id === "star" && b.mass > 0);
    const tl = s.wormhole ? throatLight(s) : null;
    set(PARAMS_V4.bodyCfg, Math.min(bodies.length, MAX_BODIES), massive, tl?.factor ?? 0, tl?.temperature ?? 0);
    // point sources at the catalogue stars' scale: a flux F (radiance units × sr) has the magnitude
    // m = −26.74 − 2.5 log(F / F☉,1AU); the catalogue draws 10^(−0.4 m) × fluxScale, × ½ × bgIntensity
    const lumSun = 10 ** (blackbodyLogY(5772) - dc.logY);
    const fSun1AU = lumSun * Math.PI * (6.957e8 / AU_M) ** 2;
    const pointScale = (0.5 * bg * s.starBrightness * STAR_FLUX_SCALE * 10 ** (0.4 * 26.74)) / fSun1AU;
    // highlight compression above magnitude −2: that flux spread over a glow of radius 0.75 pixel
    const f2 = 0.5 * bg * s.starBrightness * STAR_FLUX_SCALE * 10 ** (0.4 * 2);
    // (w: where our universe's bodies start in the list)
    set(PARAMS_V4.bodyCfg2, pointScale, f2 / (Math.PI * (0.75 * pixelAngle) ** 2), f2, ourStart(bodies));
    // the light meter: the brightest the sky can be here (the scene is what shines beyond it), and the
    // light falling where the camera is
    if (!o.probe) {
      this.meterSky = (3 * f2) / (Math.PI * (0.75 * pixelAngle) ** 2);
      this.meterSkyPhysical = skyPhysical;
      this.meterHome = s.wormhole ? homePosition(s) : null;
      this.meterMPerM = 1476.625 * s.massSolar;
      this.meterDarkIncident = METER_ALBEDO * lumSun0 * (6.957e8 / AU_M) ** 2 * SKY_EYE_INCIDENT;
      this.meterTime = time;
      this.meterIncident =
        this.incidentLight(s, cam, bodies, origin, dc.logY, near, earthSurface) *
        this.eclipsedMoonMeter(s, cam, bodies, t.width / Math.max(t.height, 1));
      this.meterGain = s.tonemap === "Film" ? 4 : 1;
      this.earthIsNear = !!near && bodies[near.index]?.id === "earth";
      this.meterInAir = this.earthIsNear;
      // (a landscape by day — the camera low in the Earth's air, the Sun over 4–15° there, not eclipsed —:
      // its shade kept from "AgX punchy"'s deepening, a dark grey as the eye sees it, not black; dusk, night,
      // totality and the views from orbit keep their depth)
      this.shadowKeep = 0;
      if (this.meterInAir && near) {
        const surface = earthSurface!;
        const mu = surface.up.reduce((v, n, i) => v + n * near.light[i]!, 0);
        const ecl = this.meterHome ? sunShare(this.meterHome, this.meterTime) : 1;
        const smooth = (a: number, b: number, x: number) => {
          const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
          return t * t * (3 - 2 * t);
        };
        this.shadowKeep = smooth(0.07, 0.26, mu) * smooth(0.3, 0.9, ecl) * (1 - smooth(20, 60, (surface.h * EARTH_RM) / 1e3));
      }
      this.dayRaiseNow = this.dayRaiseOff ? 0 : dayRaise(this.shadowKeep, s.tonemap, this.hdrActive);
    }
    // camera path tube: radius = 1.8 pixel angles × distance along the ray (constant apparent width)
    set(PARAMS_V4.path, s.showGeodesic ? this.pathCount : 0, 1.8 * pixelAngle, this.pathFate, 0);
    // Gargantua and the star orbit their centre of mass (relative orbit with the total mass)
    set(PARAMS_V4.bary, s.sun && s.sunMass > 0 ? s.sunMass / (1 + s.sunMass) : 0, starOmega(s), 0, 0);
    // cinematic liquid surface across the throat; a splash where the camera goes through it
    const w = this.water;
    const side = s.wormhole && cam.region === "throat" ? Math.sign(cam.ell) : 0;
    if (side && w.side && side !== w.side) {
      w.splash = [...cam.n];
      w.splashAt = w.clock;
    }
    if (side) w.side = side;
    set(PARAMS_V4.water, s.wormhole && s.cinematic ? 1 : 0, s.waterRipples, s.waterMirror, w.clock);
    set(PARAMS_V4.water2, ...w.splash, w.splashAt);
    // a pixel's footprint on the throat's sphere (radians): the ripples fade once unresolved
    let dThroat = Math.abs(cam.ell);
    if (cam.region !== "throat") {
      const st = Math.sin(cam.theta);
      const X = [cam.r * st * Math.cos(cam.phi), cam.r * st * Math.sin(cam.phi), cam.r * Math.cos(cam.theta)];
      dThroat = Math.hypot(X[0]! - m.C[0]!, X[1]! - m.C[1]!, X[2]! - m.C[2]!) - m.w.rho;
    }
    set(PARAMS_V4.water3, s.waterGlow, (pixelAngle * Math.max(dThroat, 0.02 * m.w.rho)) / m.w.rho, 0, 0);
    // the liquid's colour → absorption per unit path (the default "#3aa6c8" gives σ ≈ (0.55, 0.17, 0.09))
    const liquid = hexToLinear(s.waterColor);
    set(PARAMS_V4.water4, ...(liquid.map((c) => 0.17 * s.waterDensity * -Math.log(Math.max(c, 0.02))) as [number, number, number]), 0);
    set(PARAMS_V4.water5, ...hexToLinear(s.waterGlowColor), 0);
    // (our universe's bodies a ray from the camera may meet — trace.wgsl ourSegment's own test, reach against half
    // a pixel at its distance: the planets and moons under it skipped there anyway —, those with rings (their loop
    // keeps no such test) and the stars: their indices, 6 bits each, 4 a value — whole numbers under 2²⁴, exact in a
    // float — in water3.zw, water4.w, water5.w; their count in path.w — 0: every body)
    {
      const start = ourStart(bodies);
      const list: number[] = [];
      let all = !this.bodyList;
      for (let k = start; k < Math.min(bodies.length, MAX_BODIES) && !all; k++) {
        const b = bodies[k]!;
        const P = [b.pos[0] - origin[0], b.pos[1] - origin[1], b.pos[2] - origin[2]];
        const D = Math.hypot(P[0]!, P[1]!, P[2]!);
        // (the reach: its rings', its air's — at most twice its radius —; a star always: its disc, its corona)
        const reach = b.radius * Math.max(b.rings?.outer ?? 0, b.surface >= 4 ? 2 : 1);
        if (b.kind === 0 || (b.rings?.outer ?? 0) > 0 || reach >= 0.45 * pixelAngle * D) {
          if (list.length === 16) all = true;
          else list.push(k);
        }
      }
      const words = [0, 0, 0, 0];
      if (!all) list.forEach((k, i) => (words[i >> 2]! += k * 64 ** (i & 3)));
      f[PARAMS_V4.water3 * 4 + 2] = words[0]!;
      f[PARAMS_V4.water3 * 4 + 3] = words[1]!;
      f[PARAMS_V4.water4 * 4 + 3] = words[2]!;
      f[PARAMS_V4.water5 * 4 + 3] = words[3]!;
      f[PARAMS_V4.path * 4 + 3] = all ? 0 : list.length + 0.5;
      // (the same for the rays from the mouth's region — its pieces integrated there, the ray out of it (Saturn's sky:
      // 40 % of its trace was this loop over every body, at each piece) —: the bodies big enough seen from the region's
      // edge, its radius 100 ρ round the mouth (b.pos: from the mouth), those within it, those with rings, the stars —
      // a ray from there has travelled at least to the edge: ourSegment's test passes no other)
      const mouth: number[] = [];
      let mouthAll = !this.bodyList;
      for (let k = start; k < Math.min(bodies.length, MAX_BODIES) && !mouthAll; k++) {
        const b = bodies[k]!;
        const D = Math.max(Math.hypot(b.pos[0], b.pos[1], b.pos[2]) - 100 * m.w.rho, 0);
        const reach = b.radius * Math.max(b.rings?.outer ?? 0, b.surface >= 4 ? 2 : 1);
        if (b.kind === 0 || (b.rings?.outer ?? 0) > 0 || b.where === 4 || reach >= 0.45 * pixelAngle * D) {
          if (mouth.length === 16) mouthAll = true;
          else mouth.push(k);
        }
      }
      const mw = [0, 0, 0, 0];
      if (!mouthAll) mouth.forEach((k, i) => (mw[i >> 2]! += k * 64 ** (i & 3)));
      f.set(mw, MOUTH_LIST_AT);
      f.fill(0, MOUTH_LIST_AT + 4, MOUTH_LIST_AT + 8);
      f[MOUTH_LIST_AT + 4] = mouthAll ? 0 : mouth.length + 0.5;
      if (!o.probe)
        this.bodyListSizes = {
          ours: Math.min(bodies.length, MAX_BODIES) - start,
          camera: all ? -1 : list.length,
          mouth: mouthAll ? -1 : mouth.length,
        };
    }
    // (the clock's rate [game s / s]: the giants' eddies held when it is fast — trace.wgsl giantTurb)
    const giantRate = s.animate ? Math.abs(timeRate(s) * secondsPerM(s)) : 0;
    // light probe for the spaceship: a new frame's weight (1 after a scene reset: no stale light);
    // its axes: the planet's probe camera's, else fixed (the ZAMO's, or the throat's), so that it
    // keeps a long running mean while the camera turns — shortened as what it sees moves (a texel
    // refreshed every 4 frames lags N of them: N·4·drift within a texel; 4 at least — a light
    // lagging a few degrees does not show, a flickering one does)
    if (o.probe) {
      // (a sixteenth of it: one texel of each 4×4 block, written over)
      if (o.probe.slice !== undefined) set(PARAMS_V4.envCfg, 1, o.probe.slice, 2, 1);
      else set(PARAMS_V4.envCfg, 1, 0, 1, 1);
      set(PARAMS_V4.envX, ...cam.right, giantRate);
      set(PARAMS_V4.envY, ...cam.up, 0);
      set(PARAMS_V4.envZ, ...cam.fwd, 0);
    } else {
      const drift = this.probeDrift(s, cam, bodies, origin, m, time, bg);
      if (!(drift < 0.1)) this.envReset = true;
      // (the frames left out of the automatic block's timing are those a reset of the probe is traced in — dispatchEnv —, not every
      // frame the reset waits: with no probe drawn — its kernel compiling, a free camera without a craft — the flag stayed up, the
      // block's governor read no frame, the image held at its finest block: 300 ms frames for ten seconds of kerr-mini's cold launch,
      // tests/e2e/probes/launch-saccade, 17 Dec 2026)
      // (the sky's brightness changed a lot — the auto exposure —: every texel written over, a quarter a
      // frame, the old light kept meanwhile — not all 32 768 long rays in one frame)
      const spread = !this.envReset && this.envSpread > 0;
      // (what it sees moving slowly: one texel of each 4×4 block, every 4th frame — the probe's rays
      // are long and few, its pass lasts as long as the slowest: fewer rays save less than fewer runs)
      const texel = Math.PI / ENV_H;
      const slow = drift < texel / 256;
      this.envStride = this.envReset ? 1 : spread || !slow ? 2 : 4;
      // (the raster drawing the near Earth: every other frame at least — its rays are the sky's and the ground's around, a
      // light that turns slowly; 1.8 ms a frame on an M1 — TERRE-UNREAL U6)
      const every = this.rasterPrimaryOn ? Math.max(this.probeEveryMoving, 2) : this.probeEveryMoving;
      this.envEvery = this.envReset || spread ? 1 : !slow ? every : 4;
      const window = Math.round(Math.min(512, Math.max(4, texel / ((slow ? 64 : 4) * drift))));
      set(
        47,
        this.envReset || spread ? 1 : 0,
        this.envPhase % (slow && !spread ? 16 : 4),
        this.envReset ? 1 : slow && !spread ? 2 : 0,
        window,
      );
      set(PARAMS_V4.envX, 1, 0, 0, giantRate);
      set(PARAMS_V4.envY, 0, 1, 0, 0);
      set(PARAMS_V4.envZ, 0, 0, 1, 0);
      this.shipProbeAxes = [cam.right, cam.up, cam.fwd];
    }
    // the Earth: its maps by what the camera sees of it — none while its disk is under ~24 pixels (the
    // solar system's map draws it), "med" above, "high" once a med texel outgrows a pixel under the
    // camera (d − 1 < (π/2 / 2048) / pixel: below ~2 radii at a 60° view), loaded directly; back to med
    // beyond 3.5 radii, freed under 12 pixels for 5 s (hysteresis: no reload back and forth); its
    // clouds drift eastwards, a turn in 20 days
    const earthK = bodies.findIndex((b) => b.id === "earth" && b.surface >= SURFACE_MAPPED);
    if (!o.probe) this.nearEarthNow = earthK >= 0 && !!near && near.index === earthK;
    if (!o.probe) {
      let dE = Infinity; // [its radii]
      if (earthK >= 0 && near && near.index === earthK) dE = Math.hypot(...near.centre);
      else if (earthK >= 0 && bodies[earthK]!.where !== 0 && bodies[earthK]!.where !== 1) {
        const b = bodies[earthK]!;
        dE = Math.hypot(b.pos[0] - origin[0], b.pos[1] - origin[1], b.pos[2] - origin[2]) / b.radius;
      }
      const diskPx = dE > 1 ? (2 * Math.asin(1 / dE)) / pixelAngle : Infinity;
      const highAt = 1 + Math.PI / 2 / 2048 / pixelAngle;
      const have = this.earthWant;
      let want: EarthTier | null = have;
      if (diskPx < 12) want = have && this.frameMs() - this.earthSeenAt > 5000 ? null : have;
      else {
        this.earthSeenAt = this.frameMs();
        if (dE < highAt) want = "high";
        else if (diskPx > 24 && (!have || dE > Math.max(3.5, 1.5 * highAt))) want = "med";
      }
      // (the ship by the Earth, the view away: its maps kept, the finer ones low over it — or the departure, CM3)
      const F = this.shipFocus ?? this.departure;
      if (F?.body === "earth") want = F.altKm < 2000 ? "high" : (want ?? "med");
      // (the tier's texture cap — plan §3.5: the live view only, exports keep their choice — and the
      // memory's: quality-policy.ts)
      want = earthMapQuality(want, automaticQuality(s), t !== this.live, this.tier, this.earthCap);
      // (lightEarthMaps: the night's lights and the relief map lighter on a small machine; changed, the maps made again)
      const light = lightOn(s.lightEarthMaps, this.tier);
      const relight = !!want && want === have && light !== this.earthLight;
      this.earthLight = light;
      if (want !== have || relight) {
        if (want) this.requestEarthMaps(want);
        else this.releaseEarthMaps();
      }
    }
    const tSec = time * 4.925490947e-6 * s.massSolar;
    const drift = ((tSec / (20 * 86400)) % 1) * 2 * Math.PI;
    // (the cities' lights: their radiance over a sunlit white's — the calibrated night, Q2: a city's heart ~3·10⁻⁵ of the
    // sunlit ground's, VIIRS's — the same from every height; the eye's adaptation, not a gain with the camera's height
    // (×20 from 5 to 300 km before), shows them from orbit and from below)
    const altKm = earthSurface ? (earthSurface.h * EARTH_RM) / 1e3 : 1e4;
    if (!o.probe && t === this.live) this.liveAltKm = altKm;
    const lights = CITY_LIGHTS;
    // (the real weather: the clouds of the day, held still — each region as the satellite saw it)
    const dayOn = this.dayCloudsWanted(s, time);
    set(PARAMS_V4.earth, this.earthMaps.tier ? (dayOn ? 2 : 1) : 0, dayOn ? 0 : drift, lights, 4);
    // (the night sky's light on the ground: as drawn from the ground; from orbit a quarter — the night
    // side dark round its cities)
    // (x: the day's aerosols over an ordinary day's — Q5 C3 —, the ones the air's tables in the tracer's table were built for)
    // (w: the clouds a volume — the camera low —, faded into the flat layer from 25 to 35 km: no jump at 30 — Q5 C10 —; the
    // A/B's switch cloudVolumeFade false: the old step at 30 km)
    set(
      61,
      this.tlutAerosols,
      0,
      0,
      !s.volumetricClouds ? 0 : this.cloudVolumeFade ? Math.min(Math.max((35 - altKm) / 10, 0), 1) : altKm < 30 ? 1 : 0,
    );
    // a world's finer maps, the camera near it (within 40 of its radii): its map's index, its brightness
    // kept (the coarse map's mean over the finer's), its relief's strength (0: none), the map's width
    const nearMap = near ? (solarBody(bodies[near.index]!.id)?.map as MapName | undefined) : undefined;
    // (the finer maps once the coarse map's texel outgrows a pixel under the camera — within ~4 radii
    // at a 60° view; freed beyond twice that)
    if (!o.probe) {
      const dN = near ? Math.hypot(...near.centre) : Infinity;
      const hdAt = 1 + (1.3 * ((2 * Math.PI) / 4096)) / pixelAngle;
      // (the ship within three radii of a world with finer maps, the view away: its maps kept — its
      // measured ground under the gear —, whatever the view nears)
      const F = this.shipFocus;
      const fb = F ? solarBody(F.body) : undefined;
      const pin = fb && HD_SETS[fb.map as MapName] && (F!.altKm * 1e3) / (fb.radius * M_METRES) < 2 ? (fb.map as MapName) : undefined;
      // (H1b: past them, the world looked at — the largest disc in the image whose coarse map's texel outgrows ~1/8 of a pixel:
      // reliefAt, 8 × hdAt's reach — ~3° of field for the Moon from the Earth —: its heights alone, the CPU's ground untouched;
      // kept while its disc stays within half a field of the image and nearer than twice the reach, freed 3 s after)
      const reliefAt = 1 + (8 * 1.3 * ((2 * Math.PI) / 4096)) / pixelAngle;
      const now = this.frameMs();
      const cur = this.hdMap;
      const keepRelief =
        cur.mode === "relief" && !!cur.name && this.looked.some((l) => l.map === cur.name && l.nearView && l.dN < 2 * reliefAt);
      const looked = this.looked
        .filter((l) => l.inView && l.dN < reliefAt && l.map !== nearMap && reliefOnly(l.map))
        .sort((a, b) => a.dN - b.dN)[0];
      if (keepRelief || looked) this.reliefWantedAt = now;
      if (pin) this.requestHd(pin, "full");
      else if (nearMap && HD_SETS[nearMap] && dN < hdAt) this.requestHd(nearMap, "full");
      else if (cur.mode === "full" && cur.name && nearMap === cur.name && dN < 2 * hdAt) {
        // (the near world's maps kept)
      } else if (keepRelief) {
        // (the relief looked at kept)
      } else if (looked) this.requestHd(looked.map, "relief");
      else if (cur.name && (cur.mode === "full" || now - this.reliefWantedAt > 3000)) this.releaseHd();
      // (the giants' turbulence: its tile baked the first time one is that near — trace.wgsl giantFlow)
      if ((nearMap === "jupiter" || nearMap === "saturn") && dN < 2 * hdAt && this.giantTile.state === "none") void this.bakeGiantTile();
    }
    const hd = this.hdMap;
    const hdOn = !!hd.name && bodies.some((b) => solarBody(b.id)?.map === hd.name);
    const hdRelief = !hd.hasRelief ? 0 : hd.dem || HD_SETS[hd.name!]?.height ? 1 : 1.2;
    // (its brightness the coarse map's — but Venus's coarse map is its clouds: its ground a weathered basalt's, 0.12)
    // (the relief alone — H1b —: the coarse map's colour drawn, as it is — no gain —, at its own width)
    const hdGain =
      hd.mode === "relief"
        ? 1
        : ((this.planetMaps.mean.get(hd.name!) ?? hd.mean) / hd.mean) * (hd.name === "venus" ? VENUS_GROUND / 0.689 : 1);
    set(PARAMS_V4.hd, hdOn ? mapIndex(hd.name!) : -1, hdGain, hdRelief, hd.mode === "relief" ? this.planetMaps.hi.width : hd.color.width);
    // (its measured heights: on, their highest and lowest [m] — the relief's shell —, the body's radius [m])
    const hdBody = hd.name ? SOLAR_BODIES.find((b) => b.map === hd.name) : undefined;
    set(
      PARAMS.hd2 / 4,
      // (2: the relief alone — trace.wgsl planetMapAt keeps the coarse map)
      hdOn && hd.dem ? (hd.mode === "relief" ? 2 : 1) : 0,
      hd.dem?.hi ?? 0,
      hd.dem?.lo ?? 0,
      hdBody ? hdBody.radius * M_METRES : 1,
    );
    // Mars's season (trace.wgsl Params.mars): its seasonal caps' edges [rad of latitude], its dust devils' season north and
    // south — the Sun's place along its orbit at the scene's time (system/mars-season.ts), read every half M (~4 minutes of the
    // scene's clock: Ls moves half a degree a day)
    {
      const key = Math.floor(time * 2);
      if (key !== this.marsSeasonAt) {
        this.marsSeasonAt = key;
        const ls = marsLs(time);
        const c = capEdges(ls),
          d = devilSeason(ls);
        this.marsSeason = [(c.north * Math.PI) / 180, (c.south * Math.PI) / 180, d.north, d.south];
      }
      f.set(this.marsSeason, MARS_AT);
      // (and the camera's height over Mars's or Edmunds' ground [m] — trace.wgsl marsDevils: where their columns stand — in zamo2.w)
      const nearId = near ? bodies[near.index]?.id : undefined;
      if (near && nearId === "edmunds") {
        const mR = near.radius * 1476.625 * s.massSolar;
        const cb = near.axes.map((a) => -(a[0] * near.centre[0] + a[1] * near.centre[1] + a[2] * near.centre[2]) * mR);
        const r = Math.hypot(cb[0]!, cb[1]!, cb[2]!) || 1;
        const q = [cb[0]! / r, cb[1]! / r, cb[2]! / r] as Vec3;
        const es = edmundsSample(q, mR, 1);
        const em = es.macro;
        const act = em.erg > 0.25 && em.polar < 0.15 && em.tect < 0.25 ? Math.min(1, Math.max(0, em.erg * (1 - 0.85 * em.oasis))) : 0;
        f.set([0, 0, act, act], MARS_AT);
        f[PARAMS_V4.zamo2 * 4 + 3] = Math.max(r - (mR + es.h), 0);
      } else {
        f[PARAMS_V4.zamo2 * 4 + 3] =
          near && nearId === "mars" ? heightOverGround("mars", bodyEye(near).map((x) => x * near.radius) as Vec3) : 0;
      }
    }
    // an airless world's finest ground (trace.wgsl: fineGround): the camera on the body's axes in metres,
    // in float64 — an anchor of whole metres (multiples of 64) near it, and the camera from the anchor
    const fineMap = near ? solarBody(bodies[near.index]!.id)?.map : undefined;
    const fm = fineMap ? mapIndex(fineMap) : -1;
    // (and Mars's, its relief marched — PLAN-PLANETES-AAA P7 —, Titan's: Huygens's rounded pebbles —, Venus's: the Veneras'
    // basalt slabs — P8, and Edmunds: biome boulders, scree & wind-carved sand ripples — Lot 2)
    const isEdm = near ? bodies[near.index]?.id === "edmunds" : false;
    if (near && (isEdm || fm === 1 || fm === 2 || fm === 3 || fm === 6 || (fm >= 7 && fm <= 19)) && Math.hypot(...near.centre) < 1.02) {
      const mR = isEdm ? near.radius * 1476.625 * s.massSolar : near.radius * M_METRES;
      const cb = near.axes.map((a) => -(a[0] * near.centre[0] + a[1] * near.centre[1] + a[2] * near.centre[2]) * mR);
      const an = cb.map((c) => Math.round(c / 64) * 64);
      set(PARAMS_V4.fine0, an[0]!, an[1]!, an[2]!, 1);
      // (w: the anchor's height over the sphere — trace.wgsl rockLight —, in float64)
      set(PARAMS_V4.fine1, cb[0]! - an[0]!, cb[1]! - an[1]!, cb[2]! - an[2]!, Math.hypot(an[0]!, an[1]!, an[2]!) - mR);
    } else if (near && fm === mapIndex("saturn")) {
      // (Saturn's rings' blocks — trace.wgsl ringBlocks, PLAN-PLANETES-AAA P9 G5 —: within 20 km of their plane, over them,
      // their frame anchored so (w 2)
      const mR = near.radius * M_METRES;
      const cb = near.axes.map((a) => -(a[0] * near.centre[0] + a[1] * near.centre[1] + a[2] * near.centre[2]) * mR);
      const rho = Math.hypot(cb[0]!, cb[1]!);
      const on = Math.abs(cb[2]!) < 20e3 && rho > 69.8e6 && rho < 140.9e6;
      this.ringBlocksOn = on;
      const an = cb.map((c) => Math.round(c / 64) * 64);
      set(PARAMS_V4.fine0, on ? an[0]! : 0, on ? an[1]! : 0, on ? an[2]! : 0, on ? 2 : 0);
      set(PARAMS_V4.fine1, on ? cb[0]! - an[0]! : 0, on ? cb[1]! - an[1]! : 0, on ? cb[2]! - an[2]! : 0, 0);
    } else {
      set(PARAMS_V4.fine0, 0, 0, 0, 0);
      set(PARAMS_V4.fine1, 0, 0, 0, 0);
      this.ringBlocksOn = false;
    }
    set(PARAMS_V4.earth2, 6000 / EARTH_RM, s.earthClouds, 0.8, AIR_K);
    // the Moon's light on the Earth at night: its direction on the Earth's axes, its phase (the sunlit
    // share of its disk seen from the Earth)
    let moon: [number, number, number, number] = [0, 0, 1, 0];
    let eclipse: [number, number, number, number] = [0, 0, 0, 0];
    let sunAng = 0;
    if (earthK >= 0) {
      const E = solarState("earth", time).pos,
        M = solarState("moon", time).pos,
        S = solarState("sun", time).pos;
      const m = [M[0] - E[0], M[1] - E[1], M[2] - E[2]],
        sn = [S[0] - M[0], S[1] - M[1], S[2] - M[2]];
      const ml = Math.hypot(...m),
        sl = Math.hypot(...sn);
      const A = bodyAxes(solarBody("earth")!, time);
      const q = A.map((a) => (a[0] * m[0]! + a[1] * m[1]! + a[2] * m[2]!) / ml);
      // (Sun–Moon–Earth angle: 0 at full Moon)
      const cosPhase = -(m[0]! * sn[0]! + m[1]! * sn[1]! + m[2]! * sn[2]!) / (ml * sl);
      // (its light dimmed by the Earth's shadow on it — a lunar eclipse: PLAN-CIEL C6)
      const shade = moonLightShare(E, M, S, solarBody("earth")!.radius * DANJON_SCALE, solarBody("moon")!.radius, solarBody("sun")!.radius);
      this.moonLight = shade;
      moon = [q[0]!, q[1]!, q[2]!, ((1 + cosPhase) / 2) * shade];
      if (!o.probe && t === this.live) {
        this.moonDirEarth = [q[0]!, q[1]!, q[2]!];
        this.moonLitShare = moon[3]!;
      }
      // the eclipses: the Moon and the Sun where the light shows them from the camera (the Moon 1.3 s
      // ago — the shadow's place, to a kilometre), on the Earth's axes [its radii]; the Sun's angular radius
      const obs = homePosition(s) ?? E;
      const Ms = seenFrom("moon", time, obs).pos,
        Ss = seenFrom("sun", time, obs).pos;
      const RE = solarBody("earth")!.radius;
      const mv = [Ms[0] - E[0], Ms[1] - E[1], Ms[2] - E[2]];
      const mq = A.map((a) => (a[0] * mv[0]! + a[1] * mv[1]! + a[2] * mv[2]!) / RE);
      const sd = Math.hypot(Ss[0] - E[0], Ss[1] - E[1], Ss[2] - E[2]);
      // (only when the Moon is within 2° of the Sun, seen from the Earth's centre: the shader's test is cheap)
      const cosMS = ((Ss[0] - E[0]) * mv[0]! + (Ss[1] - E[1]) * mv[1]! + (Ss[2] - E[2]) * mv[2]!) / (sd * Math.hypot(...mv));
      eclipse = cosMS > Math.cos(2.5 * (Math.PI / 180)) ? [mq[0]!, mq[1]!, mq[2]!, solarBody("moon")!.radius / RE] : [0, 0, 0, 0];
      sunAng = Math.asin(Math.min(solarBody("sun")!.radius / sd, 1));
    }
    set(PARAMS_V4.earth3, ...moon);
    set(PARAMS_V4.eclipse, ...eclipse);
    // the camera on the near body's axes [radii], in float64: an anchor in float32 and the rest (trace.wgsl:
    // nearCam — turned there in float32, the ground shook by its rounding)
    let runways: Float32Array = new Float32Array(RUNWAY_VEC4S * 4);
    // (a giant's lightning — PLAN-GEANTES-VOLUME V1 —: the brightest flash now, found here once a frame, P.wx[6])
    let giantFlash: number[] | null = null;
    if (near) {
      const c = near.axes.map((a) => -(a[0] * near.centre[0] + a[1] * near.centre[1] + a[2] * near.centre[2]));
      // (the Earth's, the giants' on their squashed axes — z × a/b: their ellipsoid the unit sphere, trace.wgsl: squashOf)
      c[2] = c[2]! / (1 - flatteningOf(bodies[near.index]!.id));
      const A = c.map((x) => Math.fround(x));
      this.nearAnchor = near.index === earthK ? (A as Vec3) : null;
      if (!o.probe)
        this.nearCamera = {
          id: bodies[near.index]!.id,
          c: c as Vec3,
          mR: near.radius * 1476.625 * s.massSolar,
          tc: (time * 4.925490947e-6 * s.massSolar) % 4096,
          flow: { tS: tGpu * 4.925490947e-6 * s.massSolar, rate: giantRate },
        };
      const nearId = bodies[near.index]!.id;
      // (R5: Venus's, Titan's air bending their limb — their table asked once a visit)
      if (!o.probe) this.updatePlanetRefraction(nearId, near.index, !!s.refraction);
      if (nearId === "jupiter" || nearId === "saturn")
        giantFlash = this.giantFlashNow(
          nearId === "jupiter" ? 4 : 5,
          c as Vec3,
          near.radius * 1476.625 * s.massSolar,
          (time * 4.925490947e-6 * s.massSolar) % 4096,
          { tS: tGpu * 4.925490947e-6 * s.massSolar, rate: giantRate },
        );
      set(PARAMS_V4.nearCam0, A[0]!, A[1]!, A[2]!, A[0]! * A[0]! + A[1]! * A[1]! + A[2]! * A[2]! - 1);
      set(PARAMS_V4.nearCam1, c[0]! - A[0]!, c[1]! - A[1]!, c[2]! - A[2]!, 1);
      // the runways within 150 km, nearest first: their frames, the camera from each threshold [m] — on the
      // physical body axes, in float64 (the markings to the centimetre: trace.wgsl runwayShade)
      if (near.index === earthK && this.earthMaps.tier) runways = this.nearRunways(c as Vec3, s, time);
      // (runways near: the kernel with their code — elsewhere compiled out, a tenth of the Earth's cost)
      // (the raster's material drawing the ground — its kernels with the runways' code always —: no bit, the key as it was —
      // an airfield coming into reach no longer compiles the tracer anew in flight; its sky and far ground without them)
      // (the choice, not the raster's state this frame: it is off while its kernels compile — the bit back then, the key
      // going back and forth, each side's kernels compiled in turn; the photo mode's still view traced, with them)
      // (on foot the raster stands aside — the tracer draws the walker's ground —: the bit kept)
      const rasterGround = this.earthPipelineNow(s) === "raster" && this.rasterHold && !this.character?.active;
      if (runways[0]! > 0 && !rasterGround) (this.featureKey |= 256), (ki.runways = true);
    } else {
      this.nearAnchor = null;
      if (!o.probe) this.nearCamera = null;
      if (!o.probe) this.updatePlanetRefraction(null, 0, false);
      set(PARAMS_V4.nearCam0, 0, 0, 0, 0);
      set(PARAMS_V4.nearCam1, 0, 0, 0, 0);
    }
    f.set(runways, PARAMS.runways);
    f.set(this.seaParams(near, bodies, earthK, altKm, time, tSec, s, !!o.probe), PARAMS.sea);
    const previousDrift = this.wxDrift;
    const edmundsNear = near && bodies[near.index]?.id === "edmunds" ? near : null;
    if (edmundsNear) {
      f.set(this.edmundsWeatherParams(edmundsNear, time, tSec, s, !o.probe), PARAMS.wx);
    } else {
      if (!o.probe) this.edmundsWx = null;
      f.set(this.weatherParams(earthSurface, altKm, time, tSec, s, !o.probe), PARAMS.wx);
    }
    if (!o.probe && (weatherCut || cloudDriftJump(previousDrift, this.wxDrift, WX_DRIFT_PERIOD))) {
      this.cloudDiagonalNow = false;
      this.cloudAmortizedNow = false;
      this.cloudHistOk = false;
      t.cloudHistValid = false;
      u[17 * 4 + 2] = o.flags | FLAG_CLOUD_WIND_JUMP | (this.cloudLightRuntimeOff ? FLAG_CLOUD_LIGHT_OFF : 0);
    }
    // (Q2: the photographs' relighting — trace.wgsl photoRelightK, P.wx[5].w: 0 auto, 1 the photograph's light, 2 the relief's)
    // Bits 11..15 below the sparse sample count. Zero preserves legacy captures.
    const shafts = Number.isFinite(s.sunShafts) ? Math.min(30, Math.max(0, Math.round(s.sunShafts / 5))) : 20;
    u[17 * 4 + 2] = u[17 * 4 + 2]! | ((shafts + 1) << 11);
    f[PARAMS.wx + 5 * 4 + 3] = s.groundRelight === "photo" ? 1 : s.groundRelight === "full" ? 2 : 0;
    if (giantFlash) f.set(giantFlash, PARAMS.wx + 6 * 4);
    // the shadows our bodies cast on one another (PLAN-CIEL C6): the pairs where one falls now
    // (a receiver under two pixels across left out: Io in Jupiter's shadow seen from the Earth would keep the
    // shadows' code in the kernel for a dot)
    const shade = shadowParams(bodies, ourStart(bodies), homePosition(s) ?? origin, (s.fov * Math.PI) / 180 / Math.max(t.height, 1));
    f.set(shade, PARAMS.shade);
    // (a shadow falling: 2048 — none, its code out of the kernel: the kernel is register-bound, a pair's loop
    // cost 6–12 % over the Earth where no shadow ever fell)
    if (shade[8]! > 0) (this.featureKey |= 2048), (ki.shadow = true);
    // (R2: the layered air's tables for the air in force, built a slice a frame and published to the GPU and the CPU at once)
    if (s.refraction) this.stepRefrTable(s);
    // (Q5 C1: the air's tables, built once — C3: again for the day's aerosols at the camera's place and hour, the real weather's)
    this.stepTransmittanceLut(
      earthSurface && s.weather === "real"
        ? { lat: (earthSurface.lat * 180) / Math.PI, lon: (earthSurface.lon * 180) / Math.PI, ms: utcOf(time) }
        : null,
    );
    // the sky through the Earth's air (PLAN-CIEL C3): its refractivity at sea level, from the real weather's
    // air when it is in (cold air bends more), else the standard atmosphere's
    f.set(
      earthSurface && s.refraction ? refractionParams(this.refractivity(s), earthSurface.h * EARTH_RM, EARTH_RM) : [0, 0, 0, 0],
      PARAMS.sky,
    );
    // the Earth's terrain tiles, its regional surface and its scenery round the camera — the tracer's own eye
    // (near.centre, the mount's offset in): what is drawn, and the trees' and buildings' rays and shadows, start
    // there, never from the ship's centre (a spectator kilometres off, a flyby shot, the cockpit's 3.6 m)
    if (!o.probe) {
      const eye = near?.index === earthK && this.earthMaps.tier ? bodyEye(near) : null;
      const onEarth = s.earthTerrain && !!eye;
      // (the camera off the Earth's near patch, the ship low over it — never a spectator's: main.ts —: the tiles
      // kept round the ship, the ground under its gear; the camera's place wins whenever it is on the Earth)
      // (no ship: the departure's place — CM3: its relief asked before the craft is there)
      const D = this.shipFocus ? null : this.departure;
      const F = this.shipFocus ?? D;
      const shipLow = s.earthTerrain && (!!D || !this.onFoot) && F?.body === "earth" && F.altKm < 60 && !!this.earthMaps.tier;
      const focus = onEarth ? eye : shipLow ? F!.c : null;
      // (the streaming's lead: the camera's own motion over the ground, whatever carries it — the live view's)
      if (t === this.live) this.streamVelocity = this.cameraGroundVelocity(eye);
      // (PLAN-J8 J8-4: the far buildings' eye — its place, its heading over the ground, its speed: the cells' order of residence)
      if (t === this.live) {
        if (eye) {
          const g = cartToGeodetic(1, WGS84_F, eye);
          const v = this.streamVelocity;
          const sl = Math.sin(g.lat),
            cl = Math.cos(g.lat),
            so = Math.sin(g.lon),
            co = Math.cos(g.lon);
          const ve = v ? -so * v[0] + co * v[1] : 0,
            vn = v ? -sl * co * v[0] - sl * so * v[1] + cl * v[2] : 0;
          const speed = Math.hypot(ve, vn);
          this.farEye = {
            lat: (g.lat * 180) / Math.PI,
            lon: (g.lon * 180) / Math.PI,
            heading: speed > 5 ? Math.atan2(ve, vn) : (this.farEye?.heading ?? 0),
            speed,
            halfFov: (45 * Math.PI) / 180,
          };
        } else this.farEye = null;
        // (PLAN-J8 J8-8b lot 2: the forest cells around the eye asked of their pool — every 2 s or 200 m —, the scene reading them
        // from the cache at its next making)
        const fe = this.farEye;
        if (this.forestCellsOn && this.forestPoolOn && fe) {
          const w = this.forestWantAt,
            now = performance.now();
          const cosL = Math.cos((fe.lat * Math.PI) / 180);
          if (!w || now - w.t > 2000 || Math.hypot((fe.lat - w.lat) * 111320, (fe.lon - w.lon) * 111320 * cosL) > 200) {
            this.forestWantAt = { lat: fe.lat, lon: fe.lon, t: now };
            forestPool().want(forestWants(fe));
          }
        }
      }
      const lead = focus ? streamingLead(focus, this.streamVelocity) : ([0, 0, 0] as Vec3);
      this.streamingState.leadM = Math.hypot(...lead) * 6378137;
      // (where the view looks, on the Earth's axes, and the eye's height: the detail led there — the relief's finest
      // windows by up to 1¼ tile of each level, the scenery's box by 0.6 of its radius, out to the ground looked at)
      const gazeDir =
        eye && near && this.gazeStreaming
          ? (near.axes.map((a) => a[0]! * cam.fwd[0] + a[1]! * cam.fwd[1] + a[2]! * cam.fwd[2]) as Vec3)
          : null;
      const eyeH = eye && near ? Math.max(heightOverGround("earth", eye.map((x) => x * near.radius) as Vec3), 1) : 0;
      if (t === this.live) this.liveEyeHM = eyeH;
      // (the detail's reach — settings.detailReach —: the scenery's box this many times wider, the relief's windows led
      // out to 6, 12 or 20 km; both as this device draws them — quality-policy.ts earthDetailFor: lighter on a modest one)
      const detail = earthDetailFor(s, this.tier);
      const reach = DETAIL_REACH[detail.reach] ?? 1;
      const gazeT = eye && gazeDir ? gazeLead(eye, gazeDir, eyeH, GAZE_TILES_M[detail.reach] ?? 6000) : ([0, 0, 0] as Vec3);
      const gazeS =
        eye && gazeDir ? gazeLead(eye, gazeDir, eyeH, 0.6 * (detail.scenery === "high" ? 3000 : 2000) * reach) : ([0, 0, 0] as Vec3);
      this.streamingState.gazeM = Math.hypot(...gazeT) * 6378137;
      // (and its windows 4 or 8 tiles a side, the tiles kept past them and the ring loaded ahead round them)
      this.earthTiles.setReach(TILE_REACH[detail.reach] ?? TILE_REACH.normal);
      // (over France, the IGN's orthophotos finer than the relief's imagery — I1)
      this.earthTiles.orthoOn = s.earthOrtho;
      // (L7b's prototype: their cast shadows lifted — decision 42)
      this.earthTiles.delightOn = s.orthoDelight;
      // (and its relief — I2)
      this.earthTiles.reliefOn = s.earthIgnRelief;
      // (its far levels' overground — I6)
      this.earthTiles.hlodOn = s.earthIgnSilhouettes;
      // (PLAN-J2 J2-2: the ground under the flown craft held by the world whatever the camera — far behind it, ahead, free: its
      // contact level's tiles round it, the windows following the camera still; strategy §19.4)
      // (Sam, 12 Nov 2026: and the craft the free camera follows — each led along its own motion)
      if (t === this.live) {
        const held =
          s.earthTerrain && this.earthMaps.tier ? [this.heldFocus, this.shipFocus, this.anchorSubject ? this.subjectFocus : null] : [];
        const R = solarBody("earth")!.radius;
        this.earthTiles.setAnchors(
          held
            .filter((C): C is NonNullable<typeof C> => C?.body === "earth" && C.altKm < 60)
            .map((C) => ({
              c: C.c,
              agl: heightOverGround("earth", C.c.map((x) => x * R) as Vec3),
              id: C === this.shipFocus ? "ship" : C === this.heldFocus ? "held" : "subject",
            })),
        );
      }
      // (the field widened, or the ground no longer the raster's: no zoom for the photographs either — zoomGrid, not called then)
      if (!this.farGround || !zoomField(true, s.fov)) this.earthTiles.photoAim = null;
      this.earthTiles.update(focus, pixelAngle, lead, onEarth ? gazeT : [0, 0, 0], eye ? eyeH : undefined);
      // the Moon's and Mars's relief tiles (P6, P7): round the camera while that world is the near body and its global map in
      const nearId = near ? bodies[near.index]?.id : undefined;
      const tw = nearId ? WORLDS[nearId] : undefined;
      if (near && tw && nearId === this.moonTiles.world && this.hdMap.name === nearId && (this.hdMap.dem || tw.relief === false)) {
        const e = bodyEye(near);
        const r = Math.hypot(...e);
        const u = e.map((x) => x / r) as Vec3;
        this.moonTiles.update(u, (r - 1) * tw.R - (this.moonTiles.fallback?.(u) ?? 0), pixelAngle);
      } else this.moonTiles.update(null, 0, 0);
      this.earthSurface.update(eye, s.earthSurface, lead);
      // (its trees and their ground over France by the IGN's survey — I4)
      this.earthScenery.ign = s.earthIgnRelief;
      this.earthScenery.overture = s.earthOverture;
      this.earthScenery.lamps = s.earthStreetLamps;
      // (T8m: its speed — a fast flight chains quick scenes)
      // (a film captured frame by frame — __bh.film —: its time stands while a scene is prepared, so never a fast flight's quick scenes,
      // its full one waited for at any speed — PLAN-VIDEOS-PROMO PV0: an F-35 at 170 m/s filmed over Chamonix kept « quick » scenes)
      this.earthScenery.speed = this.film ? 0 : groundSpeed(eye, this.streamVelocity);
      // (RV8: its streets' rebuilds on the film's clock while one is captured)
      this.earthScenery.setRhythm(!!this.film, frameNow);
      // (PLAN-J8 J8-5: the far layer drawing, the scene's buildings within 2 km of its corridor alone — the rest the layer's)
      // (PLAN-J8 J8-8 lot 4: the BD TOPO's buildings drawn from their mesh cells — out of the scene)
      this.earthScenery.meshCells = this.farBuildingsOn && this.nearCellsWant;
      // (PLAN-J8 J8-8b lot 2: the forest from its prepared cells where they are)
      this.earthScenery.forestPrepared = this.forestCellsOn;
      // (PLAN-J8 VB4: the parked cars on the street cells' places)
      this.earthScenery.parkedCars = this.parkedCarsOn;
      // (PLAN-CLOTURES-PISCINES-AAA CP3: the walls, fences, hedges and pools — a lever, the A/B's)
      this.earthScenery.barriers = this.barriersOn;
      this.earthScenery.barriersPlausible = this.barriersPlausibleOn;
      // (PLAN-J8 VB7: the junctions' furniture)
      this.earthScenery.furniture = this.furnitureOn;
      // (PLAN-J8 J8-RP RP2: the roads from the street cells in France)
      this.earthScenery.cellRoads = this.cellRoadsOn;
      // (the surveyed bridges' meshes — a lever)
      this.earthScenery.surveyedBridges = this.surveyedBridgesOn;
      this.earthScenery.update(
        eye,
        detail.scenery,
        s.earthSurface !== "off",
        s.earthTerrain,
        this.sceneryExclusions,
        // (T8m: moving, the scene centred where the craft will be when it is ready — the speed × the last build's time, at most
        // 0.6 of its box's radius —: on a final at 95 m/s a 25–40 s scene came 2.4–3.8 km behind; slow or still, the view's lead)
        eye
          ? aheadFocus(
              eye,
              buildLead(
                eye,
                this.streamVelocity,
                this.earthScenery.buildS(),
                // (a full scene's centre 0.6 of its radius ahead at most — farther, mostly new ground: its sources fetched anew, a
                // rebuild of 60 s on the final —; a quick one's 1.2: chained, each where the craft will be)
                (this.earthScenery.fastFlight() ? this.sceneryQuickLead : 0.6) * this.earthScenery.nextRadius(),
              ) ?? (Math.hypot(...gazeS) > 0 ? gazeS : lead),
            )
          : null,
        reach,
      );
      // Start the near road dependencies while the first landscape is being
      // built. StreetFar owns the same pool from its first live update onward.
      if (
        t === this.live &&
        !this.streetFar &&
        this.farEye &&
        this.cellRoadsOn &&
        this.farBuildingsOn &&
        this.farLampsOn &&
        this.sceneryRasterOn &&
        this.rasterPrimaryOn &&
        this.earthScenery.pending &&
        detail.scenery !== "off"
      ) {
        const { lat, lon } = this.farEye;
        const { x, y } = cellOf(lat, lon);
        const key = cellKey(x, y);
        if (this.streetWarmKey !== key) {
          this.streetWarmKey = key;
          const cells = nearRoadCells([[lat, lon]]);
          const n = 2 ** CELL_Z;
          const side = (40075016 * Math.cos((lat * Math.PI) / 180)) / n;
          streetPool().want(
            Array.from(cells.values(), (c) => {
              const dx = Math.abs(c.x - x);
              return { ...c, priority: 0 as const, d: side * Math.hypot(Math.min(dx, n - dx), c.y - y) };
            }),
            { cacheOnly: true },
          );
        }
      }
      this.earthScenery.shadows = s.earthSceneryShadows;
      this.earthScenery.season(utcOf(time));
      this.earthTiles.setSeason(utcOf(time));
      // (imagery come in over tiles already drawn — their heights unchanged, no onChange: a still view kept
      // its colours without them —: a converged view drawn anew, at most every half second, once for all those
      // in. Not one still refining: restarted at each arrival, on a slow machine whose tiles stream for minutes it
      // never converged — the samples to come read the imagery anyway; a moving view shows them as it goes)
      const now = this.frameMs();
      if (t === this.live && this.earthTiles.imagery !== this.imagerySeen && now - this.imageryAt > 500 && this.lastPhase === "converged") {
        this.imagerySeen = this.earthTiles.imagery;
        this.imageryAt = now;
        if (!this.offline) queueMicrotask(() => this.invalidate("imagery"));
      }
    }
    f.set(this.earthTiles.params(), 69 * 4);
    // (the camera's anchor's place on the tiles, in float64 — envY.w, envZ.w —: the raster's ground near the camera read
    // there from it, not from a unit-sphere point in float32 — 0.4 m, the orthophotos' texel: trace.wgsl tileAnchor)
    const tA = this.nearAnchor
      ? anchorTileCoord(this.nearAnchor, f[PARAMS_V4.tiles * 4]!, f[PARAMS_V4.tiles * 4 + 1]!, f[PARAMS_V4.tiles * 4 + 2]!)
      : [0, 0];
    f[PARAMS_V4.envY * 4 + 3] = tA[0]!;
    f[PARAMS_V4.envZ * 4 + 3] = tA[1]!;
    // (the Moon's in their place while drawn: the Earth's are off then — not the near body)
    if (this.moonTiles.active) f.set(this.moonTiles.params(), 69 * 4);
    // (and the body raster's reach [m] — P.tileL[17].x —: Mars's rays the raster has not met start their march there, P7)
    // (only while it draws: its reach kept past its last frame — out of reach, compiling — sent the rays it leaves past the
    // ground, which vanished under a walker on Mars)
    // (another world's alone: P.tileL[17] is the Earth's z 14 window there — its width zeroed each frame since P7 (30 Oct), the
    // tracer dropped the Earth's finest global level: Tarifa, Monument Valley a level coarser — 2 Nov 2026)
    const nearBody = near ? bodies[near.index]?.id : undefined;
    if (nearBody !== "earth")
      f[(69 + 1 + 17) * 4] = this.bodyRasterNow && this.bodyRasterDrew && this.bodyRaster ? this.bodyRaster.reach : 0;
    // (the orthophotos' levels: in the tracer's table, written when they change)
    const ortho = this.earthTiles.orthoParams();
    if (!this.orthoSent || ortho.some((v, i) => v !== this.orthoSent![i])) {
      this.device.queue.writeBuffer(this.bodyBuf, TABLE_ORTHO * 16, ortho);
      this.orthoSent = ortho;
    }
    if (this.imageryBound && this.imageryBound !== this.earthTiles.imagery2k) {
      if (this.live) this.bindTarget(this.live);
      if (this.offline) this.bindTarget(this.offline.target);
    }
    // (a zoom's two windows more: theirs — photo-aim.ts —, nothing written without one)
    const zoomed = this.earthTiles.zoomParams();
    if (zoomed.finest && (!this.photoSent || zoomed.f.some((v, i) => v !== this.photoSent![i]))) {
      this.device.queue.writeBuffer(this.bodyBuf, TABLE_PHOTO_ZOOM * 16, zoomed.f);
      this.photoSent = zoomed.f;
    }
    f.set(this.earthSurface.params(), PARAMS.surface);
    // (the lightening lightCraftMaps — PLAN-REGLAGES-MACHINES M2 —: the aircraft's textures halved on a small machine; only a change
    // reloads them)
    this.ship.setLightMaps(lightOn(s.lightCraftMaps, this.tier));
    // (lightCockpitScreens: the A320's displays' atlas at 2048², each display brought down to 512²)
    this.ship.setLightScreens(lightOn(s.lightCockpitScreens, this.tier));
    // (lightCraftShadow: the craft's shadow maps at 1024 a side; made again, the tracer's and the walker's views of them bound again)
    if (this.ship.setLightShadow(lightOn(s.lightCraftShadow, this.tier))) {
      this.characterViews = null;
      if (this.live) this.bindTarget(this.live);
      if (this.offline) this.bindTarget(this.offline.target);
    }
    // (lightSky: the Milky Way's map without its finest level; changed once it is in, made again)
    this.skyLight = lightOn(s.lightSky, this.tier);
    if (this.skyBuiltLight !== null && this.skyBuiltLight !== this.skyLight) void this.remakeSky();
    this.lightKernels = lightOn(s.lightKernels, this.tier);
    this.lightStillTrace = lightOn(s.lightStillTrace, this.tier);
    // (lightSceneryStream: the scenery's cells prepared two at a time, near meshes first, their idle workers ended; the scene worker's
    // network cache at 32 MiB — a small machine's arrival over a dense city spread out)
    const stream = lightOn(s.lightSceneryStream, this.tier);
    // (lightCellsFlow: the cells one at a time, 250 ms apart — on top of lightSceneryStream's bound or alone)
    const flow = lightOn(s.lightCellsFlow, this.tier);
    const cellLimit = flow ? CELL_JOBS_FLOW : stream ? CELL_JOBS_LIGHT : 0;
    if (cellLimit !== (cellGate.bounded ? cellGate.stats().limit : 0)) cellGate.setLimit(cellLimit);
    if ((flow ? CELL_FLOW_SPACING_MS : 0) !== cellGate.spacingMs) cellGate.setSpacing(flow ? CELL_FLOW_SPACING_MS : 0);
    // (lightSceneryOnce: the full scene asked once its street cells are in — built once, not again when they come)
    this.earthScenery.streetsFirst = lightOn(s.lightSceneryOnce, this.tier);
    // (lightSceneryWorker: the scene's worker ended after each scene, its heap given back)
    this.earthScenery.endWorker = lightOn(s.lightSceneryWorker, this.tier);
    this.earthScenery.fetchCacheMiB = stream ? SCENE_FETCH_CACHE_LIGHT_MIB : 0;
    // (lightSceneryBuild: the scene's build takes its turn at the cells' gate alone — the two never at once)
    const build = lightOn(s.lightSceneryBuild, this.tier);
    cellGate.alone = build;
    this.earthScenery.buildGate = build ? cellGate : null;
    // (lightScenery: the far buildings within 8 km in a 32 MiB pool, the far lamps and cars within 4 km — a small machine's city;
    // the budget only at a change of the toggle: farBudgetMiB stays a lever of measure. Content left out: never on by itself — Sam's
    // D23 (Q25, 16 Dec 2026): « auto » is proposed to the player (quality-policy.ts lighterSettings), on only once they said yes)
    this.lightScenery = s.lightScenery === "on";
    if (this.lightScenery !== this.lightSceneryWas) {
      this.lightSceneryWas = this.lightScenery;
      this.farBudgetMiB = this.lightScenery ? FAR_BUDGET_LIGHT_MIB : FAR_BUDGET_BYTES / (1024 * 1024);
    }
    // (Q7 L8: the detail scans drawn when asked and in)
    this.earthScenery.detailOn = s.earthDetail && !!this.detail?.ready;
    // (V2c: the impostors baked the first time the forest is drawn; drawn once ready — treeImpostorsOn the A/B)
    // (only once a scene is there: the scenery off, no 37 MiB array made — 9 Dec 2026, the iPad)
    if (this.treeImpostors && this.sceneryRaster && !this.treeImpostors.ready && this.earthScenery.active) void this.treeImpostors.bake();
    this.earthScenery.impostorsOn = this.treeImpostorsOn && !!this.treeImpostors?.ready;
    this.earthScenery.nearGeometryOn = this.nearTreeGeometryOn && !!this.sceneryRaster?.nearTrees.ready;
    const scp = this.earthScenery.params();
    // (a measure lever — the iPad's GPU loss, PLAN-REGLAGES-MACHINES M2 lot 2, 9 Dec 2026: the kernels keep the scenery's code,
    // their walks through it skipped at run time — P.scenery[0].w and [2].w, every HAS_SCENERY walk's guard)
    if (!this.sceneryTraceOn) (scp[3] = 0), (scp[11] = 0);
    f.set(scp, PARAMS.scenery);
    if (!o.probe && this.character?.active && this.character.body === "earth")
      this.character.groundPatch.build(this.character.q, this.character.up(), (q) => this.character!.rawHeight(q), this.walkedStamp);
    const walking = this.character?.active && this.character.ours && this.character.body === "earth" ? this.character.groundPatch : null;
    const at = PARAMS.walk;
    f.fill(0, at, at + 20);
    if (!o.probe && walking?.ready && near?.index === earthK) {
      const eye = homePosition(s)!;
      const q = toBodyFixed("earth", eye, time).map((v) => v * M_METRES) as Vec3;
      const delta = q.map((v, i) => v - walking.origin[i]!) as Vec3;
      f.set([dot3(delta, walking.right), dot3(delta, walking.up), dot3(delta, walking.forward), this.walkRasterNow ? 2 : 1], at);
      f.set([...walking.right, TABLE_WALK], at + 4);
      f.set([...walking.up, walking.size], at + 8);
      f.set([...walking.forward, walking.step], at + 12);
      if (this.walkStamp !== walking.stamp) {
        this.device.queue.writeBuffer(this.bodyBuf, TABLE_WALK * 16, walking.values);
        this.walkStamp = walking.stamp;
      }
    }
    // the ships' wakes (controller/seatraffic.ts seaWakes): each from the eye on the Earth's axes [m] (float64 here)
    const wat = PARAMS.wake;
    f.fill(0, wat, wat + WAKE_VEC4S * 4);
    // (the water under the near sea's image left unshaded: trace.wgsl shadeWater)
    if (!o.probe && t === this.live) f[wat + 1] = this.nearSea?.covers ?? 0;
    f[wat + 2] = seaTide();
    f[wat + 3] = this.tideMost;
    if (!o.probe && this.seaWakes.length && near?.index === earthK && altKm < 30) {
      // (the camera on the Earth's axes [m]: the trace's own — seaParams's —, not the craft's: an orbiting view's eye
      // is a hundred metres off it)
      const mR = near.radius * 1476.625 * s.massSolar;
      const q = near.axes.map((a) => -(a[0]! * near.centre[0]! + a[1]! * near.centre[1]! + a[2]! * near.centre[2]!) * mR);
      {
        const list = this.seaWakes.slice(0, 8);
        f[wat] = list.length;
        // (the flown craft's — a negative length —: where it is drawn, its centre in the camera's axes, marked by 10 more
        // below — an outside view's eye is metres to hundreds of metres off it, and the controller's place is the eye's)
        // (not its shadow's sphere: what hangs under a helicopter lowers that one's centre, its height over the water read half)
        const c = !this.ship.ready ? null : this.shipPose ? shipToCamera(this.shipPose, s.shipLookYaw, s.shipLookPitch).t : null;
        const own = c ?? (this.ship.ready ? this.ship.shadowBound?.c : null);
        list.forEach((w, i) => {
          if (w.len < 0 && own) f.set([own[0]!, own[1]!, own[2]!, w.len - 10], wat + 4 + 8 * i);
          else f.set([w.p[0] - q[0]!, w.p[1] - q[1]!, w.p[2] - q[2]!, w.len], wat + 4 + 8 * i);
          f.set([w.fwd[0] * w.beam, w.fwd[1] * w.beam, w.fwd[2] * w.beam, w.U], wat + 8 + 8 * i);
        });
      }
    }
    // the sea's FFT waves (Params.seafft): its spectrum renewed when the sea changes, its frame's waves due
    f.set(this.seaFftParams(!o.probe, time, tSec, s, (2 * Math.tan((s.fov * Math.PI) / 360)) / Math.max(t.height, 1)), PARAMS.seafft);
    if (!o.probe) this.seafftAt = PARAMS.seafft;
    // (the nearest carrier's sphere in the ship's shadow map: its shadow on the sea — Params.seafft[3])
    const sb2 = !o.probe && this.ship.ready && near?.index === earthK ? this.ship.shadowBound2 : null;
    if (sb2) f.set([sb2.c[0], sb2.c[1], sb2.c[2], sb2.r], PARAMS.seafft + 12);
    // the mountains' warp's grids round the camera (worked out at the frame's start: updateWarp)
    f.set(this.warpOut.params, PARAMS.warp);
    f[PARAMS_V4.earth4 * 4 + 1] = sunAng; // (earth4.y)
    f[PARAMS_V4.earth4 * 4 + 2] = this.marsDust(s, near, bodies, time); // (earth4.z)
    // the auroras (S2 — trace.wgsl auroraLight: bary.z, bary.w): their activity (a Kp index) and their curtains'
    // clock (the scene's seconds, over 900 s); the Earth near only — their code in the kernel then alone
    // (the live Kp — NOAA SWPC's, system/space-weather.ts — while the scene is within 3 h of now and the setting allows it; else
    // the setting's; AM1)
    const kpNow = kpFor(J2000_MS + daysOf(time) * 86400e3, s.aurora ?? 0, s.auroraLive !== false);
    this.auroraKp = kpNow;
    // (Jupiter near — AM3 —: its own activity, the setting's — not the Earth's live Kp —; Io's footprints north and south
    // [rad] in Params.mars, which only Mars reads (aurora-bodies.ts ioFeet: auroraJupiter))
    const nearIdG = near ? bodies[near.index]?.id : undefined;
    const jupNear = nearIdG === "jupiter";
    // (the giants with auroras — AM3–AM4 —: Jupiter, Saturn, Uranus, Neptune)
    const giantNear = nearIdG === "jupiter" || nearIdG === "saturn" || nearIdG === "uranus" || nearIdG === "neptune";
    // (and Mars and Venus — AM6 —: the same scale, the setting's activity)
    const rockyNear = nearIdG === "mars" || nearIdG === "venus";
    // (none while the eye is adapted to more than 1 000 lux — a hundredth of full sunlight —: even a Kp 9 storm's curtains would
    // be under 0.5 % of a white surface there; the kernel then leaves them out — the live Kp keeps them on near the present)
    const auroraSeen = this.eyeIncident < 0.01;
    const kp = !auroraSeen
      ? 0
      : near?.index === earthK
        ? Math.min(Math.max(kpNow.kp, 0), 9)
        : giantNear || rockyNear
          ? Math.min(Math.max(s.aurora ?? 0, 0), 9)
          : 0;
    let jupD2 = 1;
    if ((giantNear || rockyNear) && kp > 0) {
      const J = solarState(nearIdG!, time).pos,
        S = solarState("sun", time).pos;
      const dAU = (Math.hypot(J[0] - S[0], J[1] - S[1], J[2] - S[2]) * M_METRES) / AU_M;
      if (jupNear) {
        const io = toBodyFixed("jupiter", solarState("io", time).pos, time);
        f.set(ioFeet(Math.atan2(io[1], io[0])), MARS_AT);
      }
      jupD2 = dAU * dAU;
    }
    f[PARAMS_V4.bary * 4 + 2] = kp;
    // (w: the clock + 1 024 × round(2 × the dark-adapted eye's gain) — AM2: the shared exposure stops at the eye's 1 lux floor
    // (EYE_ADAPTATION) and follows the moonlit ground; the auroras are seen against the sky, drawn dark under the Moon, by an
    // eye adapted to it: (I + I_eye)/(the sky's light) — 1 by day, ~100 at night, Moon or not —, the meter's light the frame
    // before (eyeIncident, eyeSkyLight); trace.wgsl auroraLight decodes it)
    const eyeGain = Math.min((this.eyeIncident + EYE_ADAPTATION) / Math.max(this.eyeSkyLight, NIGHT_ILLUMINANCE), 127);
    // (Jupiter: no clock — its auroras have none —; the larger of the eye's gain and its distance² [AU²] — the sunlight at 1 AU
    // over its own, the exposure there being its own sunlight's —: in the sunlight their physical radiance, in its shadow the
    // dark-adapted eye's, as on the Earth)
    f[PARAMS_V4.bary * 4 + 3] =
      kp <= 0
        ? 0
        : giantNear || rockyNear
          ? 1024 * Math.round(2 * Math.max(eyeGain, jupD2))
          : (((tSec % 900) + 900) % 900) + 1024 * Math.round(2 * eyeGain);
    // (debugAuroraCode: B5's measure — the auroras' code in the kernel with no aurora to draw, P.bary.z 0 —, false in play)
    if (kp > 0 || this.debugAuroraCode) (this.featureKey |= 16384), (ki.aurora = true);
    // (the magnetospheres' diagram — AM7 —: the camera's frame, the near body)
    if (!o.probe) this.updateMagneto(s, cam, near, bodies, t.width / t.height, tanH, J2000_MS + daysOf(time) * 86400e3);
    // Keep reference rendering for optical/scientific kernels and contact with the walking patch.
    // (the raster inspector draws its own patch and reads the cache itself; it does not need the tracer to be free of the
    // wormhole's metric, which the Earth scenes always carry: only the tracer's *use* of the cache does)
    // (the pipeline the near Earth is drawn by: the setting's — no fallback to the traced one, Sam's decision (b), 15 Nov 2026)
    const rasterWanted = this.earthPipelineNow(s) === "raster";
    const rasterGround = !!(
      (s.earthTerrainCache || s.earthTerrainRasterView !== "off" || s.earthTerrainRasterUse || rasterWanted) &&
      s.earthTerrain &&
      t === this.live &&
      !o.probe &&
      !s.polarization &&
      s.band === "visible" &&
      s.renderMode === "physical" &&
      (this.tuneKey === 0 || rasterWanted) &&
      (!walking || this.walkRasterNow) &&
      earthSurface &&
      Math.abs(earthSurface.lat) <= TERRAIN_CACHE_MAX_LAT &&
      // (D16: in a band — 102 km to leave the raster, 98 to enter it —, not a plain 100 km each frame)
      earthSurface.h * WGS84_A < rasterCeiling(this.terrainRasterWas)
    );
    const terrainRasterEligible = rasterGround && !!this.earthMaps.tier;
    if (!o.probe && t === this.live) {
      this.terrainRasterWas = terrainRasterEligible;
      // (the raster to draw this ground, only the Earth's maps not in yet — the first seconds of a flight launched from the
      // title —: the traced near Earth's key is this frame's meanwhile, and its kernel, once started, cannot be cancelled —
      // 229 s of a compile slot on a Windows PC, for an image the raster replaces seconds later (22 Dec 2026, louis-pc,
      // earth-first-minutes). Not asked for while they come, RASTER_MAPS_HOLD_MS at most: stage 0 draws meanwhile)
      const waiting = this.rasterMapsHoldOn && rasterGround && rasterWanted && this.rasterHint && !this.earthMaps.tier;
      const now = performance.now();
      if (!waiting) this.rasterMapsSince = 0;
      else if (!this.rasterMapsSince) this.rasterMapsSince = now;
      this.rasterAwaitsMaps = waiting && now - this.rasterMapsSince < RASTER_MAPS_HOLD_MS;
    }
    // (another world's ground — Gargantua's, the Moon, the airless worlds the tracer marches: NEAR_KIND 3, 7, 8 — drawn by the body
    // raster, the same pipeline's choice: system/body-raster.ts, PLAN-PLANETES-AAA P1; under half a radius over it)
    const nbR = near ? bodies[near.index] : undefined;
    const bodyRasterEligible = !!(
      this.bodyRasterOn &&
      rasterWanted &&
      nbR &&
      nbR.id !== "earth" &&
      nbR.kind !== 0 &&
      // (Mars's too, its air shaded through earthNear — trace.wgsl bodyLiteAir, P7)
      (!bodyHasAir(nbR.kind, nbR.surface) || nbR.id === "mars" || nbR.id === "titan" || nbR.id === "venus") &&
      reliefMax(nbR.surface) > 0 &&
      near!.distance < 1.5 * near!.radius &&
      t === this.live &&
      !o.probe &&
      !s.polarization &&
      s.band === "visible" &&
      s.renderMode === "physical" &&
      this.tuneKey === 0
    );
    // (the raster's primary visibility keeps its path under the debug tunings — renderer.tune: what each part of its shading costs)
    const terrainCacheEligible = terrainRasterEligible && this.tuneKey === 0 && (this.featureKey & 512) === 0;
    const inspecting = terrainRasterEligible && s.earthTerrainRasterView !== "off";
    if (!o.probe && t === this.live) this.rasterEligibleNow = (terrainRasterEligible || bodyRasterEligible) && rasterWanted;
    // (the realtime kernel's ground march from the patch's distances: only where the device takes the texture, and in the
    // interleaved realtime frames — a still view converges on the quality kernel, which keeps the reference march)
    const hinting =
      (terrainRasterEligible || bodyRasterEligible) &&
      (s.earthTerrainRasterUse || rasterWanted) &&
      this.rasterHint &&
      (o.flags & FLAG_INTERLEAVED) !== 0;
    if (!o.probe) this.bodyRasterNow = bodyRasterEligible && hinting;
    // (the raster's primary visibility — docs/PLAN-RENDU-RASTER-AAA.md étape 1 —: the patch's pixels shaded one a pixel by
    // the material — shadeLite — after the trace, which leaves them; trace.wgsl rasterPrimary reads it)
    const rasterPrimary = hinting && rasterWanted;
    if (!o.probe) this.rasterPrimaryOn = rasterPrimary;
    // (… and its shading rate: 1 every pixel, 2 one in two, 4 one in 2 × 2 … — trace.wgsl rasterRate; "auto": the
    // governor's, by the device's measured load — adaptRasterRate)
    // (another world's ground — bodyLite —: one pixel in 4 at the sparsest; at the Earth governor's 1 in 16 its rebuilt pixels
    // shimmered round a walker on kerr-mini — PLAN-PLANETES-AAA P5)
    // (PLAN-J2 J2-7: on the Earth with its material — shadeLite shades every ground pixel whatever the rate; the rate governs only
    // shade's leftovers, none counted on J0 nor over the Gapeau (e2e j2-cover) — the rate 1, adaptRasterRate's choice there changing
    // nothing measured (the material's cost 4.4 at 16, 4.1 ms at 1); the governor kept for the bodies — bodyLite follows it, 3.7
    // against 13.9 ms on the Moon — and until the material is compiled; its lever earthRateOne retired, lot R1, 13 Nov 2026)
    // (the material run at the frame before — rasterLiteNow: the variant's key not yet this frame's here)
    const earthOne = !this.bodyRasterNow && s.earthRasterShading === "auto" && this.rasterLiteNow;
    this.rasterRate = this.bodyRasterNow ? Math.min(this.rasterRateFor(s), 4) : earthOne ? 1 : this.rasterRateFor(s);
    // (the cloud pass's bit — CLOUD_PASS_FLAG — set once it is drawn this frame: dispatchTrace, when the frame's key is whole)
    this.cloudPassDrawn = false;
    // (16 written 15: the rate's four bits — trace.wgsl rasterRate)
    // (64: the ground's albedo read at every pixel — RASTER_DETAIL, trace.wgsl rasterAlbedo —, not under the temporal upsampling,
    // whose history has no albedo beside it: only where it runs — the live image under the canvas —, the held view's refinement
    // at the full scale keeping it)
    const detail = rasterPrimary && this.rasterDetail && !this.taauWanted(t);
    // (no frame jitter under another world's raster with a walker on it: the ground's depth moving a sub-pixel each frame, the
    // astronaut composited against it shook at its feet — kerr-mini, PLAN-PLANETES-AAA P5)
    const halton = this.rasterJitter === "halton" && !(this.bodyRasterNow && this.character?.active);
    f[MOUTH_LIST_AT + 5] = rasterPrimary ? Math.min(this.rasterRate, 15) + (halton ? 16 : 0) + (detail ? RASTER_DETAIL_FLAG : 0) : 0;
    if (!o.probe) {
      this.rasterHaltonNow = rasterPrimary && halton;
      this.rasterDetailNow = detail;
    }
    // (the trees drawn as raster instances this frame: set once they are — encodeTerrainRasterVisibility)
    f[MOUTH_LIST_AT + 6] = 0;
    // Keep a stable key when a still frame starts refining; its quality kernel compiles the cache out.
    if (terrainCacheEligible) (this.featureKey |= FEATURE_TERRAIN_CACHE), (ki.terrainCache = true);
    if (hinting) (this.featureKey |= FEATURE_TERRAIN_RASTER), (ki.terrainRaster = true);
    // (the Earth-raster profile: the raster draws the near Earth — its kernels' constants fixed for the flight, tracer-kernels.ts)
    // (an image past the raster's pixel budget — a film's —: no raster ground, the whole near Earth main's: not the profile's, whose
    // main has none — NEAR_GROUND)
    const fits = t.width * t.height <= this.rasterMaxPixels;
    if (rasterPrimary && this.stableProfiles && (fits || bodyRasterEligible))
      (this.featureKey |= FEATURE_RASTER_PRIMARY), (ki.rasterPrimary = true);
    this.terrainCacheWanted = (terrainCacheEligible || inspecting || hinting) && (o.flags & FLAG_INTERLEAVED) !== 0;
    if (!o.probe) {
      this.terrainRasterRequested = inspecting || hinting;
      // (a diagnostic's own GPU work — the inspector, the cache, the hints alone —: the automatic quality held while it
      // runs; the raster pipeline is the image itself, governed as the traced one)
      this.terrainRasterDiagnostic = inspecting || (terrainCacheEligible && s.earthTerrainCache) || (hinting && !rasterPrimary);
      this.terrainRasterLevel = Number.isFinite(s.earthTerrainRasterLevel)
        ? Math.max(0, Math.min(TERRAIN_CACHE_LEVELS - 1, Math.round(s.earthTerrainRasterLevel)))
        : 0;
    }
    f[MOUTH_LIST_AT + 7] = terrainCacheEligible && this.terrainCacheWanted && s.earthTerrainCache ? 1 : 0;
    if (!o.probe) this.marsDustNow = f[PARAMS_V4.earth4 * 4 + 2]!;
    // (the storm's diffuse light in the kernel's weather code: compiled in only then)
    // (debugWeatherCode: B5's measure — the weather's code in the kernel with fair weather, earth4.z 0 —, false in play)
    if (f[PARAMS_V4.earth4 * 4 + 2]! > 0 || this.debugWeatherCode) (this.featureKey |= 1024), (ki.storm = true);
    // the regional surface's and the scenery's code in the kernel (4096, 8192): their kernel compiled ahead,
    // from the moment their data is asked for — its compile (three of a ~7 000-line kernel, seconds of the GPU
    // process) falls while they load, not in the frame they appear (E2E campaign item 5) —, and their bits
    // switched on only once it is there: until then their params stay zero, the kernel without them draws on
    const surfaceAsked = this.earthSurface.active || this.earthSurface.pending;
    // (sceneryKernelOn false — a measure lever, the iPad's GPU loss, 9 Dec 2026 —: the scenery's data loaded and sent, its kernels' bit
    // never asked for nor switched on)
    const sceneryAsked = (this.earthScenery.active || this.earthScenery.pending) && this.sceneryKernelOn;
    const ahead = this.featureKey | (surfaceAsked ? 4096 : 0) | (sceneryAsked ? 8192 : 0);
    if (!o.probe) {
      this.aheadKey = this.firstFrameDoneAt && ahead !== this.featureKey ? ahead : -1;
      if (this.aheadKey >= 0) {
        this.anticipation.ask("ahead", this.aheadKey, performance.now());
        this.traceVariant("rt", this.aheadKey);
      }
    }
    const surfaceOn = this.earthSurface.active && this.kernelReady(this.featureKey | 4096) && this.rasterReady(this.featureKey | 4096);
    if (surfaceOn) (this.featureKey |= 4096), (ki.surface = true);
    else f.fill(0, PARAMS.surface, PARAMS.surface + PARAMS_SIZE.surface);
    const sceneryOn =
      this.sceneryKernelOn &&
      this.earthScenery.active &&
      this.kernelReady(this.featureKey | 8192) &&
      this.rasterReady(this.featureKey | 8192);
    if (sceneryOn) (this.featureKey |= 8192), (ki.scenery = true);
    else f.fill(0, PARAMS.scenery, PARAMS.scenery + PARAMS_SIZE.scenery);
    // (B1: the pure key from the named inputs — any difference counted, never silent; the live keys kept with their inputs)
    if (composeKernelKey(ki) !== this.featureKey >>> 0) this.keyMismatches++;
    if (!o.probe && t === this.live) {
      const now = performance.now();
      this.keyCensus.note(this.featureKey >>> 0, ki, now);
      // (B3: the keys asked ahead — ready now? the camera's? —, their fate kept)
      this.anticipation.frame(now, this.featureKey, (k) => !!this.variants.get(k)?.rt);
      this.pumpCalibration();
      if (this.menuTodo.length) this.pumpMenu();
    }
    if (!o.probe) {
      // (held back, the settled frame waits; let through, the image changes: drawn anew once this frame is out)
      const held = (this.earthSurface.active && !surfaceOn) || (this.earthScenery.active && !sceneryOn);
      if (this.earthHeld && !held && !this.offline) queueMicrotask(() => this.invalidate());
      this.earthHeld = held;
    }
    // (the aerial perspective's table: the live view's realtime frames, a world with air near the camera and the camera
    // within its air — its pass's kernel compiled for this key; else the rays march their own air)
    this.aerialPipe = null;
    if (t === this.live && !o.probe) this.aerialWanted = false;
    if (t === this.live && !o.probe && (o.flags & FLAG_INTERLEAVED) !== 0 && this.aerialTable && near && atm) {
      const inside = Math.hypot(...near.centre) < 1 + (0.9 * 12 * atm.H) / mR;
      const pipe = this.featureKey !== FEATURES_ALL ? (this.variants.get(this.featureKey)?.air ?? null) : null;
      this.aerialWanted = inside && this.aerialOK && (this.featureKey & 128) !== 0;
      if (inside && pipe) {
        this.aerialPipe = pipe;
        u[17 * 4 + 2] = (u[17 * 4 + 2] ?? 0) | FLAG_AERIAL;
      }
    }
    this.device.queue.writeBuffer(this.paramBuf, 0, this.params);
  }

  /**
   * Radius beyond which an outgoing ray has left all emitting matter; the rest of its path is
   * handled by the analytic weak-field deflection (error O(M²/r²)).
   */
  private escapeRadius(s: Settings) {
    let r = Math.max(60, 1.5 * s.diskOuter); // (the disk thins out to 1.3 of its outer radius)
    if (s.jet) r = Math.max(r, s.jetLength * 1.05);
    if (s.hotFlow) r = Math.max(r, 1.5 * s.diskOuter);
    if (s.sun) r = Math.max(r, s.sunOrbit + s.sunRadius + 5); // rays must meet the star inside
    // a system's traced bodies, and an orbiting mouth, likewise (ours are never where 0: Gargantua's side only)
    for (const b of sceneBodies(s, 0, null, false))
      if (b.parent < 0 && b.where === 0) r = Math.max(r, Math.min(Math.hypot(...b.pos), TRACED_RADIUS) + b.radius + 5);
    if (s.wormhole && s.whOrbit) r = Math.max(r, s.whDist + mouth(s).rGlue + 5);
    return r;
  }

  /** The target holds a multi-sample estimate (progressive / offline), not a realtime frame. */
  private accumulated(t: Target) {
    if (t === this.live) return this.lastPhase !== "realtime" && this.sampleIndex >= 2;
    return (this.offline?.sampleIndex ?? 0) >= 2;
  }

  /** Tick cell size in image pixels and grid dimensions. */
  private polCells(s: Settings, t: Target) {
    const cs = Math.max(6, Math.round((s.polTickSize * t.height) / 1080));
    return { cs, gw: Math.ceil(t.width / cs), gh: Math.ceil(t.height / cs) };
  }

  private writeDisplay(s: Settings, target: Target, outW: number, outH: number, letterbox: boolean, dither: boolean, hdr = false) {
    let [sx, sy, ox, oy] = this.displayView(target, outW, outH, letterbox);
    // (the live view shaken: offset, and zoomed in as much so no edge shows)
    const [kx, ky] = this.shake;
    if (target === this.live && (kx || ky)) {
      const z = 1 + 2.2 * Math.max(Math.abs(kx), Math.abs(ky));
      ox += kx - (sx * (z - 1)) / 2;
      oy += ky - (sy * (z - 1)) / 2;
      sx *= z;
      sy *= z;
    }
    const d = new Float32Array([
      outW,
      outH,
      2 ** this.ev(s) / preExposure(this.ev(s)) / (s.band === "230GHz" ? s.radioPeak : 1),
      TONEMAPS[s.tonemap],
      s.renderMode === "physical" && !this.costViewMode ? 0 : 1,
      s.bloom,
      target.bloomLevels - 1,
      dither ? 1 : 0,
      sx,
      sy,
      ox,
      oy,
      hdr ? 1 : 0,
      Math.max(1, s.hdrPeak),
      0,
      0,
      ...(() => {
        const { cs, gw, gh } = this.polCells(s, target);
        return [s.polarization ? 1 : 0, cs, gw, gh];
      })(),
      // fraction drawn at full length: synchrotron scenes vs the thermal disk's ≤ 11.7 %
      target.width,
      target.height,
      s.hotFlow || s.jet ? Math.max(0.05, s.polFraction) : 0.117,
      s.band === "230GHz" ? 1 : 0,
      this.beamSetup(s, target)?.level ?? 0,
      this.craftDrawn(s) ? 1 : 0,
      this.dofOn(s, target) ? 1 : 0,
      // (the sharpening, RCAS — the live view and its refining; the instrument's beam left soft)
      s.sharpen,
    ]);
    // (the lens flare's strength: after the HDR peak)
    d[14] = s.lensFlare;
    d[15] = this.shadowKeep;
    this.device.queue.writeBuffer(this.displayBuf, 0, d);
    // (the eye: the night's Purkinje shift — display.wgsl eye.x —, by how dark the scene the exposure
    // adapts to is: daylight EV ~14.4, night ~16.3 — the shadows of a sunlit day stay in colour)
    // (near the Earth, by how far the eye opened over a day's — the calibrated night, Q2: none 11 stops over, ~a lit city's
    // street; whole 14 over, a full Moon's field and darker —; elsewhere by the exposure, as before)
    const scotopic = this.earthIsNear
      ? Math.min(Math.max((this.ev(s) - s.exposure - 14.4 - 11) / 3, 0), 1)
      : Math.min(Math.max((this.ev(s) - 15) / 1.2, 0), 1);
    // (the telescope's spot — a sensor's frame, not the eye's —: no Purkinje shift; its black point, the sky behind
    // the target as the frame exposes it, a little under it)
    const spot = target === this.live && this.meterSpot && this.spotSky > 0;
    // (C3 — PLAN-REGLAGES-MACHINES, D8: the shutters eased towards what load/wait-view.ts wants, 0.6 s from open to shut; the live
    // image's — stage 0 draws them where the world would be: the cockpit's glass, drawn in the scene, shows them as it shows it)
    if (target === this.live) {
      const now = performance.now();
      const dt = Math.min(0.1, Math.max(0, (now - this.shuttersAt) / 1000));
      this.shuttersAt = now;
      const d = this.shuttersTarget - this.shutters;
      this.shutters += Math.sign(d) * Math.min(Math.abs(d), dt / 0.6);
    }
    this.device.queue.writeBuffer(
      this.displayBuf,
      128,
      new Float32Array([spot ? 0 : s.purkinje * scotopic, spot ? 0.92 * this.spotSky * 2 ** this.ev(s) : 0, this.ship.plasmaOn ? 1 : 0, 0]),
    );
    // (the rain — W5, display.wgsl rainLook —: its strength, a clock [s], in the cabin (its canopy's drops),
    // the vertical field's half tangent; the drops' velocity on the camera's axes [m/s], their speed)
    const r = target === this.live ? this.rain : null;
    // (W14h — seen through: no canopy round the eye)
    const inside = !!r && !r.dust && s.ship && !this.seeThrough && (s.shipMount === "cockpit" || s.shipMount === "cabin");
    const v = r?.v ?? [0, 0, 0];
    this.device.queue.writeBuffer(
      this.displayBuf,
      144,
      new Float32Array([
        r ? Math.min(r.rain, 1.3) : 0,
        this.rainClock % 3600,
        // (z: in the cabin 1; Mars's dust, not rain, 2; snow, not rain, 4 — Q8 C8)
        (inside ? 1 : 0) + (r?.dust ? 2 : 0) + (r?.snow ? 4 : 0),
        Math.tan((s.fov * Math.PI) / 360),
        ...v,
        Math.hypot(...v),
        // (rainX: the flown craft's distance from the camera [m] — outside it, the drops beyond it hidden —,
        // the gusts, the lens wet)
        r && !inside && s.ship && this.shipPose ? Math.hypot(...shipToCamera(this.shipPose, s.shipLookYaw, s.shipLookPitch).t) : 0,
        r?.gust ?? 0,
        // (outside, the camera's lens wet: a few soft drops — PLAN-PLUIE, the owner's choice)
        r && !r.dust && !inside ? 1 : 0,
        // (inside the A320: its windows' own drops, wiped — ship.wgsl a320Wet —, not the canopy's)
        inside && s.vessel === "a320" && this.a320Deck ? 1 : 0,
      ]),
    );
    // (the F-35's heat haze — display.wgsl haze —: its exhaust's column in the image, its radii, its strength,
    // a clock)
    // (the A320's: its two engines' columns)
    const clock = (this.frameMs() / 1000) % 3600;
    for (const k of [0, 1]) {
      const hz = target === this.live && s.ship && s.heatHaze ? this.ship.hazeView(k) : null;
      this.device.queue.writeBuffer(this.displayBuf, 192 + 32 * k, new Float32Array(hz ? [...hz, clock] : [0, 0, 0, 0, 0, 0, 0, 0]));
    }
    // (the image's profile — Q6 I6, decision 32; display.wgsl cameraLook —: Camera in the game's flight views (auto) — the live
    // view, the craft flown —, Neutral elsewhere; its grain, its vignette, a clock for the grain)
    // (RV3 — an offline render's: the profile the live view had when it started, or the one it asked for (OfflineOptions.look).
    // Neutral before: the Studio's converged frames, film.still's and the promo films' traced stills came out more saturated than
    // the screen — redder, less blue —, Gargantua's disc 121/46/15 against the screen's 101/48/24, 5 Dec 2026)
    const job = this.offline && target === this.offline.target ? this.offline : null;
    const camera = job
      ? job.look
      : target === this.live &&
        s.renderMode === "physical" &&
        !this.costViewMode &&
        s.band !== "230GHz" &&
        (s.lookProfile === "camera" || (s.lookProfile === "auto" && this.flightView)) &&
        // (Q6-ISS: not the flight footage's grade on a live stream's camera — its own response below)
        !this.issViewNow;
    this.device.queue.writeBuffer(this.displayBuf, 256, new Float32Array([camera ? 1 : 0, 0.022, 0.12, clock]));
    // (Q6-ISS ISS3: the view through a live stream's camera — its response, the registry's: exposure, balance, contrast — unless
    // the image's profile is forced Neutral, a measure's)
    const isr = target === this.live && this.issViewNow && s.lookProfile !== "neutral" ? issCamera(this.issViewNow).response : undefined;
    // (display.wgsl Display.iss, issB: after lensB — 19 vec4 before them, 304 bytes)
    this.device.queue.writeBuffer(
      this.displayBuf,
      304,
      new Float32Array(isr ? [...isr.gain, 1, isr.exposure, isr.contrast, isr.saturation ?? 1, isr.noise ?? 0] : [1, 1, 1, 0, 1, 0, 1, 0]),
    );
    if (target === this.live) this.lookCamera = camera;
    // (the GoPro lens — Q6 I8, src/lens.ts —: its focal, its rectilinear part, its compression, the render's half-width tangent;
    // the band's aspect)
    const lens = target === this.live && this.lens;
    // (the canopy's scratches — Q6 I6 A2 —: the Camera profile in the cockpit, glinting where bright light comes through)
    const scratches = camera && !lens && s.ship && !this.seeThrough && s.shipMount === "cockpit" ? this.canopyScratchesScreen : 0;
    // (the day's white balance — B13 —: the Camera profile's, a day's landscape in the air; gone with the low Sun, whose gold stays)
    const white = camera ? this.dayWhite * this.shadowKeep : 0;
    this.device.queue.writeBuffer(
      this.displayBuf,
      272,
      new Float32Array(
        lens
          ? [GOPRO_F, GOPRO.theta0, GOPRO.compress, GOPRO_SRC_TAN, GOPRO.band, target.width / target.height, scratches, white]
          : [0, 0, 0, 0, 0, 0, scratches, white],
      ),
    );
  }
  /** the game's flight view now — a craft flown, the live view (main.ts): the image's profile Camera when lookProfile is auto */
  flightView = false;
  /** (Q6-ISS ISS3) the live stream's camera the view looks through (main.ts issCameraView; null: none): its response drawn */
  issViewNow: IssCameraId | null = null;
  /** the GoPro lens in use (main.ts): the display bends the live image (display.wgsl lensUv) */
  lens = false;
  /** the live image's profile is Camera (writeDisplay): the meter breathes (readMeter) */
  private lookCamera = false;
  /** the canopy's scratches' strength (decision 40: off by default until a photoreal version passes Sam's gate): on the glass itself
   *  — ship.wgsl canopyScratchLight, the Camera profile's cockpit view —; and the first, screen-fixed try (display.wgsl
   *  canopyScratches, Q6t), kept for comparison */
  canopyScratches = 0;
  canopyScratchesScreen = 0;

  /** the rain round the camera (main.ts, from the controller's rainView): its strength and the drops'
   *  velocity on the camera's axes [m/s]; null: none */
  rain: { rain: number; v: [number, number, number]; dust?: boolean; gust?: number; snow?: boolean } | null = null;
  /** the rain's clock [s] (main.ts): the frames' time while the time runs — paused, held: the drops stand
   *  still in the air and on the glass */
  rainClock = 0;
  private rainDrawn = -1;

  /**
   * The Earth's runways within 150 km of the camera (at most 4, nearest first) for the tracer: each its
   * threshold's geodetic direction and length, its landing direction and half width, its right, and the
   * camera from its threshold in physical body-fixed metres — c is in squashed radii. Their tangents
   * projected, the threshold's height drops out. Each landed into the weather's wind (W4: its lights and
   * PAPI at that end — across.w 1: the far one); [0].yzw the wind at 10 m at the nearest, blowing towards
   * [m/s, the Earth's axes] — the windsocks'.
   */
  private nearRunways(c: Vec3, s: Settings, time: number): Float32Array {
    // (the world's runways about the eye brought in — src/world/runways3d.ts, PLAN-RADAR-AAA RD13 —: graded, drawn;
    // the scenery kept off them)
    {
      const g = cartToGeodetic(WGS84_A, WGS84_F, [c[0] * WGS84_A, c[1] * WGS84_A, c[2] * (1 - WGS84_F) * WGS84_A]);
      if (worldRunwaysUpdate((g.lat * 180) / Math.PI, (g.lon * 180) / Math.PI, this.frameMs())) {
        const runways = new Set(EARTH_RUNWAYS);
        const changed = [
          ...[...runways].filter((runway) => !this.trafficRunwayFrames.has(runway)),
          ...[...this.trafficRunwayFrames].filter((runway) => !runways.has(runway)),
        ];
        this.trafficRunwayFrames = runways;
        if (changed.length) {
          this.earthScenery.trafficRunwaysChanged(changed);
          this.streetFar?.trafficRunwaysChanged(changed);
        }
        this.keepSceneryOff();
        this.invalidate();
      }
      // (a visit's own ground come or gone: SOHO's pad)
      if (visitGroundNow() !== this.visitGroundSeen) {
        const was = this.visitGroundSeen;
        this.visitGroundSeen = visitGroundNow();
        const f = this.visitGroundSeen ?? was;
        this.keepSceneryOff();
        if (f) {
          this.earthScenery.trafficRunwaysChanged([f]);
          this.streetFar?.trafficRunwaysChanged([f]);
        }
        this.invalidate();
      }
    }
    const out = new Float32Array(RUNWAY_VEC4S * 4);
    const near = gradedGrounds()
      .map((r) => {
        const d: Vec3 = [c[0] * WGS84_A - r.origin[0], c[1] * WGS84_A - r.origin[1], c[2] * (1 - WGS84_F) * WGS84_A - r.origin[2]];
        return { r, d, dist: Math.hypot(...d) };
      })
      // (a launch pad's levelled ground: within 15 km — one of the four places kept for the runways beyond)
      .filter((x) => x.dist < (x.r.flags & PAD_FLAG ? 15e3 : 150e3))
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 4);
    out[0] = near.length;
    const days = daysOf(time);
    near.forEach(({ r, d }, k) => {
      const rev = landingEnd(r.site, s, days, this.weatherReal).reverse ? 1 : 0;
      // (w: the runway's level [m] — its airfield graded to it (sites.ts runwayGrade), the windsocks' and the
      // buildings' feet)
      // (its across's w: the landing end and its flags — trace.wgsl runwayFlags)
      // (its ends with approach lights — an ILS there: src/world/approach-lights.ts alsEnds, the structures' own —: 64 its le end, 128
      // its far one; trace.wgsl runwayLights lights the landing end's only where it has them)
      const als = r.world ? alsEnds([r], ilsAt).reduce((m, e) => m | (e.end === 0 ? 64 : 128), 0) : 0;
      out.set([...r.p, r.len, ...r.along, r.halfWidth, ...r.across, rev | (r.flags & ~1) | als, ...d, r.elev], 4 + 16 * k);
    });
    if (near.length) {
      const st = near[0]!.r.site;
      const w = weatherAt(s, st, days, this.weatherReal);
      const to = ((windFromAt(w, st, days) + 180) * Math.PI) / 180;
      const p = near[0]!.r.p;
      const eh = Math.hypot(p[0], p[1]) || 1;
      const east = [-p[1] / eh, p[0] / eh, 0];
      const north = [-p[2] * east[1]!, p[2] * east[0]!, p[0] * east[1]! - p[1] * east[0]!];
      out.set(
        [0, 1, 2].map((i) => w.wind.u10 * (east[i]! * Math.sin(to) + north[i]! * Math.cos(to))),
        1,
      );
      // (the lights' clock — their flashes, wall time — and the visibility there: under 3 km, fully up by day;
      // the published ends' designations, by twos, 37 to a place — A2)
      const des = [0, 1, 2, 3].map((k) => {
        const site = near[k]?.r.site;
        if (!site || site.rwy === undefined) return 0;
        // (the published number's digits — its letter, L/C/R, not painted —, else the heading's tens)
        const n = Number.parseInt(site.des?.[0] ?? "", 10);
        return Number.isFinite(n) && n > 0 && n <= 36 ? n : Math.round(site.rwy / 10) % 36 || 36;
      });
      out.set(
        [
          (this.frameMs() / 1000) % 600,
          1 - Math.min(Math.max((w.visibility - 3000) / 5000, 0), 1),
          des[0]! + 37 * des[1]!,
          des[2]! + 37 * des[3]!,
        ],
        17 * 4,
      );
    }
    // (the flashing lights' clock, runways near or not: the wind turbines' and pylons' obstruction lights too — Q8 D1)
    if (!near.length) out[17 * 4] = (this.frameMs() / 1000) % 600;
    return out;
  }

  private dofOn(s: Settings, t: Target) {
    if (this.costViewMode) return false;
    if (!s.dof || s.dofAperture <= 0) return false;
    this.ensureDof(t);
    return true;
  }

  private writeResolve(t: Target, s: Settings) {
    const view = s.polarization && s.polView === "intensity" ? 1 << 8 : 0;
    // x: block | view << 8 | image width << 16
    const r =
      t === this.live
        ? // (never past this frame's own samples: the scene invalidated between its trace and here — a cut's exposure, tiles landing —,
          // they are still this camera's. All taken as stale, the occlusion depth kept the view's before: after a cut, a launch tower
          // half hidden for an image by the ground that had stood there — 27 Dec 2026)
          // (y: this frame's stamp in the offset's high bits — a disc's old pixels told from its own: post.wgsl resolve)
          [
            this.lastBlock | view | (t.width << 16),
            this.lastOffset[0]! | ((this.frameStamp & 0xffffff) << 8),
            this.lastOffset[1]!,
            Math.min(this.validFrom, this.frameStamp),
          ]
        : [1 | view | (t.width << 16), 0, 0, 0];
    this.device.queue.writeBuffer(t.resolveBuf, 0, new Uint32Array(r));
    // (the cost view shown as it is: its heat map neither exposed nor tone-mapped — the display's bypass)
    // (y: the raster's shading rate — post.wgsl resolve and temporal: its wider reconstruction at 1 in 8 or 16)
    this.device.queue.writeBuffer(
      t.resolveBuf,
      16,
      // (z: the ground's albedo at every pixel — RASTER_DETAIL: the stale pixels rebuilt with their own)
      new Float32Array([
        this.costViewMode ? 1 : preExposure(this.ev(s)),
        this.rasterPrimaryOn ? this.rasterRate : 0,
        this.rasterDetailNow && !this.costViewMode ? 1 : 0,
        // (w: the horizon's fixes — docs/progress/HORIZON-FLICKER.md: 1 the raster's ground never rebuilt from the tracer's
        // samples, 2 its history longer where it barely moves; switches for comparisons)
        // (4: a raster's marks in the image this frame — the ground's, a world's —)
        (this.horizonKeep ? 1 : 0) + (this.horizonFarAlpha ? 2 : 0) + (this.rasterPrimaryOn || this.bodyRasterNow ? 4 : 0),
      ]),
    );
    // (the sky's discs' rectangles drawn this frame: post.wgsl nearDisc)
    this.device.queue.writeBuffer(t.resolveBuf, 32, t === this.live ? this.discBoxes : new Uint32Array(8));
    if (s.polarization) {
      const { cs, gw, gh } = this.polCells(s, t);
      this.device.queue.writeBuffer(t.polGridBuf, 0, new Uint32Array([cs, gw, gh, t.width]));
    }
  }

  /**
   * Mars's dust storm (PLAN-METEO W6; trace.wgsl setAir: earth4.z), 0 … 1: the weather's dust at the camera's
   * place when Mars is the body near it; else the Dust preset's, for all of Mars (a global storm) — a draw's
   * regional storms seen only from near.
   */
  private marsDustNow = 0;
  private marsDust(s: Settings, near: ReturnType<typeof localPatch>, bodies: GpuBody[], time: number): number {
    if (s.weather === "fair") return 0;
    if (near && bodies[near.index]?.id === "mars") {
      const g = patchGeodetic(near, flatteningOf("mars"));
      return weatherAt(s, { body: "mars", lat: (g.lat * 180) / Math.PI, lon: (g.lon * 180) / Math.PI }, daysOf(time), this.weatherReal)
        .dust;
    }
    return s.weather === "dust" ? 1 : 0;
  }

  /** the weather's clouds' drift with the wind [m, the Earth's axes] and the clock it was last moved at [s] */
  private wxDrift: [number, number, number] = [0, 0, 0];
  /** a storm's lightning about the camera (system/lightning.ts; N5): its flashes, the thunder's (main.ts drains them) */
  readonly lightning = new Lightning();
  /** the ground's wetness, accumulated in the rain and dried after it (N5), and the clock it was last stepped at */
  private wetness = 0;
  private wetAt = Number.NaN;
  /** the valleys' floor about the camera [m] (the fog's — N5: a valley fog), and where it was found */
  private fogFloor: { lat: number; lon: number; h: number } | null = null;
  private wxDriftAt = Number.NaN;
  /** while a recording is filmed (RV7, studio/rec-session.ts): the clouds' drift and the ground's wetness as they were at its frame,
   *  drawn as they are — the film's clouds the game's, whatever the scene's time did between its frames —; null: moved by the time */
  wxHeld: { drift: [number, number, number]; wet: number } | null = null;
  /** the weather's clocks as drawn last (a recording keeps them each frame) */
  weatherClocks(): { drift: [number, number, number]; wet: number; rain: number } {
    return { drift: [...this.wxDrift], wet: this.wetness, rain: this.rainClock };
  }

  /**
   * The weather near the camera (trace.wgsl: Params.wx; PLAN-METEO W3), under 30 km over the Earth (its
   * weight from 1 at 15 km to 0 at 30): weather.ts's state at the camera's place — the haze beyond the air's
   * own (Koschmieder: 3.912 / visibility), the fog and its top, the layers above the sea (the ground's height
   * there added), each with its optical thickness (~25 per 1.5 km: a storm's tower ~150) — and the clouds'
   * drift with the wind at their height (~2.5 × its 10 m speed), moved on with the clock. None (0): the fair
   * weather, its image as before — the Earth's own clouds and air.
   */
  /**
   * A giant's lightning for the tracer (PLAN-GEANTES-VOLUME V1): system/giant-clouds.ts giantFlashes — the shader's own search
   * before, the same in every pixel — at the camera c (the body's squashed axes [radii]), rm its metres a radius, tc the
   * scene's clock [s modulo 4 096]: the brightest flash, its place [squashed radii] and light, for P.wx[6]; null: none, or the
   * camera too high for the clouds' volume (trace.wgsl giantInsideOn: within GI_FAR of the top deck). Kept for the frame's
   * other passes (the probes).
   */
  /** a giant's map's luminance for the CPU's twin (PLAN-GEANTES-VOLUME V8: the storms where the map is white — the tracer
   *  reads its mapHi at level 1, 1 024 × 512), loaded once near it */
  private giantLumLoading = new Set<string>();
  private loadGiantMapLuminance(id: "jupiter" | "saturn") {
    if (this.giantLumLoading.has(id)) return;
    this.giantLumLoading.add(id);
    void (async () => {
      try {
        const blob = await (await fetch(planetMapUrl(id))).blob();
        const bmp = await createImageBitmap(blob, {
          colorSpaceConversion: "none",
          premultiplyAlpha: "none",
          resizeWidth: 1024,
          resizeHeight: 512,
          resizeQuality: "high",
        });
        const cv = new OffscreenCanvas(1024, 512);
        // (only read back: a software canvas, no wait on the GPU process — planet-maps.ts ringTexture)
        const ctx = cv.getContext("2d", { willReadFrequently: true })!;
        ctx.drawImage(bmp, 0, 0);
        const px = ctx.getImageData(0, 0, 1024, 512).data;
        const lin = (c: number) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
        const lum = new Float32Array(1024 * 512);
        for (let i = 0; i < lum.length; i++)
          lum[i] = 0.2126 * lin(px[4 * i]!) + 0.7152 * lin(px[4 * i + 1]!) + 0.0722 * lin(px[4 * i + 2]!);
        setGiantMapLuminance(id, 1024, 512, lum);
      } catch (e) {
        console.warn(`giant storms: ${id}'s map not read`, e);
      }
    })();
  }
  /** the giant's map read for the twin's storms (V8) */
  giantStormMapReady(id: "jupiter" | "saturn") {
    return giantMapLuminanceLoaded(id);
  }
  /** the flashes the twin finds at the clock tc [s] — the camera's and the clock's of this frame (the e2e's: giant-lightning) */
  giantFlashesAt(tc: number) {
    const n = this.nearCamera;
    if (!n || (n.id !== "jupiter" && n.id !== "saturn")) return [];
    return giantFlashes(n.id === "jupiter" ? 4 : 5, n.c, n.mR, tc, { tS: n.flow.tS + (tc - n.tc), rate: 0 });
  }
  private giantFlashKey = "";
  private giantFlashKept: number[] | null = null;
  private giantFlashNow(m: 4 | 5, c: Vec3, rm: number, tc: number, flow: GiantFlowClock): number[] | null {
    if ((Math.hypot(...c) - 1) * rm > giantTop(m === 4 ? "jupiter" : "saturn") + 450e3) return null;
    this.loadGiantMapLuminance(m === 4 ? "jupiter" : "saturn");
    const key = `${m} ${tc} ${c.join(" ")} ${flow.tS} ${flow.rate}`;
    if (key === this.giantFlashKey) return this.giantFlashKept;
    this.giantFlashKey = key;
    let best: GiantFlash | null = null;
    for (const f of giantFlashes(m, c, rm, tc, flow)) if (!best || f.light > best.light) best = f;
    return (this.giantFlashKept = best ? [...best.pos, best.light] : null);
  }

  /** (Q5 C5) the weather grid in the tracer's table: its centre and step, its header (on, the layers' classes), its points —
   *  written when they change; null place: the header off (the layers' own cover everywhere) */
  private writeWeatherGrid(
    place: { lat: number; lon: number; ms: number } | null,
    classes: number[],
    style: ReturnType<typeof cloudStyle>,
    high = -1,
  ) {
    const g = place && this.weatherGridEnabled ? this.weatherGrid.peek(place.lat, place.lon, place.ms) : null;
    // (Q5 C7: the cirrus's — the model's high cover at the camera, and whether a layer draws the high clouds already)
    const hasHigh = classes.includes(2) ? 1 : 0;
    const grid = g ? `${g.centre.lat},${g.centre.lon},${classes.join()}` : "off";
    const key = `${grid}|${high.toFixed(3)},${hasHigh},${style.form},${style.detail}`;
    if (key === this.weatherGridKey && sameWeatherSamples(this.weatherSamples, g?.v)) return;
    this.weatherSamples = g?.v;
    const f = new Float32Array(WXGRID_VEC4S * 4);
    f.set([high, hasHigh, style.form, style.detail], (WXGRID_VEC4S - 1) * 4);
    if (g) {
      const q = bodyFixedOf("earth", g.centre.lat, g.centre.lon, 0);
      const sq = [q[0], q[1], q[2] / (1 - WGS84_F)];
      const l = Math.hypot(sq[0]!, sq[1]!, sq[2]!);
      f.set([sq[0]! / l, sq[1]! / l, sq[2]! / l, WXGRID_STEP / EARTH_RM], 0);
      f.set([1, ...classes], 4);
      f.set(g.v, 8);
    }
    this.weatherGridKey = key;
    this.weatherGridOn = !!g;
    this.device.queue.writeBuffer(this.bodyBuf, TABLE_WXGRID * 16, f);
  }
  /** (R4, contract C0-3) the ground's lift by the air drawn — the tracer's march, the rasters' projection, the points read back
   *  (decision 15: R4a and R4b together) —; on since Sam's decision 42 (5 Nov 2026), its ~+1 ms on an M1 accepted */
  /** (25 Nov 2026; 26 Nov: in the decode worker, whatever arrives first — earthTiles.streetLevelOn, streetLevelStats()) the streets laid
   *  on the national relief's tiles (off: the tiles fetched after kept as surveyed — a comparison) */
  get streetLevelOn() {
    return this.earthTiles.streetLevelOn;
  }
  set streetLevelOn(on: boolean) {
    this.earthTiles.streetLevelOn = on;
  }
  /** the relief's pixels and tiles the streets levelled so far, the tiles levelled again at a cell's arrival */
  get streetLevelled() {
    return this.earthTiles.streetLevelStats().moved;
  }
  get streetLevelTiles() {
    return this.earthTiles.streetLevelStats().tiles;
  }
  get streetRelevelled() {
    return this.earthTiles.streetLevelStats().relevelled;
  }
  /** the levelling's time [ms] — in the decode worker since 25 Nov 2026 —: total, longest tile, tiles */
  get streetLevelCpu() {
    return this.earthTiles.streetLevelCpu;
  }
  readonly streetLevelWhere = "worker";
  /** (a diagnosis) the street cell holding a place: there or not, complete, and its roads within `m` metres — whether the levelling
   *  takes each (street-level.ts roadsAbout) */
  async streetLevelProbe(lat: number, lon: number, m = 30) {
    const c = cellOf(lat, lon);
    if (typeof caches === "undefined") return { cell: [c.x, c.y], present: false, complete: false, roads: [] };
    const res = await (await caches.open(STREET_CACHE)).match(streetCacheUrl(location.origin, c.x, c.y));
    if (!res) return { cell: [c.x, c.y], present: false, complete: false, roads: [] };
    const buf = await res.arrayBuffer();
    return {
      cell: [c.x, c.y],
      present: true,
      complete: streetCellComplete(buf),
      roads: roadsAbout(buf, lat, lon, m),
      tile: this.earthTiles.streetLevelAt(lat, lon),
    };
  }
  private streetCellUnlisten: (() => void) | null = null;
  /** a z 15 street cell's bytes cached (complete) and its building cell's — null while it is not there; the last 64 present kept */
  private streetCellBytes = new Map<string, Promise<{ street: ArrayBuffer; buildings: ArrayBuffer | null } | null>>();
  private streetCellRead(x: number, y: number): Promise<{ street: ArrayBuffer; buildings: ArrayBuffer | null } | null> {
    const key = `${x}/${y}`;
    let p = this.streetCellBytes.get(key);
    if (!p) {
      p = (async () => {
        if (typeof caches === "undefined") return null;
        const res = await (await caches.open(STREET_CACHE)).match(streetCacheUrl(location.origin, x, y));
        if (!res) return null;
        const street = await res.arrayBuffer();
        if (!streetCellComplete(street)) return null;
        const b = await (await caches.open(CELL_CACHE)).match(cellCacheUrl(location.origin, x, y));
        return { street, buildings: b ? await b.arrayBuffer() : null };
      })().catch(() => null);
      // (a missing cell not kept: the streets' pool may hand it soon)
      void p.then((r) => {
        if (!r) this.streetCellBytes.delete(key);
      });
      this.streetCellBytes.set(key, p);
      if (this.streetCellBytes.size > 64) this.streetCellBytes.delete(this.streetCellBytes.keys().next().value!);
    }
    return p;
  }
  liftOn = true;
  /** the lift table in the tracer's table: the eye's height it was made for [m over the sea], "" none */
  liftNow = "";
  private refrData: Float32Array | null = null;
  private liftData: Float32Array | null = null;
  private sceneryLiftNow: Float32Array | null = null;
  /** (R4b) the scenery's lift (its trees, buildings, bridges within tens of km): (c2 + c3 d) d² least-squares fitted to the
   *  table over 4–60 km at the ground's height under the eye — the same numbers to centimetres (the projection's budget a pixel) */
  private sceneryLift(hE: number) {
    const t = this.liftData;
    if (!t) return;
    const hP = Math.max(hE - Math.max(this.liveEyeHM, 0), 0);
    const [c2, c3] = liftPolynomial(t, hP);
    const c = new Float32Array([c2, c3, LIFT_FADE, 1]);
    this.sceneryLiftNow = c;
    this.sceneryRaster?.lift.set(c);
    // (and the tracer's scenery — its trees and buildings tested along the ray — the same numbers: the table's second vec4)
    this.device.queue.writeBuffer(this.bodyBuf, (TABLE_LIFT + 1) * 16, c);
  }
  private liftWorker: Worker | null = null;
  private liftAsked: { hE: number; key: string; id: number } | null = null;
  private liftBusy = false;
  /** the lift table for the eye at hE [m over the sea] (system/refraction-lift.ts, in the tables' worker): asked again when the
   *  eye moves by 2 m or 3 % of its height, or the air's tables change; one at a time */
  private updateLift(hE: number | null) {
    const on = this.liftOn && hE !== null && !!this.refrData && !!this.refrPublished;
    if (!on) {
      if (this.liftNow) {
        this.device.queue.writeBuffer(this.bodyBuf, TABLE_LIFT * 16, new Float32Array(4));
        this.liftNow = "";
        this.liftData = null;
        if (this.sceneryRaster) this.sceneryRaster.lift.fill(0);
      }
      this.liftAsked = null;
      return;
    }
    const h = Math.max(hE, 0);
    const a = this.liftAsked;
    if (a && a.key === this.refrPublished && Math.abs(a.hE - h) < Math.max(2, 0.03 * h)) return;
    if (this.liftBusy) return;
    this.liftWorker ??= new Worker(new URL("mirage-worker.js", location.href), { type: "module" });
    const id = (a?.id ?? 0) + 1;
    this.liftAsked = { hE: h, key: this.refrPublished, id };
    this.liftBusy = true;
    this.liftWorker.onmessage = (e: MessageEvent<{ id: number; f: Float32Array }>) => {
      this.liftBusy = false;
      if (e.data.id !== this.liftAsked?.id || !this.liftOn) return;
      this.device.queue.writeBuffer(this.bodyBuf, TABLE_LIFT * 16, e.data.f as Float32Array<ArrayBuffer>);
      this.liftNow = `${this.liftAsked.hE.toFixed(1)}`;
      this.liftData = e.data.f;
      this.sceneryLift(this.liftAsked.hE);
      this.onAssets?.();
    };
    this.liftWorker.postMessage({ id, lift: this.refrData!.slice(), hE: h });
  }
  /** (R5) the near body's own air bending its limb from orbit — Venus's, Titan's (system/refraction-planets.ts): on with the
   *  refraction; the table in the tracer's (TABLE_PREFR) — its body, "" none */
  prefrOn = true;
  prefrNow = "";
  private prefrWorker: Worker | null = null;
  private prefrAsked = "";
  private updatePlanetRefraction(id: string | null, index: number, refraction: boolean) {
    const want = this.prefrOn && refraction && (id === "venus" || id === "titan") ? `${id}#${index}` : "";
    if (want === this.prefrAsked) return;
    this.prefrAsked = want;
    if (!want) {
      if (this.prefrNow) this.device.queue.writeBuffer(this.bodyBuf, TABLE_PREFR * 16, new Float32Array(4));
      this.prefrNow = "";
      return;
    }
    this.prefrWorker ??= new Worker(new URL("mirage-worker.js", location.href), { type: "module" });
    this.prefrWorker.onmessage = (e: MessageEvent<{ id: number; f: Float32Array }>) => {
      if (this.prefrAsked !== want) return;
      this.device.queue.writeBuffer(this.bodyBuf, TABLE_PREFR * 16, e.data.f as Float32Array<ArrayBuffer>);
      this.prefrNow = id!;
      this.onAssets?.();
    };
    this.prefrWorker.postMessage({ id: 1, planet: id, index });
  }
  /** (R6a-ciel) the forced profile of the air near the sea the mirages come from — illustrative, never an observation —
   *  (system/mirage.ts; "off": none, the layered model's refraction alone) */
  mirageProfile: MirageKind | "off" = "off";
  /** the mirages' tables in the tracer's table: their profile and eye's height [m], "" none */
  mirageNow = "";
  /** (an A/B's) the mirage's band read in one colour, green's, as the plain air's dispersion is (Edlén's ratios) — not each
   *  colour's own table */
  mirageOneColour = false;
  private mirageHead: Float32Array<ArrayBuffer> | null = null;
  private mirageHeadOne = false;
  private mirageWorker: Worker | null = null;
  private mirageAsked: { kind: string; h0: number; id: number; strength: number } | null = null;
  /** (R6b) the mirage the real weather makes plausible here (system/refraction-weather.ts): its guess, "" none */
  mirageGuess: MirageGuess | null = null;
  private updateMirage(s: Settings, h0: number, place?: { lat: number; lon: number; ms: number }) {
    // (the setting — the player's, TARS's —; mirageProfile, a test's, over it; "weather": the real weather's plausible one)
    let kind: MirageKind | "off" = this.mirageProfile !== "off" ? this.mirageProfile : s.mirage === "weather" ? "off" : (s.mirage ?? "off");
    let strength = 1;
    this.mirageGuess = null;
    if (this.mirageProfile === "off" && s.mirage === "weather") {
      const m = s.weather === "real" ? this.weatherReal?.model : undefined;
      if (m && place) {
        const sst = this.marine.peek(place.lat, place.lon, place.ms)?.sst;
        const g = mirageFromWeather({ t2m: m.T, sst: sst ?? null, t950: m.t950 ?? null, wind: m.u10 ?? 0 });
        this.mirageGuess = g;
        // (its strength to a tenth: the tables not asked again for its every flicker)
        if (g.kind !== "standard") {
          kind = g.kind;
          strength = Math.round(g.strength * 10) / 10;
        }
      }
    }
    if (kind === "off") {
      if (this.mirageNow) {
        this.device.queue.writeBuffer(this.bodyBuf, TABLE_MIR * 16, new Float32Array(4));
        this.mirageNow = "";
        this.mirageHead = null;
      }
      return;
    }
    // (the A/B's switch: the table's head, 1 each colour, 2 one colour)
    if (this.mirageHead && this.mirageHeadOne !== this.mirageOneColour) {
      this.mirageHeadOne = this.mirageOneColour;
      this.mirageHead[0] = this.mirageOneColour ? 2 : 1;
      this.device.queue.writeBuffer(this.bodyBuf, TABLE_MIR * 16, this.mirageHead);
    }
    const h = Math.max(h0, 1);
    const a = this.mirageAsked;
    // (asked again when the profile changes or the eye moves by 2 m or a tenth of its height; one at a time)
    if (a && a.kind === kind && a.strength === strength && Math.abs(a.h0 - h) < Math.max(2, 0.1 * h)) return;
    if (a && this.mirageBusy) return;
    this.mirageWorker ??= new Worker(new URL("mirage-worker.js", location.href), { type: "module" });
    const id = (a?.id ?? 0) + 1;
    this.mirageAsked = { kind, h0: h, id, strength };
    this.mirageBusy = true;
    this.mirageWorker.onmessage = (e: MessageEvent<{ id: number; f: Float32Array }>) => {
      this.mirageBusy = false;
      if (e.data.id !== this.mirageAsked?.id || this.mirageAsked.kind === "off") return;
      const f = e.data.f as Float32Array<ArrayBuffer>;
      f[0] = this.mirageOneColour ? 2 : 1;
      this.mirageHead = f.slice(0, 4);
      this.mirageHeadOne = this.mirageOneColour;
      this.device.queue.writeBuffer(this.bodyBuf, TABLE_MIR * 16, f);
      this.mirageNow = `${this.mirageAsked.kind}@${this.mirageAsked.h0.toFixed(1)}`;
      this.onAssets?.();
    };
    this.mirageWorker.postMessage({ id, kind, state: this.airState(s), h0: h, strength });
  }
  private mirageBusy = false;
  private weatherGrid = new WeatherGridFeed();
  private weatherGridKey = "";
  private weatherSamples?: Float32Array;
  /** (Q5 C5) the weather grid in use (the real weather's model about the camera), and its switch (a measure's A/B) */
  weatherGridOn = false;
  weatherGridEnabled = true;

  /** Lot 5: Evaluates Earth's full weather system (presets + sliders) on Edmunds for volumetric 3D clouds, rain & fog. */
  private edmundsWeatherParams(
    near: NonNullable<ReturnType<typeof localPatch>>,
    time: number,
    tSec: number,
    s: Settings,
    live: boolean,
  ): Float32Array {
    const out = new Float32Array(WX_VEC4S * 4);
    const mR = near.radius * 1476.625 * s.massSolar;
    const cb = bodyEye(near).map((x) => x * mR) as Vec3;
    const r = Math.hypot(cb[0], cb[1], cb[2]) || mR;
    const altKm = Math.max((r - mR) / 1000, 0);
    if (live) this.edmundsWx = null;
    if (!(altKm < 32)) return out;
    const up: Vec3 = [cb[0] / r, cb[1] / r, cb[2] / r];
    const lat = (Math.asin(Math.max(-1, Math.min(1, up[2]))) * 180) / Math.PI;
    const lon = (Math.atan2(up[1], up[0]) * 180) / Math.PI;
    const effSettings = s.weather === "real" ? { ...s, weather: "cloudy" as const } : s;
    const w = weatherHere(effSettings, { body: "earth", lat, lon }, daysOf(time), this.weatherReal, frameNow() / 1000);
    const ground = edmundsSample(up, mR, 8).h;
    const g = weatherGpu(w, ground, altKm, ground);
    out.set(g.params, 0);
    if (live) {
      const dt = tSec - this.wxDriftAt;
      this.wxDriftAt = tSec;
      if (dt > 0 && dt < 600) {
        const to = (windFromAt(w, { lat, lon }, daysOf(time)) * Math.PI) / 180 + Math.PI;
        const eh = Math.hypot(up[0], up[1]) || 1;
        const east = [-up[1] / eh, up[0] / eh, 0];
        const north = [-up[2] * east[1]!, up[2] * east[0]!, up[0] * east[1]! - up[1] * east[0]!];
        const speed = 2.5 * Math.max(w.wind.u10, 1.5);
        const v = speed * dt;
        this.wxDrift = this.wxDrift.map((d, i) => {
          const x = d + v * (east[i]! * Math.sin(to) + north[i]! * Math.cos(to));
          return x - Math.floor(x / WX_DRIFT_PERIOD) * WX_DRIFT_PERIOD;
        }) as [number, number, number];
      }
      this.edmundsWx = { wx: new Float32Array(g.params), rain: w.rain, wind: Math.max(w.wind.u10, 1), drift: [...this.wxDrift], altKm };
    }
    out.set([ground, ...this.wxDrift], 16);
    if (w.rain > 0) out.set([Math.min(1, w.rain * 1.4), w.rain, this.rainClock % 3600, 0], 20);
    return out;
  }

  private weatherParams(
    surface: ReturnType<typeof patchGeodetic> | null,
    altKm: number,
    time: number,
    tSec: number,
    s: Settings,
    live: boolean,
  ): Float32Array {
    const out = new Float32Array(WX_VEC4S * 4);
    if (live) this.wxLight = 1;
    // (R4: the eye's height over the sea, its lift table — from orbit too)
    // (none with the refraction off: the ground drawn where it is, as the sky)
    if (live) this.updateLift(surface && s.refraction ? altKm * 1000 - geoidN(surface.lat, surface.lon) : null);
    if (!surface || !this.earthMaps.tier) return out;
    if (!(altKm < 30)) {
      // The map's volume still contributes between 30 and 35 km, including
      // on a first descent with no previous local forecast.
      if (live && altKm < 35) this.writeWeatherGrid(null, [], cloudStyle(s));
      return out;
    }
    const lat = (surface.lat * 180) / Math.PI,
      lon = (surface.lon * 180) / Math.PI;
    // (R6a-ciel: the eye's height over the sea — the geoid's —, its mirages' tables)
    if (live) this.updateMirage(s, altKm * 1000 - geoidN(surface.lat, surface.lon), { lat, lon, ms: utcOf(time) });
    // (the real weather's arrival faded in, on the flight's clock — frameclock.ts, the same as the flight's; weather.ts weatherHere, PLAN-J6 J6-2)
    const w = weatherHere(s, { body: "earth", lat, lon }, daysOf(time), this.weatherReal, frameNow() / 1000);
    if (w.layers.length === 0 && w.fogTop <= 0 && w.visibility >= 30e3 && !w.rain) {
      // Clear any previous forecast and keep the planetary volume's style
      // current even in fair weather. The unchanged grid skips the GPU upload.
      if (live) this.writeWeatherGrid(null, [], cloudStyle(s));
      return out;
    }
    // (the sea's surface at the geoid: the ground never under it)
    const ground = Math.max(groundRelief("earth", bodyFixedOf("earth", lat, lon, 0)), geoidN(surface.lat, surface.lon) + seaTide());
    // (a fog's valleys' floor: the relief's lowest on rings 2–18 km about the camera, found again every 2 km)
    if (
      w.fogTop > 0 &&
      (!this.fogFloor || Math.hypot(this.fogFloor.lat - lat, (this.fogFloor.lon - lon) * Math.cos((lat * Math.PI) / 180)) > 0.02)
    ) {
      let h = ground;
      for (const km of [2, 5, 10, 18])
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * 2 * Math.PI;
          const la = lat + (km / 111.2) * Math.cos(a),
            lo = lon + ((km / 111.2) * Math.sin(a)) / Math.max(Math.cos((lat * Math.PI) / 180), 0.1);
          h = Math.min(
            h,
            Math.max(
              groundRelief("earth", bodyFixedOf("earth", la, lo, 0)),
              geoidN((la * Math.PI) / 180, (lo * Math.PI) / 180) + seaTide(),
            ),
          );
        }
      this.fogFloor = { lat, lon, h };
    }
    const g = weatherGpu(w, ground, altKm, w.fogTop > 0 && this.fogFloor ? this.fogFloor.h : ground);
    // (Q5 C5: the real weather's model on a grid about the camera — the layers' cover where each point is)
    if (live)
      this.writeWeatherGrid(
        s.weather === "real" && w.source === "model" ? { lat, lon, ms: utcOf(time) } : null,
        g.classes,
        cloudStyle(s),
        s.weather === "real" && w.source === "model" && w.model ? w.model.high : -1,
      );
    if (live) this.wxLight = g.light;
    out.set(g.params, 0);
    // the drift: the wind at the clouds' height, blowing from `from` — on the place's east and north
    if (live && this.wxHeld) {
      this.wxDrift = [...this.wxHeld.drift];
      this.wxDriftAt = Number.NaN;
    } else if (live) {
      const dt = tSec - this.wxDriftAt;
      this.wxDriftAt = tSec;
      if (dt > 0 && dt < 600) {
        const to = (windFromAt(w, { lat, lon }, daysOf(time)) * Math.PI) / 180 + Math.PI;
        const n = surface.normal;
        const eh = Math.hypot(n[0], n[1]) || 1;
        const east = [-n[1] / eh, n[0] / eh, 0];
        const north = [-n[2] * east[1]!, n[2] * east[0]!, n[0] * east[1]! - n[1] * east[0]!];
        const speed = s.weather === "custom" ? 2.5 * w.wind.u10 + w.wind.shear : 2.5 * Math.max(w.wind.u10, 1);
        const v = speed * dt;
        this.wxDrift = this.wxDrift.map((d, i) => {
          const x = d + v * (east[i]! * Math.sin(to) + north[i]! * Math.cos(to));
          return x - Math.floor(x / WX_DRIFT_PERIOD) * WX_DRIFT_PERIOD;
        }) as [number, number, number];
      }
    }
    out.set([ground, ...this.wxDrift], 16);
    // (the rain — PLAN-PLUIE P4 —: the ground's wetness, the rain now, its clock — the drops' rings. The wetness grows in the
    // rain — soaked in some 5 minutes of a steady rain, faster in a downpour — and dries after it in ~30 minutes, not at once)
    if (live && this.wxHeld) {
      this.wetness = this.wxHeld.wet;
      this.wetAt = Number.NaN;
    } else if (live) {
      const dt = tSec - this.wetAt;
      this.wetAt = tSec;
      if (dt > 0 && dt < 600) {
        const target = Math.min(1, w.rain * 1.6);
        this.wetness =
          this.wetness < target ? Math.min(target, this.wetness + (dt * w.rain) / 200) : Math.max(target, this.wetness - dt / 1800);
      } else if (!(dt >= 0)) this.wetness = Math.min(1, w.rain * 1.6);
    }
    if (w.rain > 0 || this.wetness > 1e-3) out.set([this.wetness, w.rain, this.rainClock % 3600, 0], 20);
    // (a storm's lightning — N5 —: the flash now, its place from the camera on the Earth's axes [m] and its light; the ground
    // under it, to the ground or not, its seed, its light's reach)
    if (live) {
      this.lightning.eyeH = altKm * 1e3;
      const deck = g.params.slice(4, 16);
      const storm = w.lightning ?? (w.kind === "storm" ? 1 : w.rain > 0.7 && deck[1]! - deck[0]! > 4500 ? 0.5 : 0);
      this.lightning.step(tSec, storm, deck[0]! || 1000, deck[1]! || 8000);
    }
    const fl = this.lightning.light(tSec);
    if (fl) {
      const n = surface.normal;
      const eh = Math.hypot(n[0], n[1]) || 1;
      const east = [-n[1] / eh, n[0] / eh, 0];
      const north = [-n[2] * east[1]!, n[2] * east[0]!, n[0] * east[1]! - n[1] * east[0]!];
      const up = fl.f.h - altKm * 1e3;
      const at = [0, 1, 2].map((i) => east[i]! * fl.f.east + north[i]! * fl.f.north + n[i]! * up);
      out.set([...at, fl.i], 24);
      out.set([ground, fl.f.ground ? 1 : 0, fl.f.seed, 3000], 28);
    }
    // (the kernel with the weather's code: fair weather — every scene but these — without it, +20 % before)
    // (B1: its input named too — the reachable keys' explorer found it unnamed, 16 Dec 2026: every cloudy frame under 32 km counted a
    // mismatch, composeKernelKey without the bit; tests/kernel-key.test.ts keeps each site paired)
    if (g.params[0]! > 0) (this.featureKey |= 1024), (this.keyInputs.storm = true);
    return out;
  }

  /**
   * The sea's resolved waves near the camera (trace.wgsl: Params.sea, seaWaves), under 30 km over the
   * Earth: the flight's own wind there (wind.ts: its level's speed at 10 m, its direction), its axes on
   * the Earth's, the camera on them from an anchor of whole kilometres (float64: the waves' phases exact in
   * float32), the twelve trains — the resolved half of Cox–Munk's slope variance shared among them, cut
   * above the wind sea's peak (Pierson–Moskowitz: λp ≈ 0.83 U² m) — and their phases now (ω = √(g k)).
   */
  /** the tide about the camera (sea/tide.ts): its level taken by steps, by all its readers at once — the geoid's table, the shaders'
   *  heights (P.wake[0].z), the relief's caches (their revision), the ground, the ships, the near sea */
  private followTide(s: Settings, lat: number, lon: number, ms: number) {
    const tide = tides.peek(lat, lon),
      want = this.tideOverride ?? pickedTide(s.tide, tide, ms);
    if (tide) this.tideMost = tideReach(tide);
    if (want === null) return;
    const at = this.frameMs(),
      next = tideStep(seaTide(), want, at - this.tideAt);
    if (next === null) return;
    this.tideAt = at;
    const jumped = Math.abs(next - seaTide()) > 0.3;
    setSeaTide(next);
    const map = geoidMap();
    if (map && this.geoidIn) this.device.queue.writeBuffer(this.bodyBuf, TABLE_GEOID * 16, geoidTable(map, next));
    // (a step of a hand's width shows as the water's own move; another tide is another image)
    if (jumped) this.invalidate("tide");
  }
  private tideAt = -1e9;
  /** how far the tide goes about there at the most, either way [m] */
  private tideMost = 0;
  /** the sea's level over the mean one now [m] (sea/tide.ts) */
  get tide() {
    return seaTide();
  }
  /** a tide imposed [m over the mean sea] (the tests'); null: the setting's */
  tideOverride: number | null = null;
  private seaParams(
    near: ReturnType<typeof localPatch>,
    bodies: GpuBody[],
    earthK: number,
    altKm: number,
    time: number,
    tSec: number,
    s: Settings,
    probe = false,
  ): Float32Array {
    const out = new Float32Array(SEA_VEC4S * 4);
    // (a planet's probe — its camera at the planet's centre —: the frame's sea left as it is)
    if (probe) return out;
    this.seaHere = null;
    this.seaSurf = null;
    // (Miller's sea — PLAN-PLANETES-AAA P2: knee-deep, under 1.3 g, its own wind)
    if (near && bodies[near.index]?.id === "miller") return this.millerSeaParams(near, out, tSec, s);
    // (Titan's seas of methane — P8: near one of them, its FFT's waves)
    if (near && bodies[near.index]?.id === "titan") return this.millerSeaParams(near, out, tSec, s, "titan");
    // (Edmunds' inland seas & lagoons — Lot 3: animated 4-cascade FFT water near water basins)
    if (near && bodies[near.index]?.id === "edmunds") return this.millerSeaParams(near, out, tSec, s, "edmunds");
    if (!near || near.index !== earthK || !(altKm < 30)) return out;
    // (in metres as the shader has it: P.near4.w)
    const mR = near.radius * 1476.625 * s.massSolar;
    const cb = near.axes.map((a) => -(a[0]! * near.centre[0]! + a[1]! * near.centre[1]! + a[2]! * near.centre[2]!) * mR);
    const surface = patchGeodetic(near, flatteningOf(bodies[near.index]!.id));
    const lat = (surface.lat * 180) / Math.PI,
      lon = (surface.lon * 180) / Math.PI;
    // (the waves' axes at a fixed anchor, not at the camera: on the camera's own tangent plane its place was always
    // ~0 on them — the sea carried along under the craft. The anchor kept while within 50 km of it.)
    const camUp = surface.normal;
    const A = this.seaAnchor;
    if (!A || A[0]! * camUp[0]! + A[1]! * camUp[1]! + A[2]! * camUp[2]! < Math.cos(50_000 / 6_371_000)) this.seaAnchor = [...camUp];
    const up = this.seaAnchor!;
    const eh = Math.hypot(up[0]!, up[1]!) || 1;
    const east = [-up[1]! / eh, up[0]! / eh, 0];
    const north = [up[1]! * east[2]! - up[2]! * east[1]!, up[2]! * east[0]! - up[0]! * east[2]!, up[0]! * east[1]! - up[1]! * east[0]!];
    // (the weather's wind — weather.ts, as the flight's —: blowing from it, towards the opposite way)
    const wx = weatherAt(s, { body: "earth", lat, lon }, daysOf(time), this.weatherReal).wind;
    const to = (wx.from === null ? windFrom(lat, lon, daysOf(time)) : (wx.from * Math.PI) / 180) + Math.PI;
    const tu = [0, 1, 2].map((i) => east[i]! * Math.sin(to) + north[i]! * Math.cos(to));
    const tc = [up[1]! * tu[2]! - up[2]! * tu[1]!, up[2]! * tu[0]! - up[0]! * tu[2]!, up[0]! * tu[1]! - up[1]! * tu[0]!];
    const U = Math.max(wx.u10, 0.5);
    const weight = Math.min(Math.max((30 - altKm) / 15, 0), 1);
    this.seaHere = { U, to, lat, lon, weight };
    this.followTide(s, lat, lon, utcOf(time));
    const uc = cb[0]! * tu[0]! + cb[1]! * tu[1]! + cb[2]! * tu[2]!;
    const cc = cb[0]! * tc[0]! + cb[1]! * tc[1]! + cb[2]! * tc[2]!;
    const u0 = Math.round(uc / 1024) * 1024,
      c0 = Math.round(cc / 1024) * 1024;
    out.set([...tu, U, ...tc, weight, uc - u0, cc - c0, u0 / 256, c0 / 256], 0);
    this.seaU0 = u0;
    this.seaC0 = c0;
    this.seaAltM = altKm * 1000;
    this.seaCamLocal = [uc - u0, cc - c0];
    // (the sea's surface — PLAN-MER-WEBGPU S2 —: the camera's frame for its mesh — its tangent axes, up, height over the sea, the
    // Earth's radius there, its place on the anchored axes — and the view's axis in it)
    {
      const dot3 = (a: number[], b: number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
      const hc = altKm * 1000 - geoidN(surface.lat, surface.lon) - seaTide();
      const k = dot3(tu, camUp);
      let tuC = [tu[0]! - k * camUp[0]!, tu[1]! - k * camUp[1]!, tu[2]! - k * camUp[2]!];
      const lt = Math.hypot(...tuC) || 1;
      tuC = tuC.map((x) => x / lt);
      const tcC = [
        camUp[1]! * tuC[2]! - camUp[2]! * tuC[1]!,
        camUp[2]! * tuC[0]! - camUp[0]! * tuC[2]!,
        camUp[0]! * tuC[1]! - camUp[1]! * tuC[0]!,
      ];
      const e2 = WGS84_F * (2 - WGS84_F);
      const sl = Math.sin(surface.lat);
      const w2 = 1 - e2 * sl * sl;
      const Re = Math.sqrt(((WGS84_A * (1 - e2)) / w2 ** 1.5) * (WGS84_A / Math.sqrt(w2)));
      const cam = this.lastCam;
      const fwdB = cam ? near.axes.map((ax) => ax[0]! * cam.fwd[0] + ax[1]! * cam.fwd[1] + ax[2]! * cam.fwd[2]) : [0, 0, -1];
      this.seaSurf = {
        tuC,
        tcC,
        up: [...camUp],
        tu: [...tu],
        tc: [...tc],
        hc,
        Re,
        cam: [uc - u0, cc - c0],
        abs: [uc, cc],
        map: [dot3(tuC, tu), dot3(tcC, tu), dot3(tuC, tc), dot3(tcC, tc)],
        fwd: [dot3(fwdB, tuC), dot3(fwdB, tcC), dot3(fwdB, camUp)],
        weight,
        fov: s.fov,
      };
    }
    // (the resolved range's share of the slopes' variance, among the trains below the peak)
    const lp = 0.83 * U * U;
    const cut = SEA_WAVES.map((w) => {
      const lam = 1024 / Math.hypot(...w.n);
      return Math.exp(-1.25 * (lam / lp) ** 2);
    });
    const sum = cut.reduce((a, b) => a + b, 0) || 1;
    const budget = 0.5 * (0.003 + 0.00512 * U);
    SEA_WAVES.forEach((w, i) => {
      const k = (2 * Math.PI * Math.hypot(...w.n)) / 1024;
      const a = Math.sqrt((2 * budget * cut[i]!) / sum);
      const phase = (Math.sqrt(9.81 * k) * tSec + w.phase0) % (2 * Math.PI);
      out.set([w.n[0], w.n[1], a, phase], 12 + 4 * i);
    });
    return out;
  }

  /**
   * Miller's sea's parameters (seaParams' for the Earth's, the same layout — trace.wgsl P.sea): its waves' axes at an anchor
   * on the sphere under the camera, its wind (MILLER_WIND), the camera's place on them; the twelve trains' phases by its water's
   * dispersion — knee-deep, 1.3 g (sea/spectrum.ts MILLER_SEA). Its FFT's state: seaFftParams.
   */
  private millerSeaParams(
    near: NonNullable<ReturnType<typeof localPatch>>,
    out: Float32Array,
    tSec: number,
    s: Settings,
    world: "miller" | "titan" | "edmunds" = "miller",
  ): Float32Array {
    const mR = near.radius * 1476.625 * s.massSolar;
    const cb = near.axes.map((a) => -(a[0]! * near.centre[0]! + a[1]! * near.centre[1]! + a[2]! * near.centre[2]!) * mR);
    const r = Math.hypot(cb[0]!, cb[1]!, cb[2]!);
    // (Titan: a sea within ~30 km — its map's distance stops at −32 — and the camera under 150 km — the tracer draws them so —,
    // or no waves: their FFT ~2 ms)
    if (world === "titan" && (r - mR > 150e3 || titanSeaAt(cb.map((x) => x / r) as Vec3) < -30)) return out;
    // (Edmunds: the FFT under 45 km alone and near its seas; low, over the canyons too: their floors lie under the sea's level up to a
    // continent's field of 0.63 — 780 m of gorge over 1 250 m)
    const edmLand = world === "edmunds" ? edmundsMacro(cb.map((x) => x / r) as Vec3).landRaw : 0;
    if (world === "edmunds" && (r - mR > 45e3 || edmLand > (r - mR < 1500 ? 0.63 : 0.3))) return out;
    const phys = world === "titan" ? TITAN_SEA : world === "edmunds" ? EDMUNDS_SEA : MILLER_SEA;
    // (the camera's place in the patch — the camera's rest frame, Miller at a third of light's speed in Gargantua's: its distance
    // from the centre no measure of the height, 0.93 to 1.07 radii at a few metres —: within half a radius, the sea's waves on,
    // whole; their detail fades with the pixels' footprint — trace.wgsl)
    if (!(r < 1.5 * mR)) return out;
    const camUp = cb.map((x) => x / r);
    const A = this.millerSeaAnchor;
    if (!A || A[0]! * camUp[0]! + A[1]! * camUp[1]! + A[2]! * camUp[2]! < Math.cos(50_000 / mR)) this.millerSeaAnchor = [...camUp];
    const up = this.millerSeaAnchor!;
    const eh = Math.hypot(up[0]!, up[1]!) || 1;
    const east = [-up[1]! / eh, up[0]! / eh, 0];
    const north = [up[1]! * east[2]! - up[2]! * east[1]!, up[2]! * east[0]! - up[0]! * east[2]!, up[0]! * east[1]! - up[1]! * east[0]!];
    const { U, to } = world === "titan" ? TITAN_WIND : world === "edmunds" ? EDMUNDS_WIND : MILLER_WIND;
    const tu = [0, 1, 2].map((i) => east[i]! * Math.sin(to) + north[i]! * Math.cos(to));
    const tc = [up[1]! * tu[2]! - up[2]! * tu[1]!, up[2]! * tu[0]! - up[0]! * tu[2]!, up[0]! * tu[1]! - up[1]! * tu[0]!];
    const weight = 1;
    this.seaHere = { U, to, lat: 0, lon: 0, weight, world };
    if (world === "edmunds") {
      this.edmundsOpen = edmundsOpenSea(edmLand);
      this.starWay = starAzimuth(
        camUp,
        near.axes.map((a) => a[0]! * near.light[0]! + a[1]! * near.light[1]! + a[2]! * near.light[2]!),
      );
    }
    const uc = cb[0]! * tu[0]! + cb[1]! * tu[1]! + cb[2]! * tu[2]!;
    const cc = cb[0]! * tc[0]! + cb[1]! * tc[1]! + cb[2]! * tc[2]!;
    const u0 = Math.round(uc / 1024) * 1024,
      c0 = Math.round(cc / 1024) * 1024;
    out.set([...tu, U, ...tc, weight, uc - u0, cc - c0, u0 / 256, c0 / 256], 0);
    this.seaU0 = u0;
    this.seaC0 = c0;
    this.seaAltM = Math.max(r - mR, 0);
    this.seaCamLocal = [uc - u0, cc - c0];
    // (the trains — the waves without the FFT —: a shallow chop, the long ones slowed by the depth)
    const budget = 0.5 * (0.003 + 0.00512 * U) * 0.5;
    SEA_WAVES.forEach((w, i) => {
      const k = (2 * Math.PI * Math.hypot(...w.n)) / 1024;
      const a = Math.sqrt((2 * budget) / SEA_WAVES.length) * Math.min(1, k * phys.depth * 4);
      const phase = (dispersion(k, phys).w * tSec + w.phase0) % (2 * Math.PI);
      out.set([w.n[0], w.n[1], a, phase], 12 + 4 * i);
    });
    return out;
  }
  private millerSeaAnchor: number[] | null = null;
  /** the way to Edmunds's star from under the camera [rad, from north by east]: its swell's (sea/marine.ts edmundsSea) */
  private starWay = 0;
  /** how open Edmunds's water is there, 0 in a canyon (terrain.ts edmundsOpenSea) */
  private edmundsOpen = 1;
  /** the sea's waves' anchor: the local vertical their axes are taken at (seaParams) */
  private seaAnchor: number[] | null = null;
  /** the wind and the place the sea's waves are drawn for this frame (seaParams; null: no sea near) */
  /** PLAN-MER-WEBGPU S5: over the sea, the light probe traced about a free camera too — the sky the sea mirrors (A/B lever) */
  seaProbeOn = true;
  /** PLAN-MER-WEBGPU S3: the open sea's pixels shaded by their own kernel — shadeWater compiled without the coasts' and the inland
   *  water's code (trace.wgsl WATER_OPEN) — once it is compiled (A/B lever) */
  seaWaterOpenOn = true;
  /** (PLAN-J5 J5-1, a measure) the clouds' sunward march off at run time — its code still in the kernel: against the ablation that
   *  compiles it out (renderer.tune TUNE_CLOUD_LIGHT 0), what of its cost is its work and what its presence */
  cloudLightRuntimeOff = false;
  /** (a measure) the sea's FFT profiled step by step — each its own pass, `sea fft: modes and rows`, `: columns and assembly`, `: foam`,
   *  `: mips` —: their costs apart */
  seaFftSplitProfile = false;
  /** (PLAN-J6 J6-1) a fast flight's quick scenery scene centred at most this many of its radii ahead (aheadFocus). 2.5 since 15 Nov 2026:
   *  at 1.2 (before), ready ~10 s later, its box ~0.5 km ahead of a craft at 150 m/s — the cockpit looking 1–5 km ahead saw none of it, 0
   *  buildings ahead on arriving over Toulon in 3 runs of 4; at 2.5, 36–38 ahead and 83–97 within 2 km looking back (e2e parcours-ville,
   *  kerr-mini, 2 runs). Kept as a lever for comparisons */
  sceneryQuickLead = 2.5;
  /** (PLAN-J5 J5-3, a measure) the walker on the Earth drawn by the raster — its walking grid still sent (P.walk[0].w 2: trace.wgsl
   *  rasterPrimary) —; false: the traced pipeline while walking, as ever (its march meets the grid the feet stand on) */
  walkRasterOn = false;
  /** (PLAN-J9) the near trees as real 3D geometry in the raster (on since J9-R). Off — or while its asset and pipelines are on
   *  their way —: their crowns' proxies cut to the crowns (tree-near.ts nearProxyFs), the material's; the rays' kernel no longer
   *  takes them (its lever nearTreesRays and the RASTER_NEAR_TREES flag retired by the review of 24 Nov 2026) */
  nearTreeGeometryOn = true;
  /** PLAN-MER-WEBGPU S2: the sea's crests drawn before the land behind them where it stands over the waves (A/B lever) */
  seaCrestsOverLand = true;
  /** the frame's parameters' index of P.seafft[0].x (writeParams): encodeLite writes 2 there when the open sea's kernel runs */
  private seafftAt = -1;
  /** the moving meshes' motion the temporal passes read (PLAN-J1 J1-2): the raster's visibility pass's, else a 1 × 1 zero */
  private motionTexNow(): GPUTexture {
    return (
      this.terrainRaster?.motionTexture() ??
      (this.craftMotionOn ? this.craftMotion : null) ??
      (this.motionStandIn ??= this.device.createTexture({
        label: "motion stand-in",
        size: [1, 1],
        format: "rgba16float",
        usage: GPUTextureUsage.TEXTURE_BINDING,
      }))
    );
  }
  private motionStandIn: GPUTexture | null = null;
  /** PLAN-J1 J1-5 — the craft into the live image's scene before the history (ShipRenderer.encodeShip's compose): its opaque pixels
   *  in the scene's colour with their motion (w 1) and identity; off, composited by the display after the history, as before */
  shipInScene = true;
  /** the craft's motion written this frame in the renderer's own target (no Earth visibility pass: space, the other worlds) */
  private craftMotionOn = false;
  private craftMotion: GPUTexture | null = null;
  /** the renderer's own motion target for the craft (the image's size), cleared for this frame — where no visibility pass gives one */
  private craftMotionTarget(enc: GPUCommandEncoder, t: Target): GPUTexture {
    if (!this.craftMotion || this.craftMotion.width !== t.width || this.craftMotion.height !== t.height) {
      const old = this.craftMotion;
      if (old) this.device.queue.onSubmittedWorkDone().then(() => old.destroy());
      this.craftMotion = this.device.createTexture({
        label: "craft motion",
        size: [t.width, t.height],
        format: "rgba16float",
        usage:
          GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
      });
    }
    enc
      .beginRenderPass({
        colorAttachments: [{ view: this.craftMotion.createView(), loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 0] }],
      })
      .end();
    return this.craftMotion;
  }
  /** a motion texture's number (the TAAU's bind groups' key) */
  private motionGen(m: GPUTexture): number {
    let n = this.motionIds.get(m);
    if (n === undefined) this.motionIds.set(m, (n = ++this.motionIdNext));
    return n;
  }
  private motionIds = new WeakMap<GPUTexture, number>();
  private motionIdNext = 0;
  /** the temporal pass's bind groups made again when the motion texture changed (a resize, the raster off or on) */
  private refreshTemporalMotion(ta: NonNullable<Target["temporal"]>) {
    const m = this.motionTexNow();
    const p = this.motionPrevNow();
    const i = this.identNow(),
      ip = this.identPrevNow();
    if (m === ta.motion && p === ta.motionPrev && i === ta.ident && ip === ta.identPrev) return;
    ta.motion = m;
    ta.motionPrev = p;
    ta.ident = i;
    ta.identPrev = ip;
    ta.binds = ta.mkBinds(m, p);
  }
  /** the frame before's motion (PLAN-J1 J1-2: its disocclusions — where a moving mesh was and no longer is, no history): a copy
   *  of the raster's at the frame's end, its size, while the motion is written; else the stand-in */
  private motionPrevNow(): GPUTexture {
    const m = this.motionSourceNow();
    if (!m) return this.motionTexNow();
    if (!this.motionPrevTex || this.motionPrevTex.width !== m.width || this.motionPrevTex.height !== m.height) {
      this.motionPrevTex?.destroy();
      this.motionPrevTex = this.device.createTexture({
        label: "motion, the frame before",
        size: [m.width, m.height],
        format: "rgba16float",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC, // (read back by the probes)
      });
    }
    return this.motionPrevTex;
  }
  private motionPrevTex: GPUTexture | null = null;
  /** the frame's motion kept for the next one's disocclusions — copied after the temporal passes read the frame before's */
  /** the motion target whose frame before is kept: the visibility's (its moving meshes' motion on — or the craft's in it), else the
   *  renderer's own for the craft; none */
  private motionSourceNow(): GPUTexture | null {
    const m = this.terrainRaster?.motionTexture() ?? null;
    if (m) return this.sceneryRaster?.motionOn || this.craftMotionOn ? m : null;
    return this.craftMotionOn ? this.craftMotion : null;
  }
  private keepMotion(enc: GPUCommandEncoder) {
    const m = this.motionSourceNow();
    const p = this.motionPrevTex;
    if (m && p && p.width === m.width && p.height === m.height)
      enc.copyTextureToTexture({ texture: m }, { texture: p }, [m.width, m.height]);
    // (the identity too — PLAN-J1, the history's rejection by identity)
    const i = this.identSourceNow();
    const ip = this.identPrevTex;
    if (i && ip && ip.width === i.width && ip.height === i.height)
      enc.copyTextureToTexture({ texture: i }, { texture: ip }, [i.width, i.height]);
  }
  /** PLAN-J1 (after J1-5) — the history's rejection by identity: a pixel whose surface's identity word (object | generation: the
   *  Earth's visibility's, the craft's) is nowhere in the 3 × 3 about where its history is taken, in the frame before's identity,
   *  starts again without history (post.wgsl identityKept: temporal, taau). **Sam's piste (b), 12 Nov 2026, on by default**: only
   *  the mobile surfaces (the craft, the cars — their motion z 1) are judged so; the still scenery's silhouettes, carried by the
   *  camera and the depth, keep their history (judged too, first, they softened the near forest: 2 500–5 000 pixels a frame), except
   *  the frame a new publication of the scenery is drawn (its generation changed — TA.pFwd.w): what appeared or vanished then has its
   *  history's weight cut to a quarter (dropped, 30 m over the Maures, a publication turned away 75 000–113 000 pixels at once).
   *  Off: the stand-ins bound, the history as before, nothing copied */
  identityReject = true;
  /** the pixels whose history the identity alone turned away in the last frame (temporal, taau), and since the boot (totals); those
   *  whose history's weight a publication's change cut (cut…) — a diagnostic: read back */
  async identityRejects(): Promise<{
    temporal: number;
    taau: number;
    totalTemporal: number;
    totalTaau: number;
    cutTemporal: number;
    cutTaau: number;
    totalCutTemporal: number;
    totalCutTaau: number;
  }> {
    const st = this.device.createBuffer({ size: 32, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(this.idRejectBuf(), 0, st, 0, 32);
    this.device.queue.submit([enc.finish()]);
    await st.mapAsync(GPUMapMode.READ);
    const v = new Uint32Array(st.getMappedRange().slice(0));
    st.destroy();
    return {
      temporal: v[0]!,
      taau: v[1]!,
      totalTemporal: v[2]!,
      totalTaau: v[3]!,
      cutTemporal: v[4]!,
      cutTaau: v[5]!,
      totalCutTemporal: v[6]!,
      totalCutTaau: v[7]!,
    };
  }
  private idRejects: GPUBuffer | null = null;
  private idRejectBuf(): GPUBuffer {
    return (this.idRejects ??= this.device.createBuffer({
      label: "the history's rejections by identity",
      size: 32,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
    }));
  }
  /** the scenery's generation the last temporal frame drew (−1: none yet) — republishedNow */
  private identGenSeen = -1;
  /** 1 the frame the visibility draws a new publication of the scenery (its generation changed since the temporal frame before),
   *  with the rejection by identity on; else 0 (TA.pFwd.w) */
  private republishedNow(): number {
    const g = this.identSourceNow() ? (this.sceneryRaster?.generation ?? -1) % 4096 : -1;
    const changed = g >= 0 && this.identGenSeen >= 0 && g !== this.identGenSeen;
    this.identGenSeen = g;
    if (changed) this.identRepublished++;
    return changed ? 1 : 0;
  }
  /** the frames a new publication of the scenery was drawn with the rejection on (a diagnostic: identityRejects) */
  identRepublished = 0;
  private identStandIn: GPUTexture | null = null;
  private identPrevTex: GPUTexture | null = null;
  /** the identity the history's rejection reads: the Earth's visibility's (its pass this frame), else none */
  private identSourceNow(): GPUTexture | null {
    return this.identityReject ? (this.terrainRaster?.surfaceTextures()?.identity ?? null) : null;
  }
  private identNow(): GPUTexture {
    return (
      this.identSourceNow() ??
      (this.identStandIn ??= this.device.createTexture({
        label: "identity stand-in",
        size: [1, 1],
        format: "r32uint",
        usage: GPUTextureUsage.TEXTURE_BINDING,
      }))
    );
  }
  /** the frame before's identity: a copy of the visibility's at the frame's end (keepMotion), its size; else the stand-in */
  private identPrevNow(): GPUTexture {
    const i = this.identSourceNow();
    if (!i) return this.identNow();
    if (!this.identPrevTex || this.identPrevTex.width !== i.width || this.identPrevTex.height !== i.height) {
      this.identPrevTex?.destroy();
      this.identPrevTex = this.device.createTexture({
        label: "identity, the frame before",
        size: [i.width, i.height],
        format: "r32uint",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      });
    }
    return this.identPrevTex;
  }
  /** the frame's frozen description (src/frame-desc.ts; PLAN-J1 J1-1): built at renderer.frame()'s start — its id, its real clock
   *  read once, the flight's and the scene's clocks, the camera now and before */
  frameDesc: FrameDesc | null = null;
  /** PLAN-J2 J2-6 — one long history (Sam's decision 5; the lever `singleHistory` retired with its old path, lot R1, 13 Nov 2026):
   *  while the temporal upsampling runs, the native temporal pass keeps a short one (its least α raised to `singleNativeAlpha`, the
   *  carried ground's too) and the upsampling the long one (its least α the one the native pass had — TU.u.w) */
  singleNativeAlpha = 0.5;
  /** the upsampling's least α this frame (0: theirs shared, TA.k.z — the upsampling not running) */
  private taauLongAlpha = 0;
  private nativeAlphaFor(t: Target, a: number): number {
    const single = this.taauWanted(t);
    this.taauLongAlpha = single ? a : 0;
    return single ? Math.max(a, this.singleNativeAlpha) : a;
  }

  /** the frame's real clock [ms]: the encoding's fades, freshness tests and animation clocks read this, one reading a frame (the
   *  wall's clock outside a frame — a planet probe's submission before the first) */
  private frameMs(): number {
    // (a film: the film's clock — each frame one step of it —, not the wall's: the lights' flashes, the animations, the shutter)
    if (this.film) return frameNow();
    return this.frameDesc?.realMs ?? performance.now();
  }
  /** (L1) the coastal swell field baked and read (an A/B: off, the surf's old bands by the depth alone) */
  shoreSwellOn = true;
  /** (L1) an A/B's ablations of the field's reading (1 no crests on the normal, 2 no groups, 4 not in the open sea's kernel, 8 no
   *  surf nor wash from it, 16 no wet band on the shore — L3): runtime branches — what they cost to run, not to hold in the kernel */
  shoreSwellAblate = 0;
  /** (V2b/V2c) the trees' hemi-octahedral impostors — bound where the device has room, baked when the forest is first drawn */
  treeImpostors: TreeImpostors | null = null;
  /** (V2c) the far trees read from their impostors (an A/B: false, their plain shapes, as before) */
  treeImpostorsOn = true;
  /** (V2e — F1) the near trees sway in the surface wind (forest.wgsl forestSway) — false: still, the A/B */
  treeWindOn = true;
  /** (V2b) a layer of the trees' impostors as a lit PNG data URL (an e2e's shot; bakes them first) */
  async treeImpostorPreview(layer: number): Promise<{ png: string; bakeMs: number; models: TreeImpostors["models"] }> {
    this.treeImpostors ??= new TreeImpostors(this.device);
    const png = await this.treeImpostors.preview(layer);
    return { png, bakeMs: this.treeImpostors.bakeMs, models: this.treeImpostors.models };
  }
  /** (L1) the swell the coast's field is baked for: the sea's dominant system — its way, period —, the sea's whole height, the
   *  waves' clock; none off the Earth's sea or without its waves */
  private shoreSwell(): SwellInput | null {
    const st = this.seaState;
    const H = this.seaHere;
    if (!this.shoreSwellOn || !st || !H || H.world || this.seaFftActive <= 0 || !this.seaFft) return null;
    const sys = st.swell.hs > st.wind.hs ? st.swell : st.wind;
    return { to: sys.to, tp: sys.tp, hs: this.seaHs, timeS: this.seaFftT, ablate: this.shoreSwellAblate };
  }
  private seaHere: { U: number; to: number; lat: number; lon: number; weight: number; world?: "miller" | "titan" | "edmunds" } | null =
    null;

  /**
   * The sea's FFT waves for this frame (trace.wgsl: Params.seafft; sea/fft-gpu.ts): the sea's state about the camera
   * — the marine model's (sea/marine.ts), else the sea the wind raises —, its spectrum renewed when it changes (its
   * frame the wind's way: the trains' and the wakes' axes), the waves at the clock now due before the tracer; the
   * Cox–Munk slopes' variance finer than the cascades (what they leave of it — a quarter at least: the capillaries).
   */
  private seaFftParams(frame: boolean, time: number, tSec: number, s: Settings, pixelAngle = 1e-3): Float32Array {
    const out = new Float32Array(SEAFFT_VEC4S * 4);
    // (the frame's own, whatever it holds — the waves off below included: kept only at the end, an early return left the last
    // waves' params to the sea's surface — encodeSeaSurface —, drawn over Paris from the boot's sea for the whole session, 26 Nov
    // 2026: `sea surface` at Grenelle, the FFT off, seaSeen 0)
    if (frame) this.seaFftLast = out;
    const H = this.seaHere;
    if (!this.seaFft || !s.seaFft || !H || H.weight <= 0) return out;
    // (the raster drawing the water and no sea of it for a while — over Paris, 150 km inland —: the waves not computed, ~2 ms
    // on an M1; back within a probe's frames once some sea is drawn, its far trains meanwhile)
    // (under the near sea's image no water is shaded, so none is seen: its clock and its state are still asked)
    if (this.rasterWaterNow && this.frameStamp - this.seaSeenStamp > SEA_UNSEEN_FRAMES && !this.nearSea?.covers) return out;
    const miller = H.world === "miller";
    // (Miller: its wind's chop held by the depth — a breaking wave is no higher than ~0.8 of it —, no swell but the giant waves';
    // Titan: a fully developed sea at its gravity — Pierson–Moskowitz's Hs 0.21 U²/g, Tp 7.16 U/g: centimetres, seconds)
    const base = miller
      ? (() => {
          const w = windSea(H.U, H.to);
          return { ...w, wind: { ...w.wind, hs: Math.min(w.wind.hs, 0.78 * MILLER_SEA.depth), tp: Math.min(w.wind.tp, 3) } };
        })()
      : H.world === "titan"
        ? (() => {
            const w = windSea(H.U, H.to);
            return { ...w, wind: { ...w.wind, hs: (0.21 * H.U * H.U) / TITAN_SEA.g, tp: (7.16 * H.U) / TITAN_SEA.g } };
          })()
        : H.world === "edmunds"
          ? this.edmundsOpen > 0.05
            ? pickedSea(edmundsSea(H.U, H.to, this.starWay, this.edmundsOpen), s.seaState, s.seaFrom)
            : edmundsSea(H.U, H.to, this.starWay, 0)
          : // (the marine model's sea with the real weather alone: a preset, a draw or the player's own weather is flown with the sea its
            // wind raises — a calm the player chose, a calm sea; the day's storm swell under « fair » whitened Ouessant's shallows with no
            // wind, 19 Dec 2026, a choice of the PLAN-PHARES-AAA session's, Sam's « à toi de trancher »)
            (this.seaOverride ??
            pickedSea(
              (s.weather === "real" ? this.marine.peek(H.lat, H.lon, utcOf(time)) : null) ?? windSea(H.U, H.to),
              s.seaState,
              s.seaFrom,
            ));
    // (a swell imposed — a heavy sea's qualification: controller/quals.ts —, from the wind's way)
    const state = this.seaSwell ? { ...base, swell: { hs: this.seaSwell, tp: 11, to: H.to } } : base;
    this.seaState = state;
    this.seaHs = Math.hypot(state.wind.hs, state.swell.hs);
    this.seaChop = state.wind.hs;
    this.seaChopTo = state.wind.to;
    const r = (x: number, k: number) => Math.round(x * k);
    const deg = (a: number) => r(((a * 180) / Math.PI + 360) % 360, 0.2);
    const key = [
      r(state.wind.hs, 10),
      r(state.wind.tp, 4),
      deg(state.wind.to),
      r(state.swell.hs, 10),
      r(state.swell.tp, 2),
      deg(state.swell.to),
      deg(H.to),
      H.world ?? "earth",
    ].join();
    this.seaPhys = miller ? MILLER_SEA : H.world === "titan" ? TITAN_SEA : H.world === "edmunds" ? EDMUNDS_SEA : EARTH_SEA;
    if (key !== this.seaKey) {
      this.seaKey = key;
      // (a new sea state — a placement, the real weather's arrival —: its spectrum computed off the page's thread, ~45 ms held an image
      // there — PLAN-J7 J7-7 —; the sea drawn meanwhile the one before — the first time, its waves a few frames late: seaFft not ready)
      const systems = seaSystems(state, H.to);
      const fft = this.seaFft;
      void seaCascadesOff(systems, 1, this.seaPhys).then((c) => {
        if (this.seaKey === key) fft.setSpectrum(c);
      });
    }
    // (the waves at this clock due before the next trace — the probe's params and the frame's alike: the same sea)
    if (frame || !this.seaFftDue) this.seaFftT = tSec;
    this.seaFftDue = true;
    const st = this.seaFft.stats;
    const cmU = 0.00316 * H.U,
      cmC = 0.003 + 0.00192 * H.U;
    // (w: the dominant system's peak period [s] — the surf's bands, trace.wgsl seaShade)
    const tp = state.swell.hs > state.wind.hs ? state.swell.tp : state.wind.tp;
    // (x: 1 the FFT's waves; 2 — written over by encodeLite when the open sea's kernel runs this frame, PLAN-MER-WEBGPU S3 —: shadeWater
    // leaves it the open sea's pixels)
    // (y: the scale of the mirrored sky's copy — seaSkyRadiance)
    out.set([1, this.seaFft.skyScale, Math.sqrt(st.height), tp], 0);
    out.set(CASCADES, 4);
    // (the cascades computed — PLAN-MER-WEBGPU S1 —: the nearest sea's pixel, under the camera, covers footMin metres; a cascade
    // it averages whole (its tile under two such pixels: its last mips, a uniform roughness) is not computed — its slopes'
    // variance, the spectrum's, joins the tail below. From 500 m all four; from ~2 km the finest out; at cruise, two)
    const footMin = Math.max(this.seaAltM, 1) * pixelAngle;
    let active = CASCADES.length;
    while (active > 1 && footMin > CASCADES[active - 1]! / 2) active--;
    this.seaFftActive = active;
    let offU = 0,
      offC = 0,
      offUC = 0;
    for (let c = active; c < CASCADES.length; c++) {
      offU += st.slopeXc[c] ?? 0;
      offC += st.slopeZc[c] ?? 0;
      offUC += st.slopeXZc[c] ?? 0;
    }
    // (the whitecaps' threshold on the Jacobian: its spread from the slopes — J ≈ 1 + λ k h — of the cascades computed, the level
    // under which lies Monahan's cover at this wind. The two long cascades' alone it was: low over the water, the finest computed
    // too, its folds — a spread several times theirs — fell under the threshold over half the sea, a jigsaw of foam at the 4.9 m
    // tile's scale in front of the Almanarre with no wind, 11 Nov 2026)
    let slopeOn = 0;
    for (let c = 0; c < active; c++) slopeOn += (st.slopeXc[c] ?? 0) + (st.slopeZc[c] ?? 0);
    const sJ = this.seaLambda * Math.sqrt(Math.max(slopeOn, st.slope01));
    const W = Math.min(Math.max(3.84e-6 * H.U ** 3.41, 1e-5), 0.1);
    // (Miller's crests: its knee-deep chop held by the depth, its water near a mirror but for the giant waves — a third of the
    // whitecaps the wind would raise on an ocean, their foam gone twice as fast; Sam, 10 Nov: "too much foam on Miller")
    const WA = miller ? 0.3 * W : W;
    // (the slopes finer than the cascades computed: Cox–Munk's share they leave, plus the cascades left out — their variance)
    out.set(
      [Math.max(cmU - st.slopeX, 0.25 * cmU) + offU, Math.max(cmC - st.slopeZ, 0.25 * cmC) + offC, 1 + sJ * normalQuantile(WA), sJ],
      8,
    );
    // (each cascade's own anchor: the anchor's whole kilometres modulo its period, in float64 — the periods not commensurable,
    // a single kilometre's anchor would jump each cascade's pattern as the camera crossed it)
    const off = CASCADES.flatMap((L) => [((this.seaU0 % L) + L) % L, ((this.seaC0 % L) + L) % L]);
    out.set(off, 16);
    // (the light probe — traced about the camera — mirrored by the sea only while fresh: a probe left where the camera came from
    // mirrored that place's world — an orbit's Earth in the sea under a free camera at Hyères, 10 Nov —; stale, the sky's own
    // mirror at the sea's point)
    const probeNear = !this.envReset && this.frameMs() - this.envAt < 1000 && (this.seaFft?.skyLevels ?? 0) > 0 ? 1 : 0;
    // (the world's foam — PLAN-MER-WEBGPU S4, sea/fft-gpu.ts FoamFrame —: the camera's cell on each level, the last frame's taken
    // into this frame's local axes across an anchor's jump; the pair the FFT writes this frame read by the tracer)
    // (its threshold from the spread of the Jacobian it reads — every cascade computed, not the two long ones': Miller's short
    // cascades as steep as its long one, its whole sea under the two's threshold, white)
    const sJw = this.seaLambda * Math.sqrt(st.slopeC.slice(0, active).reduce((a, b) => a + b, 0));
    {
      const camL = [this.seaCamLocal[0], this.seaCamLocal[1]];
      const ts = FOAM_SIZES.map((L) => L / 256);
      const cells = [
        Math.floor(camL[0]! / ts[0]!),
        Math.floor(camL[1]! / ts[0]!),
        Math.floor(camL[0]! / ts[1]!),
        Math.floor(camL[1]! / ts[1]!),
      ] as [number, number, number, number];
      const p0 = this.seaFoamLast;
      const du = this.seaU0 - (p0?.u0 ?? this.seaU0),
        dc = this.seaC0 - (p0?.c0 ?? this.seaC0);
      const prev = (
        p0
          ? [p0.cells[0] - du / ts[0]!, p0.cells[1] - dc / ts[0]!, p0.cells[2] - du / ts[1]!, p0.cells[3] - dc / ts[1]!]
          : [1e6, 1e6, 1e6, 1e6]
      ) as [number, number, number, number];
      if (frame) this.seaFoamLast = { cells, u0: this.seaU0, c0: this.seaC0 };
      this.seaFoamFrame = {
        cam: camL as [number, number],
        cells,
        prev,
        offsets: off,
        Jt: 1 + sJw * normalQuantile(WA),
        sJ: sJw,
        drift: [0.035 * H.U, 0],
        decay: miller ? 0.4 : 0.2,
      };
    }
    out.set([active, offUC, probeNear, this.seaFoamWorldOn ? this.seaFft.foamParity : -1], 24);
    // (the foam each cascade makes — sea/fft-gpu.ts: where its own Jacobian falls under the level of Monahan's cover)
    this.seaFoamJ = st.slopeC.map((v) => 1 + this.seaLambda * Math.sqrt(v) * normalQuantile(WA));
    return out;
  }

  /** The light probe around the camera (after the frame's params are written), then its mips and SH. */
  private dispatchEnv(enc: GPUCommandEncoder, t: Target, s: Settings) {
    // (on foot, the probe round the camera lights the astronaut and the grass: the ship's light, the same world; over the Earth's sea
    // it is the sky the sea mirrors — PLAN-MER-WEBGPU S5: a free camera's sea mirrored the probe left where the camera came from, an
    // orbit's Earth off Hyères, 10 Nov)
    if (
      !s.ship &&
      !this.craftsShown &&
      !this.character?.active &&
      !(
        this.seaProbeOn &&
        this.seaHere &&
        this.seaHere.weight > 0 &&
        (!this.seaHere.world || (this.nearSea?.near && this.seaHere.world === "edmunds"))
      )
    ) {
      this.envReset = true; // stale by the time the ship comes back
      return;
    }
    if (!this.ship.ready) {
      this.shipLoading ??= loading
        .track(
          "ranger",
          "The Ranger — hull & mounts",
          this.ship.load((u) => loading.fetch(u, "ranger")),
        )
        .then(
          () => this.invalidate(),
          (e) => console.error("Ranger:", e),
        );
      return;
    }
    // (256 × 128 probe: everything after a reset, else one texel of each 2×2 or 4×4 block per run)
    if (this.envEvery > 1 && this.envTick++ % this.envEvery !== 0) return;
    const k = this.envStride;
    // (the key changed — the scenery's or the surface's bit switched on in flight, a measure's tune —: until its own probe kernel is
    // compiled — tens of seconds on kerr-mini —, the last one drawing, if its key differs from this one only by those bits; before, the
    // probe and the craft's key light stood frozen meanwhile — 13 Nov 2026, PROBLEMES « le premier renderer.tune »)
    const own = this.traceVariant("env");
    const SWAPPABLE = 4096 | 8192 | (TUNE_MASK << TUNE_SHIFT);
    const kept = this.lastShipEnv;
    const pipeline = own ?? (kept && (kept.key & ~SWAPPABLE) >>> 0 === (this.featureKey & ~SWAPPABLE) >>> 0 ? kept.pipe : null);
    if (own) this.lastShipEnv = { key: this.featureKey, pipe: own };
    if (!pipeline) return; // (its epoch unmarked: the next frame tries again)
    const pass = enc.beginComputePass(this.prof.pass("ship probe: trace"));
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, t.traceBind);
    pass.setBindGroup(1, this.envRead);
    pass.dispatchWorkgroups(32 / k, 16 / k);
    pass.end();
    // (its filtering: every other frame when it changes slowly)
    if (k !== 4 || this.envPhase % 2 === 0) {
      this.ship.encodeEnv(enc);
      // (the sea's mirrored sky — PLAN-MER-WEBGPU S5 —: the probe's GGX levels, into the sea's texture array)
      // (with this frame's scale, the one the probe's kernel has just written it with — trace.wgsl apScale)
      this.probeScale = this.aerialPreExposed ? preExposure(this.ev(s)) : 1;
      if (this.seaFft && this.seaHere && this.seaHere.weight > 0)
        this.seaFft.takeSky(enc, this.ship.envSpecTexture, this.aerialPreExposed ? preExposure(this.ev(s)) : 1);
    }
    enc.copyBufferToBuffer(this.ship.shBuf, 0, this.bodyBuf, this.bodyData.byteLength, SH_BYTES);
    // (a reset traced — every texel of the probe this frame —: its frames left out of the automatic block's timing)
    if (this.envReset) this.eventFrames = Math.max(this.eventFrames, 2);
    this.envReset = false;
    this.envAt = this.frameMs();
    if (this.envSpread > 0) this.envSpread--;
    this.envPhase++;
  }

  /**
   * The planets' light probes, one planet every 2 s in turn (those lit by the disk: a star's planet is
   * lit by its star): the probe kernel from its centre, moving with it, itself left out; read back
   * and reduced on the CPU (planet-probe.ts). Its own params and submission, before the frame's.
   */
  private probePlanets(t: Target, s: Settings, time: number): void {
    // (traced a sixteenth at a time — one texel of each 4×4 block per frame, the whole probe in 16
    // frames: a 30 ms hitch every 2 s became ~2 ms a frame)
    const job = this.probeJob;
    if (!job) {
      // (not before the first image: the probe's params bring their own features key, whose kernel would
      // be compiled before the camera's)
      if (!this.firstFrameDoneAt || s.system === "none" || this.probeBusy || this.frameMs() - this.probeAt < 2000) return;
      // (the camera in our universe: they light nothing it can see — Gargantua's planets are specks
      // through the mouth — and the target's figures are ours)
      const cam0 = this.frameDesc?.view && this.frameDesc.simTime === time ? this.frameDesc.view : cameraFrame(s);
      if (s.wormhole && cam0.region === "throat" && cam0.ell < 0) return;
      const list = sceneBodies(s, time).filter((b) => b.kind === BODY_PLANET && b.light < 0 && b.where !== 2);
      if (!list.length) return;
      const b = list[this.probeNext++ % list.length]!;
      const vel = bodyVelocity(s, b.id as unknown as Body, time);
      this.probeJob = { b, cam: probeCamera(b.pos, vel, s.spin), time, slice: 0 };
      this.probeBusy = true;
      this.probePlanets(t, s, time);
      return;
    }
    this.writeParams(t, s, job.time, {
      block: 1,
      eps: s.realtimeEps,
      steps: s.realtimeSteps,
      y0: 0,
      y1: 1,
      accumulate: false,
      sampleIndex: 0,
      flags: 0,
      probe: { cam: job.cam, hide: job.b.id, slice: job.slice },
    });
    const enc = this.device.createCommandEncoder();
    const pipeline = this.traceVariant("env", this.featureKey, false);
    if (!pipeline) return; // (still compiling: the next slice's frame tries again)
    const pass = enc.beginComputePass(this.prof.pass("planet probe"));
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, t.probeBind);
    pass.setBindGroup(1, this.envRead);
    pass.dispatchWorkgroups(PROBE_W / 32, PROBE_H / 32);
    pass.end();
    const last = ++job.slice >= 16;
    if (last) enc.copyBufferToBuffer(this.probeBuf, 0, this.probeStage, 0, PROBE_W * PROBE_H * 16);
    this.device.queue.submit([enc.finish()]);
    if (!last) return;
    this.probeJob = null;
    this.probeAt = this.frameMs();
    const { b, cam } = job;
    const logY = this.diskConstants(s).logY;
    this.probeStage.mapAsync(GPUMapMode.READ).then(
      () => {
        const data = new Float32Array(this.probeStage.getMappedRange().slice(0));
        this.probeStage.unmap();
        // (colour temperatures up to what the disk can show: its peak, blueshifted by g ≤ 3)
        this.planetProbes.set(b.id, blendProbe(this.planetProbes.get(b.id), reduceProbe(data, cam, logY, b.brightness, 3 * s.diskTemp)));
        this.probeBusy = false;
      },
      () => (this.probeBusy = false),
    );
  }
  /** a planet's light probe under way: its camera, its time, the next sixteenth to trace */
  private probeJob: { b: GpuBody; cam: CameraFrame; time: number; slice: number } | null = null;

  // ------------------------------------------------------------------ kernel specialisation
  private traceModule!: GPUShaderModule;
  private displayModule!: GPUShaderModule;
  private postModule!: GPUShaderModule;
  private lutWriteLayout!: GPUBindGroupLayout;
  private lutReadLayout!: GPUBindGroupLayout;
  private mainLayout!: GPUPipelineLayout;
  private lutLayout!: GPUPipelineLayout;
  private lutPipeline: GPUComputePipeline | null = null; // (background compile — null until it lands)
  private lutQPipeline: GPUComputePipeline | null = null;
  /** this frame's params want the far field's LUT (set with them) */
  private lutOn = false;
  private lutWanted = false;
  /** the LUT's epoch on the live target (refining a still view: computed once) */
  private lutEpoch = -1;
  private tracePipeLayout!: GPUPipelineLayout;
  /** the scene's features (bits: radio, polarization, jet, hot spot, hot flow, wormhole, thick disk) — set with its params */
  private featureKey = FEATURES_ALL;
  /** the camera's features key, as the last trace dispatched had it (a planet probe's params, written
   *  since, bring their own) */
  private cameraKey = FEATURES_ALL;
  /** the key compiled ahead of the camera's (its surface's or scenery's data asked for, not yet drawn); −1: none */
  private aheadKey = -1;
  /** the ship probe's last own kernel and its key (drawn while the current key's compiles — the scenery's, the surface's, a tune's bits) */
  private lastShipEnv: { key: number; pipe: GPUComputePipeline } | null = null;
  /** the tiles' imagery last seen (EarthTiles.imagery) and when [ms]: a still view redrawn for it */
  private imagerySeen = 0;
  private imageryAt = 0;
  /** the regional surface or the scenery is in, its kernel still compiling: not drawn yet (the settled frame waits) */
  private earthHeld = false;
  private variants = new Map<
    number,
    {
      rt: GPUComputePipeline | null;
      q: GPUComputePipeline | null;
      env: GPUComputePipeline | null;
      lut: GPUComputePipeline | null;
      lutq: GPUComputePipeline | null;
      /** the aerial perspective's table's pass (trace.wgsl aerial) */
      air: GPUComputePipeline | null;
      /** the raster's primary visibility, its pixels shaded one a pixel (trace.wgsl shade; a key with the raster's bit) */

      /** the pixels its shading rate leaves this frame marked for resolve (trace.wgsl shadeMark) */
      shadeMark: GPUComputePipeline | null;
      /** the raster's ground at every pixel, every frame (trace.wgsl shadeLite — TERRE-UNREAL U1) */
      shadeLite: GPUComputePipeline | null;
      /** shadeLite for the bare ground's tiles (trace.wgsl LITE_TILES 2; system/lite-tiles.ts) */
      shadeLiteBare: GPUComputePipeline | null;
      /** … for those under the near sea's image (LITE_TILES 3): compiled where that sea is drawn */
      shadeLiteUnder: GPUComputePipeline | null;
      /** shadeLite's finishing pass — the air and the clouds before its surfaces (trace.wgsl shadeLiteFinish; withLiteSplit) */
      shadeLiteFinish: GPUComputePipeline | null;
      /** shadeLite deferred's light kernel (trace.wgsl shadeLiteLight; tracer-source.ts withLiteDeferred) */
      shadeLiteLight: GPUComputePipeline | null;
      /** … for the bare ground's tiles, as shadeLiteBare */
      shadeLiteLightBare: GPUComputePipeline | null;
      /** the raster's water, split from shadeLite (trace.wgsl shadeWater — TERRE-UNREAL U2d) */
      shadeWater: GPUComputePipeline | null;
      /** the open sea's water — shadeWater compiled with WATER_OPEN: the coasts' and the inland water's code out, its pixels the
       *  open sea's (PLAN-MER-WEBGPU S3: a lighter kernel, the Apple GPU's registers) */
      shadeWaterOpen: GPUComputePipeline | null;
      /** the water's finishing pass with the sea's reflections (trace.wgsl shadeWaterFinish — the staged water's E2,
       *  tracer-source.ts withWaterReflDeferred) */
      shadeWaterFinish: GPUComputePipeline | null;
      /** the catalogue's stars over the raster's sky (trace.wgsl shadeStars — TERRE-UNREAL U8) */
      shadeStars: GPUComputePipeline | null;
      /** the sky's discs' own kernel (trace.wgsl main, DISC_ONLY — TERRE-UNREAL U9) */
      discs: GPUComputePipeline | null;
      /** the cloud pass (trace.wgsl clouds) */
      clouds: GPUComputePipeline | null;
      /** the image while main compiles: the air beside the raster's ground (trace.wgsl skyFill) */
      skyFill: GPUComputePipeline | null;
      /** a still view asked for the quality cascade (q, lutq) */
      qWanted: boolean;
      /** a cascade under way (realtime: rt, env, lut; quality: q, lutq) — stopped, its queued compiles
       *  skipped, when the camera leaves the key; started again for what is missing when it comes back */
      busy: boolean;
      qBusy: boolean;
      /** a compile failed (not merely skipped): not tried again */
      failed: boolean;
      qFailed: boolean;
      /** the realtime kernel's compile failed or hung: the general one draws — what the timings measure */
      rtGivenUp: boolean;
    }
  >();

  /** The features the kernel must keep for these settings (trace.wgsl: HAS_*). */
  private featuresOf(s: Settings) {
    return (
      (BANDS[s.band] ? 1 : 0) |
      (s.polarization && !s.wormhole ? 2 : 0) |
      (s.jet ? 4 : 0) |
      (s.hotSpot ? 8 : 0) |
      (s.hotFlow ? 16 : 0) |
      (s.wormhole ? 32 : 0) |
      (s.diskThickness > 0 ? 64 : 0)
    ); // (bodies: 128, added with them; runways near: 256; the hole's metrics: 512, unless from afar — O13;
    // the weather near the camera: 1024, set with its params — fair, out of the kernel; a body's shadow on
    // another: 2048, with its params)
  }

  /**
   * The tracer for the scene's features: a pipeline with the unused ones compiled out (built in the
   * background the first time — ~10 s —, the general one drawing meanwhile). The first image waits for
   * the start's own (the general kernel is several times its compile on D3D12, where every function is
   * inlined): the general one is compiled after it, and until it lands a scene whose kernel is still
   * compiling is drawn by an earlier scene's covering its features, else not drawn (null).
   */
  private traceVariant(
    kind:
      | "rt"
      | "q"
      | "env"
      | "lut"
      | "lutq"
      | "air"
      | "shadeMark"
      | "shadeLite"
      | "shadeLiteBare"
      | "shadeLiteUnder"
      | "shadeLiteFinish"
      | "shadeLiteLight"
      | "shadeLiteLightBare"
      | "shadeWater"
      | "shadeWaterOpen"
      | "shadeWaterFinish"
      | "shadeStars"
      | "discs"
      | "clouds"
      | "skyFill",
    key = this.featureKey,
    create = true,
  ): GPUComputePipeline | null {
    const general = {
      rt: this.tracePipeline,
      q: this.qualityPipeline,
      env: this.envPipeline,
      lut: this.lutPipeline,
      lutq: this.lutQPipeline,
      air: null,
      shadeMark: null,
      shadeLite: null,
      shadeLiteBare: null,
      shadeLiteUnder: null,
      shadeLiteFinish: null,
      shadeLiteLight: null,
      shadeLiteLightBare: null,
      shadeWater: null,
      shadeWaterOpen: null,
      shadeWaterFinish: null,
      shadeStars: null,
      discs: null,
      clouds: null,
      skyFill: null,
    }[kind];
    if (key === FEATURES_ALL) {
      void this.generalCompile.start();
      return general;
    }
    // (the raster about to draw this ground, its maps coming: the traced key not started — rasterMapsHoldOn)
    if (create && key === this.featureKey && this.rasterAwaitsMaps) create = false;
    let v = this.variants.get(key);
    if (v) {
      this.variants.delete(key);
      this.variants.set(key, v);
    } else {
      // (a planet probe's key: drawn by what there is — its own kernel would be compiled before the
      // camera's, for a light probe)
      if (!create) return general ?? this.coveringVariant(key, kind);
      v = {
        rt: null,
        q: null,
        env: null,
        lut: null,
        lutq: null,
        air: null,

        shadeMark: null,
        shadeLite: null,
        shadeLiteBare: null,
        shadeLiteUnder: null,
        shadeLiteFinish: null,
        shadeLiteLight: null,
        shadeLiteLightBare: null,
        shadeWater: null,
        shadeWaterOpen: null,
        shadeWaterFinish: null,
        shadeStars: null,
        discs: null,
        clouds: null,
        skyFill: null,
        qWanted: false,
        busy: false,
        qBusy: false,
        failed: false,
        qFailed: false,
        rtGivenUp: false,
      };
      this.variants.set(key, v);
      this.evictVariants();
    }
    const lutOk = (key & LUT_BLOCKERS) === 0;
    const airOk = (key & 128) !== 0 && this.aerialOK;
    const shadeOk = (key & FEATURE_TERRAIN_RASTER) !== 0;
    if (
      create &&
      !v.busy &&
      !v.failed &&
      (!v.rt ||
        !v.env ||
        (lutOk && !v.lut) ||
        (airOk && !v.air) ||
        (shadeOk &&
          (!v.shadeMark ||
            !v.shadeLite ||
            (liteByTiles(key) && (!v.shadeLiteBare || (this.liteDeferred && !v.shadeLiteLightBare))) ||
            (this.liteUnderWanted(key) && !v.shadeLiteUnder) ||
            (this.earthRasterKey(key) && (!v.shadeWater || (this.seaWaterOpenOn && !v.shadeWaterOpen) || (this.cloudPass && !v.clouds))))))
    )
      this.realtimeCascade(key, v);
    if (kind === "q" || kind === "lutq") v.qWanted = true;
    if (create && v.qWanted && !v.qBusy && !v.qFailed && (!v.q || (lutOk && !v.lutq))) this.qualityCascade(key, v);
    const own = v[kind];
    if (own) return own;
    if (general) return general;
    const cover = this.coveringVariant(key, kind);
    if (cover) return cover;
    const standIn = this.rasterStandIn(key, kind);
    // (PLAN-RENDU-VIDEO-AAA RV1: this frame drew a part with a nearer key's kernel — its missing features not drawn — or none at all)
    if (key === this.featureKey) this.standInsNow.add(standIn ? `${kind} (stand-in)` : `${kind} (none)`);
    return standIn;
  }

  /**
   * The raster's shading while a new key's compiles (no general one to cover it): the nearest key's that has it — the most
   * features in common, the latest used among equals —, the features it lacks (the buildings' bit switching on in flight,
   * the scenery's 8192) not drawn until the key's own lands. Without it the raster was given up for the compile — a minute
   * and more on an M1 —, the near Earth traced in blocks of 6 to 8 pixels: sharp in flight until the buildings came, then a
   * mush. The shading and its marks taken from the same key.
   */
  /**
   * B2 — stage 0 drawn into the live target: the camera of the last writeParams, its near body (lastNear) and the hole. Its colours
   * shown as written under the EV of its first frame (an exposure followed frame by frame would chase its own image).
   */
  /**
   * C4 — the world filling in (18 Dec 2026, system/stage0.ts STAGE0_PHASES): the scene's own image back after stage 0, the stage's
   * backdrop and shutters (opening) melting off it, its lines kept over it while the exposure finds the scene, then dissolved by a
   * ring from the centre (stage0Out). Called after a realtime trace that drew — never stage 0's frame, else it would start itself again.
   */
  private fadeStage0(traced: boolean) {
    if (!traced || this.stage0Now || !this.stage0Prev) return;
    this.stage0OutAt = performance.now();
    this.stage0SweepAt = -1;
    this.stage0InAt = -1;
    this.stage0?.releaseUnder();
  }
  /** C4: the going off's state this frame (encodePost's start, before the light meter): its backdrop, its ring — null none or over */
  private stage0OutNow(t: Target, s: Settings): { fade: number; ring: number } | null {
    if (this.stage0OutAt < 0 || this.stage0Now || t !== this.live) return null;
    const out = stage0Out(
      (performance.now() - this.stage0OutAt) * this.stage0Pace,
      !s.autoExposure || this.meterSettled,
      this.stage0SweepAt,
      t.width / Math.max(1, t.height),
    );
    this.stage0SweepAt = out.sweepAt;
    if (!out.done) return out;
    this.stage0OutAt = -1;
    this.stage0?.releaseUnder();
    return null;
  }
  /** C4: its lines laid over the finished image — the one shown: the temporal upsampling's when it ran, else the live hdr —, after both
   *  histories and the light meter (encodePost's end) */
  private drawStage0Over(enc: GPUCommandEncoder, t: Target, s: Settings, out: { fade: number; ring: number }) {
    const st = this.stage0;
    if (!this.stage0On || !st?.over || !this.lastCam) return;
    const u = t.taau?.on ? t.taau : null;
    // (its lines at the exposure drawn now: the scene's, the meter finding it)
    this.stage0EV = this.ev(s);
    const wire = this.encodeStage0Wire(enc);
    st.encodeOver(
      enc,
      u ? u.out : t.hdr,
      // (into the finished image: pre-exposed — its colours shown as written under the exposure drawn now)
      this.stage0View(s, u ? u.w : t.width, u ? u.h : t.height, 2, out.fade, out.ring, preExposure(this.stage0EV) / 2 ** this.stage0EV, 1),
      this.prof.pass("stage 0 over"),
      wire,
    );
  }
  /**
   * PLAN-SCANNER-AAA SC1: the scanner over the finished image (`taau.out` when the temporal upsampling runs, else the live target's
   * hdr), after the light meter and stage 0 over — the meter never reads it, no history carries it. Its camera is stage 0's view of
   * the frame, its gain the exposure drawn now's (pre-exposure ÷ 2^EV); the eye's height over the sea and over the ground, the local
   * up and the radius of curvature from the near body's WGS84 figure (patchGeodetic, geoidN, heightOverGround). The mesh's lines are
   * drawn only for the structure mode (TerrainRaster.encodeWire: 2.4 ms on the M1 Max). Its copy of the image let go once the scan
   * is off.
   */
  private drawScan(enc: GPUCommandEncoder, t: Target, s: Settings) {
    const sp = this.scanPass;
    const v = this.scan;
    this.scanDrawn = false;
    if (!sp) return;
    if (!v?.active) {
      sp.release();
      this.scanLoadSeen.clear();
      this.scanLoad = null;
      this.scanFronts = null;
      this.scanSpace = null;
      return;
    }
    if (!sp.ready || !this.lastCam || t !== this.live) return;
    const u = t.taau?.on ? t.taau : null;
    const W = u ? u.w : t.width;
    const H = u ? u.h : t.height;
    const ev = this.ev(s);
    const cam = this.stage0View(s, W, H, 2, 0, 0, preExposure(ev) / 2 ** ev, 1);
    const mPerM = 1476.625 * s.massSolar;
    const near = this.lastNear;
    const nb = near ? this.lastBodies[near.index] : undefined;
    let flags = 0;
    let eye: ScanEye | null = null;
    this.scanOnEarth = nb?.id === "earth";
    if (near && nb) {
      flags |= SCAN_FLAGS.body;
      const f = flatteningOf(nb.id);
      const g = patchGeodetic(near, f);
      const a = near.radius * mPerM;
      const earth = nb.id === "earth";
      if (earth) flags |= SCAN_FLAGS.earth;
      if (earth && this.stage0?.outlinesReady) flags |= SCAN_FLAGS.outlines;
      // (positions over the ellipsoid; the heights the scanner shows over the sea — h − N —, as the altimeters)
      const N = earth ? geoidN(g.lat, g.lon) : 0;
      const hEll = g.h * a;
      const agl = solarBody(nb.id) ? heightOverGround(nb.id, bodyEye(near).map((x) => x * near.radius) as Vec3) : hEll;
      eye = { height: hEll - N, agl, up: g.up, radius: curvatureRadius(a, f, g.lat) };
    }
    const modes = new Set<string>();
    if (v.wave) modes.add(v.wave.mode);
    if (v.held > 0) modes.add(v.mode);
    let raster: ScanRaster | null = null;
    const distance = this.rasterPrimaryOn ? (this.terrainRaster?.distanceTexture() ?? null) : null;
    const identity = distance ? (this.terrainRaster?.surfaceTextures()?.identity ?? null) : null;
    if (distance && identity) {
      flags |= SCAN_FLAGS.raster;
      const wire = modes.has("structure")
        ? (this.terrainRaster?.encodeWire(enc, (label, descriptor) => this.prof.pass(label, descriptor))?.wire ?? null)
        : null;
      if (wire) flags |= SCAN_FLAGS.wire;
      raster = { wire, distance, identity };
    }
    const craft = eye && nb?.id === "earth" && this.scanCraft !== null ? this.scanCraft : null;
    if (craft !== null) flags |= SCAN_FLAGS.taws;
    if (this.scanDebug) flags |= SCAN_FLAGS.debug;
    const kernel = this.stage0Now ? 2 : this.skyWaiting ? 3 : this.standInsNow.size > 0 ? 1 : 0;
    // (SC3: the load map, the frames the load mode shows over the Earth — each tile level's window and its tiles' states)
    let load: ScanFrame["load"] = null;
    // (also in the structure mode: the aimed point's tiles' levels — the ground's detail there, SC2 — read back with the samples)
    if ((modes.has("load") || modes.has("structure")) && nb?.id === "earth") {
      const m = buildLoadMap(this.earthTiles.loadLevels(), performance.now(), this.scanLoadSeen, this.scanLoadBufs);
      sp.writeLoad(m.texels, m.table);
      flags |= SCAN_FLAGS.load;
      load = { levels: m.count, waiting: m.counts.waiting ?? 0, inFlight: m.counts.inFlight ?? 0, failed: m.counts.failed ?? 0 };
      this.scanLoad = m.counts;
    } else this.scanLoad = null;
    // (SC6: the space mode's figures — the hole's rings from the camera's r, aberrated by its motion; the orbit flown about the body
    // near, its prograde, the body's sphere of influence — scanner/space.ts; the hole's side far from a planet: the prograde the
    // motion's against the ZAMO)
    let space: Pick<ScanFrame, "rings" | "orbitPoints" | "prograde" | "soi" | "hole"> = {};
    if (modes.has("space")) {
      const c = this.lastCam;
      if (c.region === "hole") {
        space.rings = { dir: aberrate([-1, 0, 0], c.beta), sines: holeRings(c.r, s.spin) };
        space.hole = holeFrame(c.r, c.theta, s.spin);
      }
      const o = this.scanOrbit;
      const f = o && near && nb?.id === o.body ? orbitFigures(o, near, this.scanSpacePts) : null;
      if (f) {
        sp.writeSpace(f.points);
        space = { ...space, orbitPoints: f.count, prograde: f.prograde, soi: f.soiSine };
      } else if (c.region === "hole" && c.speed > 1e-9) {
        const b = Math.hypot(...c.beta);
        space.prograde = [c.beta[0] / b, c.beta[1] / b, c.beta[2] / b];
      }
      flags |= SCAN_FLAGS.space;
    }
    this.scanSpace = modes.has("space")
      ? {
          orbitPoints: space.orbitPoints ?? 0,
          rings: !!space.rings,
          prograde: !!space.prograde,
          soi: space.soi ?? 0,
          ergosphere: !!space.hole,
          field: !space.hole && !!near && (flags & SCAN_FLAGS.body) !== 0,
        }
      : null;
    this.scanDrawn = sp.encode(
      enc,
      u ? u.out : t.hdr,
      cam,
      {
        view: v,
        eye,
        craft,
        intensity: s.scannerIntensity,
        depthW: t.width,
        depthH: t.height,
        mPerM,
        flags,
        kernel,
        load,
        ...space,
        time: performance.now() / 1000,
        frame: this.frameStamp,
      },
      t.sceneDepth,
      raster,
      // (the flown craft where it went into the scene: never covered)
      s.ship ? this.ship.sceneMaskOf(t.hdr) : null,
      this.prof.pass("scanner"),
    );
    const fl = sp.floats;
    if (this.scanDrawn) this.scanFronts = { waveR: fl[0]!, waveWidth: fl[1]!, heldR: fl[15]! };
  }
  /** C4: appearing since [ms] (-1: not); disappearing since (-1: not), its ring's sweep since, after that [ms] (-1: the hold) */
  private stage0InAt = -1;
  private stage0OutAt = -1;
  private stage0SweepAt = -1;
  /** C4: the stage's backdrop left over the scene this frame (0 … 1) — the light meter does not read it while it shows */
  private stage0Backdrop = 0;
  /** C4, a lever of measure: the transitions' clock (1; 0.2 five times slower — captures of their frames) */
  stage0Pace = 1;
  /** PLAN-SCANNER-AAA — the scanner's view this frame (main.ts from scanner/state.ts): its pulse, its held scan, its mode; null or
   *  inactive: no pass */
  scan: ScanView | null = null;
  /** PLAN-SCANNER-AAA SC4: the flown craft's height over the sea [m] (main.ts, jetFigures) — TAWS's reference; null: not flying */
  scanCraft: number | null = null;
  /** SC1: the scanner's pass (scanner/pass.ts, shaders/scanner.wgsl) */
  scanPass: ScanPass | null = null;
  /** SC6: what the space mode drew at its last frame — the orbit's points, the hole's rings, the prograde, the SOI's sine; null none */
  scanSpace: {
    orbitPoints: number;
    rings: boolean;
    prograde: boolean;
    soi: number;
    /** about the hole: the ergosphere's and the horizon's outlines, the bent sky's grid */
    ergosphere: boolean;
    /** about a body: its field's lines and equipotentials */
    field: boolean;
  } | null = null;
  /** SC2, SC4, SC5: the view's samples the scanner's pass read back (scanner/samples.ts — the aimed point, the summits, the buildings),
   *  and when their frame was drawn; null: the scan off, or none read yet */
  get scanSamples() {
    return this.scan?.active ? (this.scanPass?.sampled ?? null) : null;
  }
  /** SC4: the scan's near body the Earth at its last frame (the strip's ground under the view: its uniform's eye) */
  scanOnEarth = false;
  /** SC5: the scan's fronts at the last frame it drew (scanner/labels.ts — the overlay's ident labels); null none */
  scanFronts: ScanFronts | null = null;
  /** SC6: the craft's state about its body (main.ts, scanner/orbit-state.ts) — the space mode's orbit; null none */
  scanOrbit: ScanOrbitState | null = null;
  private scanSpacePts = new Float32Array(SCAN_SPACE_POINTS * 4);
  /** SC1, a lever of measure: each pixel coloured by where its distance came from (shaders/scanner.wgsl SF_DEBUG) */
  scanDebug = false;
  /** SC1: the scan drawn this frame (its pass dispatched) — read by the e2e and `__bh.scanner.state()` */
  scanDrawn = false;
  /** SC3: the load map's tiles counted at the last frame it showed (scanner/load-map.ts) — the strip's legend, the e2e's; null none */
  scanLoad: Record<string, number> | null = null;
  private scanLoadSeen = new Map<string, number>();
  private scanLoadBufs = {
    texels: new Uint8Array(LOAD_MAP_W * LOAD_MAP_ROWS * 4),
    table: new Float32Array(LOAD_MAP_ROWS * LOAD_LEVEL_FLOATS),
  };
  /** PLAN-REGLAGES-MACHINES D1: the environment's signals the renderer holds — the body the view is near and the eye's height over
   *  its sphere [km], the sea drawn this frame, the far buildings resident round the eye (quality/environment.ts) */
  envSignals(): { near: string | null; altKm: number; sea: boolean; buildings: number } {
    const n = this.lastNear;
    return {
      near: n ? (this.lastBodies[n.index]?.id ?? null) : null,
      altKm: n ? ((n.distance - n.radius) * M_METRES) / 1e3 : Number.POSITIVE_INFINITY,
      sea: this.seaSurfaceDrawn,
      buildings: this.buildingFar?.recordsResident() ?? 0,
    };
  }
  private rtMissing = false;
  /** C5 — D7: the world cannot be shown — the last realtime trace drew stage 0 or nothing (the image held) — the flight held by it */
  get sceneMissing(): boolean {
    return this.rtMissing;
  }
  /** C4: stage 0 going off the scene's image come back — its lines held over it, then swept off */
  get stage0Fading(): boolean {
    return this.stage0OutAt >= 0;
  }
  /** C4: where stage 0 stands — appearing, drawn, its lines held over the scene, swept off, or none */
  get stage0Phase(): "appearing" | "stage" | "holding" | "sweeping" | null {
    if (this.stage0OutAt >= 0) return this.stage0SweepAt < 0 ? "holding" : "sweeping";
    if (this.stage0Now) return this.stage0InAt >= 0 ? "appearing" : "stage";
    return null;
  }
  /** the light meter left alone this frame: stage 0's own image drawn, or its backdrop still over the scene (C4 — its exposure the
   *  scene's: the meter reading the stage's dark image took the exposure down 6 stops, ~8 s of a black scene after it, 18 Dec 2026) */
  private get stage0Covers(): boolean {
    return this.stage0Now || this.stage0Backdrop > 0.1;
  }
  private drawStage0(enc: GPUCommandEncoder, t: Target, s?: Settings): boolean {
    const st = this.stage0;
    if (!this.stage0On || !st?.ready || !this.lastCam || !s || t !== this.live) return false;
    if (!this.stage0Prev) this.stage0EV = this.ev(s);
    // (C4: appearing over the last image shown — copied at its first frame —, then alone)
    let phase: Stage0Phase = 0;
    let ring = 0;
    const now = performance.now();
    if (!this.stage0Prev) {
      this.stage0OutAt = -1;
      this.stage0InAt = now;
      st.captureUnder(enc, t.hdr, t.width, t.height);
    }
    if (this.stage0InAt >= 0) {
      const k = ((now - this.stage0InAt) * this.stage0Pace) / STAGE0_IN_MS;
      if (k >= 1) {
        this.stage0InAt = -1;
        st.releaseUnder();
      } else {
        phase = 1;
        ring = stage0RingRadius(k, t.width / Math.max(1, t.height), STAGE0_IN_TAIL);
      }
    }
    const wire = this.encodeStage0Wire(enc);
    // (into accum: radiance — the resolve pre-exposes it, post.wgsl R.f.x — its colours shown as written under the stage's EV; the
    // image under it, the hdr's — pre-exposed — brought back to radiance)
    const view = this.stage0View(s, t.width, t.height, phase, 1, ring, 2 ** -this.stage0EV, 1 / preExposure(this.stage0EV));
    const drawn = st.encode(enc, t, view, this.prof.pass("stage 0"), wire);
    this.stage0Now = drawn;
    return drawn;
  }
  /** (D27, style 1: the Earth's raster drawn this frame — its patch and rings — drawn again as their edges, before the stage reads them) */
  private encodeStage0Wire(enc: GPUCommandEncoder) {
    const wire =
      this.stage0Style === 1
        ? (this.terrainRaster?.encodeWire(enc, (label, descriptor) => this.prof.pass(label, descriptor)) ?? null)
        : null;
    this.stage0WireNow = !!wire;
    return wire;
  }
  /** what stage 0 draws from: the camera of the last writeParams, its near body (lastNear), the hole; an image of width × height */
  private stage0View(
    s: Settings,
    width: number,
    height: number,
    phase: Stage0Phase,
    fade: number,
    ring: number,
    gain: number,
    underScale: number,
  ) {
    const cam = this.lastCam!;
    const near = this.lastNear;
    const nb = near ? this.lastBodies[near.index] : undefined;
    return {
      width,
      height,
      frame: this.frameStamp,
      right: cam.right as [number, number, number],
      up: cam.up as [number, number, number],
      fwd: cam.fwd as [number, number, number],
      tanH: Math.tan((s.fov * Math.PI) / 360),
      near,
      body: nb ? stage0Look(nb.id, bodyHasAir(nb.kind, nb.surface)) : undefined,
      holeR: cam.region === "hole" ? cam.r : null,
      gain,
      underScale,
      time: this.lastTime,
      shutters: s.ship ? this.shutters : 0,
      phase,
      fade,
      ring,
      style: this.stage0Style,
      earth: nb?.id === "earth",
      mPerM: 1476.625 * s.massSolar,
    };
  }

  private rasterStandIn(key: number, kind: string): GPUComputePipeline | null {
    if (
      kind !== "shadeMark" &&
      kind !== "shadeLite" &&
      kind !== "shadeWater" &&
      kind !== "shadeWaterOpen" &&
      kind !== "shadeStars" &&
      kind !== "discs" &&
      kind !== "clouds"
    )
      return null;
    let best: GPUComputePipeline | null = null;
    let bestN = -1;
    for (const [k, v] of this.variants) {
      if (k >>> 16 !== key >>> 16 || (k & FEATURE_TERRAIN_RASTER) === 0 || !v.shadeLite || !v.shadeMark || !v[kind]) continue;
      let n = 0;
      for (let b = k & key & 0xffff; b; b &= b - 1) n++;
      // (later in the map: used more lately — ties go to it)
      if (n >= bestN) {
        bestN = n;
        best = v[kind];
      }
    }
    return best;
  }

  /** whether a key's queued compile is still wanted: its slot kept, the device there, the camera on it —
   *  a scene left, its remaining compiles (minutes each on a slow D3D12 driver) no longer hold the new
   *  scene's back */
  private wanted(key: number, slot: unknown) {
    return () =>
      this.variants.get(key) === slot && !this.lost && (key === this.cameraKey || key === this.aheadKey || this.anticipation.has(key));
  }

  /** a key's realtime kernel is there — its own, an earlier scene's covering it, or the general one (every
   *  feature in: it draws the scene while the specialised compiles, as before the bits were held) —, or never will
   *  be (its compile failed or hung). Waiting for the specialised kernel itself held the scenery back for minutes
   *  on a cold shader cache (32 s for its main entry, 23 s for its probe, queued behind others) */
  /** a raster key's shading kernels are there too (its own or a covering key's), or never will be: the surface's and the
   *  scenery's bits switched on before them gave the raster up for their compile — a minute and more on an M1, the near
   *  Earth traced in blocks meanwhile: sharp in flight until the buildings came, then a mush */
  private rasterReady(key: number) {
    if ((key & FEATURE_TERRAIN_RASTER) === 0) return true;
    const v = this.variants.get(key);
    if (v?.failed) return true;
    const has = (kind: "shadeLite" | "shadeWater") => !!v?.[kind] || !!this.coveringVariant(key, kind);
    return has("shadeLite") && (!this.earthRasterKey(key) || has("shadeWater"));
  }
  /** a raster key whose near body is the Earth — or any (nearKinds off) —: the sea's, the clouds', the stars' and the discs' kernels
   *  are its alone; another world's raster runs shadeLite and shadeMark, those were compiled for it and never drawn */
  private earthRasterKey(key: number) {
    return (key & FEATURE_TERRAIN_RASTER) !== 0 && nearKindOfKey(key) <= 1;
  }
  /** shadeLite with its finishing pass (withLiteSplit): the finishing pass compiled first, the pair kept together — a shadeLite
   *  without its own would leave its pixels unfinished */
  private async liteWithFinish(
    key: number,
    slot: { shadeLiteFinish: GPUComputePipeline | null; shadeLiteLight: GPUComputePipeline | null },
    compile: (entry: "shadeLite" | "shadeLiteFinish" | "shadeLiteLight") => Promise<GPUComputePipeline | null>,
  ): Promise<GPUComputePipeline | null> {
    // (its tiles' two small pipelines asked now, in long before it)
    if (liteByTiles(key)) this.liteTiles ??= new LiteTiles(this.device, this.paramBuf, PARAMS.runways, PARAMS.wake);
    const fin = slot.shadeLiteFinish ?? (await compile("shadeLiteFinish"));
    slot.shadeLiteFinish = fin;
    if (!fin) return null;
    // (deferred — tracer-source.ts withLiteDeferred —: its light's kernel too, before the material's is used)
    let light: GPUComputePipeline | null = null;
    if (this.liteDeferred) {
      light = slot.shadeLiteLight ?? (await compile("shadeLiteLight"));
      slot.shadeLiteLight = light;
      if (!light) return null;
    }
    const lite = await compile("shadeLite");
    // (the pipeline may be another key's already — pipelineMemo —, its bare ground's kernel in: kept)
    if (lite) {
      const had = this.liteFinishOf.get(lite);
      this.liteFinishOf.set(lite, { finish: fin, light, tiles: liteByTiles(key), bare: had?.bare ?? null, under: had?.under ?? null });
    }
    return lite;
  }
  /** a material's kernel's companions: its finishing pass, its light's; whether it is launched over the screen's tiles (trace.wgsl
   *  LITE_TILES), the bare ground's kernel beside it once compiled — the whole one shades every tile until then */
  private liteFinishOf = new WeakMap<
    GPUComputePipeline,
    {
      finish: GPUComputePipeline;
      light: GPUComputePipeline | null;
      tiles: boolean;
      bare: { material: GPUComputePipeline; light: GPUComputePipeline | null } | null;
      /** the kernel of the tiles under the near sea's image, once compiled; the bare ground's shades them until then */
      under: GPUComputePipeline | null;
    }
  >();
  /** the ground's tiles sorted: the bare ones to their lighter kernel (system/lite-tiles.ts) */
  private liteTiles: LiteTiles | null = null;
  /** a measuring lever: false, every tile to the whole kernel */
  liteBareOn = true;
  /** a measuring lever: false, the tiles under the near sea's image left to the bare ground's kernel, as before 31 Dec 2026 */
  liteUnderOn = true;
  /** whether a key's ground wants the kernel of the tiles under the near sea's image: that image there, hiding something */
  private liteUnderWanted(key: number) {
    return this.liteUnderOn && liteByTiles(key) && (this.nearSea?.covers ?? 0) > 0;
  }
  /** the last frame's tiles by kernel, read back (a diagnostic: probes/earth-views-ab) */
  async liteTileCounts(): Promise<{ bare: number; rest: number; under: number; all: number } | null> {
    const l = this.live?.liteTiles;
    if (!l) return null;
    const stage = this.device.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(l.out, 32, stage, 0, 8);
    enc.copyBufferToBuffer(l.low, 32, stage, 8, 8);
    this.device.queue.submit([enc.finish()]);
    await stage.mapAsync(GPUMapMode.READ);
    const [bare, rest, under] = new Uint32Array(stage.getMappedRange().slice(0));
    stage.destroy();
    // (under: those tried there first, the ones it left counted among the bare too)
    return { bare: bare!, rest: rest!, under: under!, all: l.n };
  }
  /** a water kernel with its finishing pass (the staged water's E2 — tracer-source.ts withWaterReflDeferred): where the sea's
   *  reflections are deferred, shadeWaterFinish compiled first and kept with it — the water's pixels would be left without their
   *  reflections and their air otherwise —; shadeLiteFinish finishes them where they are not */
  private async waterWithFinish(
    slot: { shadeWaterFinish: GPUComputePipeline | null },
    water: () => Promise<GPUComputePipeline | null>,
    compile: (entry: "shadeWaterFinish") => Promise<GPUComputePipeline | null>,
  ): Promise<GPUComputePipeline | null> {
    if (!this.waterReflDefer) return water();
    const fin = slot.shadeWaterFinish ?? (await compile("shadeWaterFinish"));
    slot.shadeWaterFinish = fin;
    if (!fin) return null;
    const w = await water();
    if (w) this.waterFinishOf.set(w, fin);
    return w;
  }
  private waterFinishOf = new WeakMap<GPUComputePipeline, GPUComputePipeline>();
  /**
   * PLAN-RENDU-VIDEO-AAA RV6 (D3) — the water at full rate: every water pixel shaded each frame, the game's checkerboard off (trace.wgsl
   * WATER_HALF false, a thread a pixel). The Studio's films only (its Maximal tier), set while one renders: the game keeps its half rate
   * (J5-R2). Its kernels — shadeWater, shadeWaterOpen and their finishing pass compiled so — a key's own, made the first frame that asks
   * them, the half-rate ones drawing meanwhile (a stand-in told: the film waits for them).
   */
  waterFullRate = false;
  private waterFull = new Map<
    number,
    {
      shadeWater: GPUComputePipeline | null;
      shadeWaterOpen: GPUComputePipeline | null;
      shadeWaterFinish: GPUComputePipeline | null;
      busy: boolean;
      failed: boolean;
    }
  >();
  /** The water's kernel this frame: the half-rate one, or — waterFullRate — the full-rate one once it is in (asked the first time). */
  private waterKernel(kind: "shadeWater" | "shadeWaterOpen"): GPUComputePipeline | null {
    const half = this.traceVariant(kind);
    if (!this.waterFullRate || !half) return half;
    const key = this.featureKey;
    let f = this.waterFull.get(key);
    if (!f) {
      f = { shadeWater: null, shadeWaterOpen: null, shadeWaterFinish: null, busy: false, failed: false };
      this.waterFull.set(key, f);
      // (a key or two: a film's — the others dropped)
      if (this.waterFull.size > 4) this.waterFull.delete(this.waterFull.keys().next().value!);
    }
    const own = f[kind];
    if (own) return own;
    if (!f.busy && !f.failed) void this.waterFullCompile(key, f, kind);
    if (key === this.featureKey) this.standInsNow.add(`${kind} (${t("full rate")}: stand-in)`);
    return half;
  }
  private async waterFullCompile(
    key: number,
    f: NonNullable<ReturnType<Renderer["waterFull"]["get"]>>,
    kind: "shadeWater" | "shadeWaterOpen",
  ) {
    f.busy = true;
    try {
      const compile = (entry: "shadeWater" | "shadeWaterOpen" | "shadeWaterFinish") => this.timedVariant(key, entry, false, true);
      f[kind] = await this.waterWithFinish(f, () => compile(kind), compile);
      if (!f[kind]) f.failed = true;
      // (the open sea's with it — the film's first frame waits for both, not for the second as the open sea comes into view: a frame
      // of its sea drawn by the half-rate stand-in, the e2e studio-rv6's first pass)
      else if (kind === "shadeWater" && this.seaWaterOpenOn && !f.shadeWaterOpen)
        f.shadeWaterOpen = await this.waterWithFinish(f, () => compile("shadeWaterOpen"), compile);
    } catch (e) {
      f.failed = true;
      gpuDiagnostics.record(
        "optional-pipeline-failure",
        `water at full rate (${kind}), features ${key}: ${String((e as Error)?.message ?? e)}`,
      );
    } finally {
      f.busy = false;
    }
  }
  /** the sea's reflections out of the water's kernels (the staged water's E2): where the device takes the deferred ground's record */
  private get waterReflDefer() {
    return this.liteDeferred;
  }
  private waterLayout!: GPUPipelineLayout;
  private waterGroup1Layout!: GPUBindGroupLayout;
  private waterFinishLayout!: GPUPipelineLayout;
  private waterFinishGroup1Layout!: GPUBindGroupLayout;
  /** shadeLite's material and light in two kernels (tracer-source.ts withLiteDeferred): the device takes the record's textures */
  private liteDeferred = false;
  private liteMatLayout!: GPUPipelineLayout;
  private liteMatGroup1Layout!: GPUBindGroupLayout;
  private liteLightLayout!: GPUPipelineLayout;
  private liteLightGroup1Layout!: GPUBindGroupLayout;
  /** shadeLite's pipeline layout: the tracer's, its group 1 with liteOut (tracer-source.ts withLiteSplit) */
  private liteLayout!: GPUPipelineLayout;
  private liteGroup1Layout!: GPUBindGroupLayout;
  /** shadeLite's group 1 for a target (the far field's LUT or its stand-ins, the aerial table, liteOut) and its finishing pass's
   *  (liteOut read where the LUT is bound) */
  private liteBinds(t: Target): {
    lite: GPUBindGroup;
    finish: GPUBindGroup;
    mat?: GPUBindGroup;
    light?: GPUBindGroup;
    water?: GPUBindGroup;
    waterFinish?: GPUBindGroup;
  } {
    if (!t.liteOut || t.liteOut.width !== t.width || t.liteOut.height !== t.height) {
      t.liteOut?.destroy();
      t.liteOut = this.device.createTexture({
        label: "earth lite: its surfaces (liteOut)",
        size: [t.width, t.height],
        format: LITE_OUT_FORMAT,
        usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
      });
      for (const m of t.liteMat ?? []) m.destroy();
      t.liteMat = this.liteDeferred
        ? LITE_MAT_OUT.map((_, i) =>
            this.device.createTexture({
              label: `earth lite: material record ${i}`,
              size: [t.width, t.height],
              format: "rgba32float",
              usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
            }),
          )
        : undefined;
      t.liteBinds = undefined;
    }
    const lutKey = t.lut?.tex[0] ?? null;
    if (!t.liteBinds || t.liteBinds.lut !== lutKey) {
      this.liteStandIns ??= [
        this.device.createTexture({ size: [1, 1], format: "rgba32float", usage: GPUTextureUsage.TEXTURE_BINDING }),
        this.device.createTexture({ size: [1, 1], format: "r32float", usage: GPUTextureUsage.TEXTURE_BINDING }),
      ];
      const lt = t.lut ? t.lut.tex : this.liteStandIns;
      t.liteBinds = {
        lut: lutKey,
        lite: this.device.createBindGroup({
          label: "earth lite: group 1",
          layout: this.liteGroup1Layout,
          entries: [
            { binding: 2, resource: lt[0]!.createView() },
            { binding: 3, resource: lt[1]!.createView() },
            ...this.aerialRead(),
            { binding: LITE_OUT_BINDING, resource: t.liteOut.createView() },
          ],
        }),
        ...(this.liteDeferred && t.liteMat
          ? {
              mat: this.device.createBindGroup({
                label: "earth lite (deferred): material's group 1",
                layout: this.liteMatGroup1Layout,
                entries: [
                  { binding: 2, resource: lt[0]!.createView() },
                  { binding: 3, resource: lt[1]!.createView() },
                  ...this.aerialRead(),
                  ...LITE_MAT_OUT.map((b, i) => ({ binding: b, resource: t.liteMat![i]!.createView() })),
                ],
              }),
              light: this.device.createBindGroup({
                label: "earth lite (deferred): light's group 1",
                layout: this.liteLightGroup1Layout,
                entries: [
                  { binding: 2, resource: lt[0]!.createView() },
                  { binding: 3, resource: lt[1]!.createView() },
                  ...this.aerialRead(),
                  ...LITE_MAT_IN.map((b, i) => ({ binding: b, resource: t.liteMat![i]!.createView() })),
                  { binding: LITE_OUT_BINDING, resource: t.liteOut!.createView() },
                ],
              }),
              water: this.device.createBindGroup({
                label: "earth water (reflections deferred): group 1",
                layout: this.waterGroup1Layout,
                entries: [
                  { binding: 2, resource: lt[0]!.createView() },
                  { binding: 3, resource: lt[1]!.createView() },
                  ...this.aerialRead(),
                  { binding: LITE_OUT_BINDING, resource: t.liteOut!.createView() },
                  ...LITE_MAT_OUT.slice(0, WATER_REFL_RECORD).map((b, i) => ({ binding: b, resource: t.liteMat![i]!.createView() })),
                ],
              }),
              waterFinish: this.device.createBindGroup({
                label: "earth water: finishing's group 1 (reflections)",
                layout: this.waterFinishGroup1Layout,
                entries: [
                  { binding: 2, resource: t.liteOut!.createView() },
                  { binding: 3, resource: this.liteStandIns![1]!.createView() },
                  ...this.aerialRead(),
                  ...LITE_MAT_IN.slice(0, WATER_REFL_RECORD).map((b, i) => ({ binding: b, resource: t.liteMat![i]!.createView() })),
                ],
              }),
            }
          : {}),
        finish: this.device.createBindGroup({
          label: "earth lite: finishing's group 1",
          layout: this.lutReadLayout,
          entries: [
            { binding: 2, resource: t.liteOut.createView() },
            { binding: 3, resource: this.liteStandIns[1]!.createView() },
            ...this.aerialRead(),
          ],
        }),
      };
    }
    return t.liteBinds!;
  }
  private liteStandIns: GPUTexture[] | null = null;
  private detailSampler!: GPUSampler;
  private kernelReady(key: number) {
    if (key === FEATURES_ALL || this.tracePipeline) return true;
    const v = this.variants.get(key);
    return !!v?.rt || !!v?.failed || !!v?.rtGivenUp || !!this.coveringVariant(key, "rt");
  }

  /** the realtime kernel first, then its probe — then the general kernel, the later scenes' fallback —,
   *  and its LUT once the first image is on screen; the quality cascade only when a still view asks for
   *  it — five specialised compiles of a 6 362-line kernel are tens of seconds of GPU process, not spent
   *  while the player flies (plan §2.2-F). What is already there is not compiled again. */
  private realtimeCascade(key: number, slot: NonNullable<ReturnType<Renderer["variants"]["get"]>>) {
    slot.busy = true;
    const current = this.wanted(key, slot);
    // (the image's own kernels — the trace's, the raster's shading, its clouds, the probe — urgent: ahead of a quality kernel
    // a pause queued; the LUT and the aerial table after them, as queued)
    type Entry =
      | "main"
      | "env"
      | "lut"
      | "aerial"
      | "shadeMark"
      | "shadeLite"
      | "shadeLiteBare"
      | "shadeLiteUnder"
      | "shadeLiteFinish"
      | "shadeLiteLight"
      | "shadeLiteLightBare"
      | "shadeWater"
      | "shadeWaterOpen"
      | "shadeWaterFinish"
      | "shadeStars"
      | "discs"
      | "clouds"
      | "skyFill";
    // (each entry compiled once in this cascade: one started ahead — compileParallel — is the one its step then waits for)
    const started = new Map<Entry, Promise<GPUComputePipeline | null>>();
    const compile = (entry: Entry, onStall?: () => void) => {
      const was = started.get(entry);
      if (was) return was;
      const p = this.variantQueue.run(
        current,
        () => this.timedVariant(key, entry),
        onStall,
        // (a key compiled ahead — the scenery's, the surfaces' coming — not urgent until it is the frame's: the frame's own
        // raster kernels went after its tracer, 102 s on an M1 Max, the near Earth traced meanwhile)
        () => entry !== "lut" && entry !== "aerial" && key === this.featureKey,
        // (the frame's own compiles pass a running one that is not — the title's probe, a LUT, a key compiled ahead — in a
        // second slot)
        true,
      );
      started.set(entry, p);
      return p;
    };
    // (a machine that compiles slowly — compileParallel —: the long kernels that come after main started beside it, each still
    // taken at its step, in the same order: on louis-pc the Earth's came one after another, main 121 s, env 43, shade 87, discs 29)
    const ahead = () => {
      if (this.compileParallel() <= 1) return;
      if (!slot.env) void compile("env");
      if (R && !slot.discs && this.discsOwn(key)) void compile("discs");
    };
    const R = (key & FEATURE_TERRAIN_RASTER) !== 0;
    const earth = this.earthRasterKey(key);
    // (the raster's kernels the image needs — the material, its water, the marks, the stars, the clouds: seconds each; another
    // world's: the material and the marks)
    const rasterEarly = async () => {
      if (!R) return;
      if (!slot.shadeLite) slot.shadeLite = await this.liteWithFinish(key, slot, compile);
      if (!slot.shadeWater && earth) slot.shadeWater = await this.waterWithFinish(slot, () => compile("shadeWater"), compile);
      if (!slot.shadeMark) slot.shadeMark = await compile("shadeMark");
      if (!earth) return;
      if (!slot.shadeStars) slot.shadeStars = await compile("shadeStars");
      if (!slot.clouds && this.cloudPass) slot.clouds = await compile("clouds");
    };
    // (… and one it can wait for: the discs' own kernel — main draws them meanwhile)
    const rasterLate = async () => {
      if (!earth) return;
      // (the bare ground's material, lighter: the whole kernel shades its tiles meanwhile)
      // (its light's too — deferred —; the two put to use together: a tile its material alone would stay unlit)
      if (liteByTiles(key) && (!slot.shadeLiteBare || (this.liteDeferred && !slot.shadeLiteLightBare))) {
        slot.shadeLiteBare ??= await compile("shadeLiteBare");
        if (this.liteDeferred) slot.shadeLiteLightBare ??= await compile("shadeLiteLightBare");
        const pair = slot.shadeLite && this.liteFinishOf.get(slot.shadeLite);
        if (pair && slot.shadeLiteBare && (!this.liteDeferred || slot.shadeLiteLightBare))
          pair.bare = { material: slot.shadeLiteBare, light: slot.shadeLiteLightBare };
      }
      // (the ground hidden under the near sea: where that sea is drawn alone, one kernel less elsewhere)
      if (this.liteUnderWanted(key) && !slot.shadeLiteUnder) {
        slot.shadeLiteUnder = await compile("shadeLiteUnder");
        const pair = slot.shadeLite && this.liteFinishOf.get(slot.shadeLite);
        if (pair && slot.shadeLiteUnder) pair.under = slot.shadeLiteUnder;
      }
      if (!slot.discs && this.discsOwn(key)) slot.discs = await compile("discs");
      // (the open sea's water — PLAN-MER-WEBGPU S3 —: shadeWater shades every pixel meanwhile)
      if (!slot.shadeWaterOpen && this.seaWaterOpenOn)
        slot.shadeWaterOpen = await this.waterWithFinish(slot, () => compile("shadeWaterOpen"), compile);
    };
    const run = async () => {
      // (the raster's first kernels before the tracer only when something already draws this key's trace — the general
      // kernel, or another key's covering it: the near Earth, the scene's look, comes first then. Otherwise the trace's own
      // kernel first: nothing draws the scene before it — another key's tracer that does not cover this one does not)
      const rasterFirst = R && (!!this.tracePipeline || !!this.coveringVariant(key, "rt"));
      if (rasterFirst) await rasterEarly();
      // (nothing to draw it until main — two minutes on a Windows PC, its driver's compile and DXC's, at every launch: the
      // browser's cache does not keep it there —: the material and the waiting sky first, seconds, an image meanwhile)
      else if (R && this.skyFillOn) {
        if (!slot.shadeLite) slot.shadeLite = await this.liteWithFinish(key, slot, compile);
        if (!slot.skyFill) slot.skyFill = await compile("skyFill");
        // (its clouds — the cloud pass, seconds —: the waiting sky's, the ground's, and the Sun behind them)
        if (!slot.clouds && this.cloudPass && earth) slot.clouds = await compile("clouds");
      }
      if (!slot.rt) {
        const main = compile("main", () => (slot.rtGivenUp = true));
        ahead();
        slot.rt = await main;
        // (B4: the calibration carried on by its compiles, not by frames — a title held still draws none, and the next key waited
        // for an image that never came; 16 Dec 2026, the first-launch probe)
        if (this.calibrationTodo.length || this.menuTodo.length) this.calibrationTick();
        if (!slot.rt) return;
      }
      // (the raster's primary visibility: its kernels right after the image's — the trace leaves the patch's pixels to them)
      if (!rasterFirst) await rasterEarly();
      if (!slot.env) {
        slot.env = await compile("env");
        if (!slot.env) return;
      }
      await rasterLate();
      this.startGeneralWhenIdle();
      await this.firstImage;
      await this.backgroundFree();
      if (!slot.lut && (key & LUT_BLOCKERS) === 0) slot.lut = await compile("lut");
      // (the aerial perspective's table: a world near the camera — its bodies' bit)
      if (!slot.air && (key & 128) !== 0 && this.aerialOK) slot.air = await compile("aerial");
    };
    void run().then(
      () => (slot.busy = false),
      (e) => {
        slot.busy = false;
        slot.failed = true;
        slot.rtGivenUp ||= !slot.rt;
        console.warn("Specialised tracer unavailable:", e);
        void this.generalCompile.start();
      },
    );
  }

  /** the general kernel wanted (the later scenes' fallback), its start held while the frame's own compiles run */
  private generalWanted = false;
  /**
   * The general kernel — every feature, the slowest compile of all on D3D12 (115 s on kerr-mini, minutes on Windows) — started
   * once no compile of the frame's own is waiting or running, and not while the title holds the game: two compiles of this size
   * side by side slowed the scene's own (docs/PLAN-LEAN-TRACER-KERNELS.md P1). The queue's idle hook retries.
   */
  private startGeneralWhenIdle() {
    // (on demand only — P8: the scene's own kernels are what draws it; the general one — every feature, the slowest compile
    // of all — no longer compiled at every start: a scene's failure, the general key asked, an explicit start still compile it)
    if (this.generalOnDemand) return;
    this.generalWanted = true;
    this.maybeStartGeneral();
  }
  /**
   * The general kernel family (every feature: main, env, its quality kernel, its LUTs) compiled only when asked (P8): the
   * fallback of a scene whose own kernels fail, the FEATURES_ALL key, an explicit start (tests, the bench). Before, it was
   * compiled after every start — 5 min of DXC on a Windows PC, in the background of the flight — to draw later scenes while
   * theirs compiled; their own kernels are now a fraction of it. False: as before.
   */
  generalOnDemand = true;
  /**
   * 22 Dec 2026: the frame's own kernels side by side on a machine that compiles slowly — a real compile over COMPILE_SLOW_MS seen
   * (a Windows PC's, at every launch: Chrome keeps no large pipeline there, docs/GRAPHICS-PIPELINE.md §5.5) and the threads for it
   * (COMPILE_PARALLEL_THREADS) —: COMPILE_PARALLEL of them, the long ones after main started beside it (realtimeCascade). Elsewhere
   * one at a time, as before. False: one at a time everywhere (measure lever).
   */
  compileParallelOn = true;
  /** how many of the frame's own compiles may run side by side now (the variant queue's `parallel`) */
  compileParallel() {
    if (!this.compileParallelOn) return 1;
    const threads = typeof navigator !== "undefined" ? (navigator.hardwareConcurrency ?? 0) : 0;
    return this.variantQueue.longestMs > COMPILE_SLOW_MS && threads >= COMPILE_PARALLEL_THREADS ? COMPILE_PARALLEL : 1;
  }
  private maybeStartGeneral() {
    if (!this.generalWanted || this.generalCompile.state !== "idle" || this.lost) return;
    if (this.backgroundHold || this.variantQueue.urgentPending) return;
    void this.generalCompile.start();
  }
  /**
   * Background compiles held (main.ts: while the title screen holds the game): the general kernel, a key's LUT and aerial
   * table wait — the launch that follows compiles its own scene, which they would slow.
   */
  get backgroundHold() {
    return this.bgHold;
  }
  set backgroundHold(on: boolean) {
    if (on === this.bgHold) return;
    this.bgHold = on;
    if (!on) {
      for (const f of this.bgWaiters.splice(0)) f();
      this.maybeStartGeneral();
    }
  }
  private bgHold = false;
  private bgWaiters: (() => void)[] = [];
  private backgroundFree(): Promise<void> {
    return this.bgHold ? new Promise<void>((r) => this.bgWaiters.push(r)) : Promise.resolve();
  }

  private qualityCascade(key: number, slot: NonNullable<ReturnType<Renderer["variants"]["get"]>>) {
    slot.qBusy = true;
    const current = this.wanted(key, slot);
    const compile = (entry: "main" | "lut") => this.variantQueue.run(current, () => this.timedVariant(key, entry, true));
    const run = async () => {
      if (!slot.q) {
        slot.q = await compile("main");
        if (!slot.q) return;
      }
      if (!slot.lutq && (key & LUT_BLOCKERS) === 0) slot.lutq = await compile("lut");
    };
    void run().then(
      () => (slot.qBusy = false),
      (e) => {
        slot.qBusy = false;
        slot.qFailed = true;
        console.warn("Specialised tracer unavailable:", e);
      },
    );
  }

  /** An earlier scene's kernel with every feature of this key compiled in (the general one is the widest
   *  of them): it draws this scene as it would — the extra features are switched off by the params. */
  private coveringVariant(
    key: number,
    kind:
      | "rt"
      | "q"
      | "env"
      | "lut"
      | "lutq"
      | "air"
      | "shadeMark"
      | "shadeLite"
      | "shadeLiteBare"
      | "shadeLiteUnder"
      | "shadeLiteFinish"
      | "shadeLiteLight"
      | "shadeLiteLightBare"
      | "shadeWater"
      | "shadeWaterOpen"
      | "shadeWaterFinish"
      | "shadeStars"
      | "discs"
      | "clouds"
      | "skyFill",
  ): GPUComputePipeline | null {
    // (the same debug views and tuning — the bits from 16 on are ids, not features: none other's constants; the near body's
    // kind — P7 — only in the camera's kernels: elsewhere — a planet's probe, its key without it, on the camera's env —
    // left out of the comparison, and there a kernel for any near body covers a given one)
    const NEAR = NEAR_KIND_MASK << NEAR_KIND_SHIFT;
    const nearMatters = kind === "rt" || kind === "q" || kind === "discs" || kind === "shadeLite" || kind === "shadeLiteFinish";
    const kq = key & ~NEAR;
    const nq = nearKindOfKey(key);
    // (a kernel that compiled out a bit the key needs does not cover it, whatever its own key says — strippedBits)
    const quality = kind === "q" || kind === "lutq";
    const opts = { quality, otherUniverse: !this.otherUniverseOut };
    const need = key & ~strippedBits(key, opts);
    for (const [k, v] of this.variants) {
      if (!v[kind]) continue;
      const kk = k & ~NEAR;
      if ((kk & kq) !== kq || kk >>> 16 !== kq >>> 16) continue;
      if ((strippedBits(k, opts) & need) !== 0) continue;
      const nk = nearKindOfKey(k);
      if (nearMatters && nk !== nq && nk !== 0) continue;
      // (the light probe compiled for the Earth near — envNearKind, EW2's fourth lot —: no other near body's)
      if (kind === "env" && envNearKind(k, opts) !== 0 && envNearKind(k, opts) !== envNearKind(key, opts)) continue;
      return v[kind];
    }
    // (none by the keys' bits: by the constants the kernels were compiled with — a key's high bits are ids for the debug views
    // and tunings, but the raster's too (FEATURE_TERRAIN_RASTER, FEATURE_RASTER_PRIMARY): a planet's probe, its key without
    // them, found no kernel under another world's raster — its job stuck, the world unlit, PLAN-PLANETES-AAA P1) — the probes'
    // only: a camera kernel covered so would pass for the scene's own (kernelReady), its own never compiled)
    if (kind !== "env") return null;
    const entry = VARIANT_ENTRY[kind];
    const consts = (k: number) =>
      tracerConstants(k, entry, {
        quality,
        rasterHint: this.rasterHint,
        tune: this.tunes.get(tuneOfKey(k)),
        companion: this.leanMain,
        farGround: this.farGround,
        cloudPass: this.cloudPass && this.cloudPassOn,
        coarseProbe: this.coarseProbe,
        otherUniverse: !this.otherUniverseOut,
      });
    const want = consts(key);
    for (const [k, v] of this.variants) {
      if (!v[kind]) continue;
      const nk = nearKindOfKey(k);
      if (nearMatters && nk !== nq && nk !== 0) continue;
      const have = consts(k);
      const covers = Object.entries(want).every(([name, x]) =>
        name.startsWith("HAS_") || name === "NEAR_DETAIL" ? (have[name] ?? 0) >= x : have[name] === x,
      );
      if (covers) return v[kind];
    }
    return null;
  }

  /** mkVariant, its key and compile time in the diagnostic — every one, not only those the first image
   *  waits for: a scene's feature bit switching on in flight (the scenery's 8192) recompiles for seconds (R-M4) */
  private async timedVariant(
    key: number,
    entry:
      | "main"
      | "env"
      | "lut"
      | "aerial"
      | "shadeMark"
      | "shadeLite"
      | "shadeLiteBare"
      | "shadeLiteUnder"
      | "shadeLiteFinish"
      | "shadeLiteLight"
      | "shadeLiteLightBare"
      | "shadeWater"
      | "shadeWaterOpen"
      | "shadeWaterFinish"
      | "shadeStars"
      | "discs"
      | "clouds"
      | "skyFill",
    quality = false,
    /** RV6: the water's kernels at full rate (waterFullRate) */
    full = false,
  ) {
    const t0 = performance.now();
    const label = `${this.compileLabel(key, entry, quality)}${full ? ` (${t("full rate")})` : ""}`;
    this.compiling.set(label, (this.compiling.get(label) ?? 0) + 1);
    if (entry === "main" && !quality) this.mainStartedAt.set(key, t0);
    let p: GPUComputePipeline;
    try {
      try {
        p = await this.mkVariant(key, entry, quality, this.sourceSpecialise, full);
      } catch (e) {
        // (the specialised source rejected — a pruning the compiler disagrees with —: the pipeline from the whole module, as
        // before, and the diagnostic told: an image rather than none)
        if (!this.sourceSpecialise || this.lost) throw e;
        gpuDiagnostics.record(
          "optional-pipeline-failure",
          `specialised tracer ${entry}, features ${key}: ${String((e as Error)?.message ?? e)}`,
        );
        console.warn("Specialised tracer source rejected, the whole module used:", e);
        p = await this.mkVariant(key, entry, quality, false, full);
      }
    } catch (e) {
      this.noteCompile(`${entry}${quality ? " (quality)" : ""}`, key, t0, false);
      throw e;
    } finally {
      const n = (this.compiling.get(label) ?? 1) - 1;
      if (n > 0) this.compiling.set(label, n);
      else this.compiling.delete(label);
    }
    this.noteCompile(`${entry}${quality ? " (quality)" : ""}`, key, t0, true);
    // (the pace: a large kernel's cold compile — not one out of the browser's cache —, by its source's size)
    const took = (performance.now() - t0) / 1000;
    const kb = this.codeKB.get(`${key}:${entry}:${quality ? 1 : 0}`);
    if ((entry === "main" || entry === "env") && kb && took > 5) {
      this.pace.s += took;
      this.pace.kb += kb;
    }
    const s = took.toFixed(1);
    gpuDiagnostics.record(
      "pipeline-compiled",
      `tracer ${entry}${quality ? " (quality)" : ""}, features ${key}: ${s} s${this.firstFrameDoneAt ? "" : ", before the first image"}`,
    );
    if (!this.firstFrameDoneAt && entry === "main" && !quality) gpuDiagnostics.enter("first-frame");
    return p;
  }

  /** A specialised pipeline of the tracer for a features key (the unused ones compiled out). */
  private mkVariant(
    key: number,
    entryPoint:
      | "main"
      | "env"
      | "lut"
      | "aerial"
      | "shadeMark"
      | "shadeLite"
      | "shadeLiteBare"
      | "shadeLiteUnder"
      | "shadeLiteFinish"
      | "shadeLiteLight"
      | "shadeLiteLightBare"
      | "shadeWater"
      | "shadeWaterOpen"
      | "shadeWaterFinish"
      | "shadeStars"
      | "discs"
      | "clouds"
      | "skyFill",
    quality: boolean,
    specialised = this.sourceSpecialise,
    full = false,
  ): Promise<GPUComputePipeline> {
    const constants = tracerConstants(key, entryPoint, {
      waterFull: full,
      quality,
      rasterHint: this.rasterHint,
      tune: this.tunes.get(tuneOfKey(key)),
      companion: this.leanMain,
      farGround: this.farGround,
      cloudPass: this.cloudPass && this.cloudPassOn,
      coarseProbe: this.coarseProbe,

      otherUniverse: !this.otherUniverseOut,
      waterReflDefer: this.waterReflDefer,
    });
    const ep = tracerEntryPoint(entryPoint);
    // (the same pipeline asked again — another key whose constants are the same: the Earth-raster profile's keys, the
    // scenery's and the surface's bits coming and going —: the one compiled, not a second compile)
    const memoKey = `${entryPoint}|${quality ? 1 : 0}|${specialised ? 1 : 0}|${JSON.stringify(constants)}`;
    const hit = this.pipelineMemo.get(memoKey);
    if (hit) {
      this.pipelineMemo.delete(memoKey);
      this.pipelineMemo.set(memoKey, hit);
      return hit;
    }
    // (the specialised source made off the page's thread — T8b —, then the pipeline compiled)
    const made = (async () => {
      const module = specialised
        ? await this.specialisedModule(constants, ep, `${key}:${entryPoint}:${quality ? 1 : 0}`)
        : this.traceModule;
      return this.device.createComputePipelineAsync({
        // (the loads' trace reads « trace <entry> <key> » as a kernel of the tracer, its key decoded — load/trace.ts pipelineLane)
        label: `trace ${entryPoint}${quality ? " (quality)" : ""} ${key}`,
        layout:
          entryPoint === "clouds"
            ? this.cloudsLayout!
            : entryPoint === "shadeLite"
              ? this.liteDeferred
                ? this.liteMatLayout
                : this.liteLayout
              : entryPoint === "shadeLiteBare" || entryPoint === "shadeLiteUnder"
                ? this.liteDeferred
                  ? this.liteMatLayout
                  : this.liteLayout
                : entryPoint === "shadeLiteLight" || entryPoint === "shadeLiteLightBare"
                  ? this.liteLightLayout
                  : // (the water's — the staged water's first step —: shadeLite's layout, its surface to liteOut for the finishing pass)
                    entryPoint === "shadeWater" || entryPoint === "shadeWaterOpen"
                    ? this.waterReflDefer
                      ? this.waterLayout
                      : this.liteLayout
                    : entryPoint === "shadeWaterFinish"
                      ? this.waterFinishLayout
                      : entryPoint === "main" ||
                          entryPoint === "shadeMark" ||
                          entryPoint === "shadeLiteFinish" ||
                          entryPoint === "shadeStars" ||
                          entryPoint === "skyFill" ||
                          entryPoint === "discs"
                        ? this.mainLayout
                        : entryPoint === "lut"
                          ? this.lutLayout
                          : entryPoint === "aerial"
                            ? this.aerialLayout
                            : this.tracePipeLayout,
        compute: {
          module,
          // (the sky's discs: main's own, its sky's layer and its ground compiled out — DISC_ONLY)
          entryPoint: ep,
          constants,
        },
      });
    })();
    this.pipelineMemo.set(memoKey, made);
    if (this.pipelineMemo.size > 64) this.pipelineMemo.delete(this.pipelineMemo.keys().next().value!);
    made.catch(() => this.pipelineMemo.delete(memoKey));
    return made;
  }
  /** the tracer's specialised pipelines by what defines them (entry, quality, source, constants), most recent last */
  private pipelineMemo = new Map<string, Promise<GPUComputePipeline>>();
  /** the Earth-raster profile on (FEATURE_RASTER_PRIMARY): off, every bit of the key its own compile, as before */
  stableProfiles = true;
  /** the profile's traced kernels lean — the near ground's sub-pixel detail out (NEAR_DETAIL), the raster drawing it (P4);
   *  false: the whole near ground in them, as before */
  leanMain = true;
  /** the Earth's ground past the raster's rings drawn by the raster too (terrain-raster.ts farFs), the profile's main without any of
   *  the near Earth's ground (NEAR_GROUND); false — before the first compile, a comparison —: main marches it, a ray a block */
  farGround = true;
  /** the light probe coarse — the near ground's sub-pixel detail out of env, whatever the scene (P5); false: as before */
  coarseProbe = true;
  /** the Earth-raster profile's kernels without the other universe's code — the wormhole, Gargantua's metric and disk: from
   *  the Earth's low flight never a pixel; a fifth of main, a quarter of env (docs/PLAN-LEAN-TRACER-KERNELS.md, after P10);
   *  false: kept, as before */
  otherUniverseOut = true;

  /** the sky's discs in their own kernel (main compiled with DISC_ONLY — TERRE-UNREAL U9); false: in main's layers z ≥ 1, one
   *  compile less (docs/PLAN-LEAN-TRACER-KERNELS.md P6) */
  discsKernel = true;
  /** … for a key: the Earth's raster's alone, and not in its profile, main without the near ground (NEAR_GROUND, farGround) as small
   *  as theirs — one kernel, the discs its layers z ≥ 1 */
  private discsOwn(key: number): boolean {
    if (!this.earthRasterKey(key)) return false;
    const lean = tracerConstants(key, "main", { rasterHint: this.rasterHint, farGround: this.farGround }).NEAR_GROUND === 0;
    return this.discsKernel && !(lean && this.discsInMain);
  }
  /** the discs in that lean main; false — before the first compile, a comparison —: their own kernel there too */
  discsInMain = true;
  /** the near body's kind in the key (NEAR_KIND — P7): false, every near path in the camera's kernels, as before */
  nearKinds = true;
  /**
   * While the scene's tracer compiles, the raster's ground and a waiting sky (trace.wgsl skyFill: the clear air, the day
   * map's far Earth) draw the image — their kernels compiled first, seconds. On a Windows PC main is two minutes of the
   * driver's compile and DXC's at every launch (the browser's cache does not keep it there): the Earth's first image waited
   * for it. False: no image before main, as before.
   */
  skyFillOn = true;
  /** this frame drawn by the waiting sky (main still compiling) */
  skyWaiting = false;
  /**
   * The raster about to draw the near Earth, only the Earth's maps not in yet: the frame's key (the traced near Earth's, without the
   * raster's bits) not compiled meanwhile — RASTER_MAPS_HOLD_MS at most (writeParams, traceVariant). 22 Dec 2026, louis-pc: a flight
   * launched from the title spent 229 s of a compile slot on that key's main, never drawn. False: compiled as before (measure lever).
   */
  rasterMapsHoldOn = true;
  /** this frame's key held so (rasterMapsHoldOn) */
  rasterAwaitsMaps = false;
  /** since when it is [ms, performance.now; 0: not] */
  private rasterMapsSince = 0;
  /**
   * PLAN-REGLAGES-MACHINES A1 — the scene's image drawn anew by the last frame (traced, rastered, the waiting sky, or a converged still
   * kept on purpose); false: its kernel still compiling, the last image shown again (load/register.ts reads it each frame)
   */
  sceneFresh = true;
  /** A1's witness lever (__bh.loads.holdImage): until this time [ms, performance.now] the scene is not dispatched, as a missing kernel */
  holdSceneUntil = 0;
  /**
   * PLAN-REGLAGES-MACHINES B2 — stage 0 (system/stage0.ts, shaders/stage0.wgsl): the image when no tracer kernel of the scene can draw
   * it (its own, the general, a covering one, the waiting sky) — the near body as a lit wireframe globe, the air, the hole's shadow,
   * points for stars —, compiled at the device's start. Before it, such a frame kept the last image: class A.
   */
  stage0: Stage0 | null = null;
  /** false: stage 0 off, the last image kept as before (a lever of measure: the A/B of B2) */
  stage0On = true;
  /** this frame drawn by stage 0 */
  stage0Now = false;
  /** D27 → D32 (PLAN-REGLAGES-MACHINES, Q20 — Sam's choice, 16 Dec 2026): stage 0's look — 1 the mesh in lines (the default: the Earth's
   *  raster's own triangles as edges near the ground, the graticule's globe elsewhere; the Earth's coastlines and borders over both),
   *  0 the graticule alone (__bh.loads.setStage0Style: a lever of measure, no player setting) */
  stage0Style: Stage0Style = 1;
  /** D27: the last stage 0 drew the mesh's lines (style 1, the Earth's raster drawn, the wire pipeline compiled) */
  stage0WireNow = false;
  /** D27: the look chosen; style 1 asks the wire pipeline at once (compiled in the background — else at its first wait) */
  setStage0Style(style: Stage0Style) {
    this.stage0Style = style;
    if (style === 1) this.terrainRaster?.prepareWire();
  }
  /** D27: the wire pipeline compiled, its compile [ms], the lines' passes encoded */
  stage0Wire(): { ready: boolean; compileMs: number; frames: number } {
    const r = this.terrainRaster;
    return { ready: !!r?.wireReady, compileMs: Math.round(r?.wireCompileMs ?? 0), frames: r?.wireFrames ?? 0 };
  }
  private stage0Prev = false;
  private stage0EV = 0;
  /** PLAN-REGLAGES-MACHINES C3 (D8): the spacecraft's shutters over its windows — wanted (load/wait-view.ts, main.ts: 0 open … 1
   *  shut) and drawn (eased, 0.6 s from open to shut: stage 0 draws them, shaders/stage0.wgsl shut) */
  shuttersTarget = 0;
  shutters = 0;
  private shuttersAt = 0;
  /** B2's witness lever (__bh.loads.missKernels): until this time [ms, performance.now] the scene's realtime tracer kernels are taken as
   *  missing — stage 0 draws, as on a cold cache */
  missKernelsUntil = 0;
  /** PLAN-REGLAGES-MACHINES B1 — the kernel key's inputs of the last writeParams, named (system/kernel-key.ts) */
  readonly keyInputs: KeyInputs = { ...NO_KEY_INPUTS };
  /** writeParams's key differing from composeKernelKey(keyInputs): 0 expected (the e2e assert it) */
  keyMismatches = 0;
  /** the live keys seen, with their inputs, first and last seen, frames (bounded) — what a journey reaches (B3, B4) */
  readonly keyCensus = new KeyCensus();

  /** PLAN-REGLAGES-MACHINES B3 — the keys compiled ahead (load/anticipation.ts): the title's flight, a voyage's goal, the data's next
   *  key, the calibration; their queued compiles wanted though the camera is elsewhere, and what became of each (in time, late,
   *  wasted). It replaces the set `prewarmKeys` (15 Dec 2026) */
  readonly anticipation = new AnticipationQueue();
  /**
   * The likely next scene's kernels compiled ahead — the title open, the player choosing —: the Earth's low flight in the
   * raster (its profile: the scene's own features, the hole's metric when the universe has a wormhole, the bodies, the
   * raster's bits), its tracer, its probe and the raster's first kernels, as a launch would ask them. Not urgent: a launch
   * that wants another key passes them (CompileQueue's second slot); dropped (prewarmStop) once the title closes. The
   * browser keeps what lands in its shader cache: the next sessions find it too (docs/PLAN-LEAN-TRACER-KERNELS.md P3).
   */
  /** CM3: the Earth's departure drawn enough for a first image — the Earth's maps in, the relief's coarse levels (z ≤ 10) whole
   *  round the craft —; null: no craft low over the Earth (nothing to wait for). The entry's veil waits for it, 15 s at most. */
  departureReady(): boolean | null {
    const F = this.shipFocus ?? this.departure;
    if (F?.body !== "earth" || F.altKm > 60) return null;
    // (J9, review of 24 Nov 2026: the near trees' geometry asked under the veil — not at their first frame —, and waited for
    // once the scenery raster is there: in, or failed — its cut proxies then, the asset asked again later)
    const nt = this.sceneryRaster?.nearTrees;
    if (this.nearTreeGeometryOn && !nt?.ready) preloadTreeAssets();
    const trees = !nt || !this.nearTreeGeometryOn || nt.ready || !!nt.error;
    return !!this.earthMaps.tier && this.earthTiles.coarseReady(10) && trees;
  }

  prewarmEarthFlight(s: Settings) {
    if (!this.stableProfiles || !this.rasterHint || s.earthPipeline !== "raster" || this.lost) return;
    // (J9: the near trees' geometry asked too — fetched and checked in its worker —, its pipelines with the scenery raster's)
    if (this.nearTreeGeometryOn && !this.sceneryRaster?.nearTrees.ready) preloadTreeAssets();
    // (the flight's settings, not the title's: from the first launch's — the defaults, the black hole alone — the flight is the game's
    // world's, as placeShip sets it — PLAN-REGLAGES-MACHINES B1, tests/verify/keys-explore.test.ts « AH1 »)
    const f = gameWorldSettings(s);
    const key =
      this.featuresOf(f) |
      (f.wormhole ? 512 : 0) |
      128 |
      FEATURE_TERRAIN_RASTER |
      FEATURE_RASTER_PRIMARY |
      // (the Earth near — NEAR_KIND 1, scene-bodies.ts nearKindOf —: the flight's own key. Without it — « any » body, 16 Dec 2026 —
      // the kernels compiled covered the flight but carried every near body's path: on louis-pc its material took 60–110 s, the
      // flight's own 14, and the flight compiled its own key anyway; probes/earth-first-minutes EFM_PREWARM, 22 Dec 2026)
      (this.nearKinds ? 1 << NEAR_KIND_SHIFT : 0) |
      ((this.costViewMode & 15) << 16);
    if (this.variants.get(key)?.rt) return;
    this.anticipation.ask("title", key, performance.now());
    this.traceVariant("rt", key);
  }
  private traceFingerprintMemo = "";
  /** B4 — the tracer's source's fingerprint (load/calibration.ts): the calibration compiles again when it changes */
  get traceFingerprint(): string {
    this.traceFingerprintMemo ||= fingerprint(this.traceSource);
    return this.traceFingerprintMemo;
  }
  /** B4 — the calibration's keys asked ahead (source "calibration"), those not already compiled; their count */
  calibrate(keys: readonly number[]): number {
    if (this.lost) return 0;
    let n = 0;
    for (const key of keys) {
      if (this.variants.get(key)?.rt) continue;
      if (this.anticipation.ask("calibration", key, performance.now())) n++;
      if (!this.calibrationTodo.includes(key)) this.calibrationTodo.push(key);
    }
    this.pumpCalibration();
    return n;
  }
  /** B4 — the calibration's keys still to start, in order. One compiled at a time (16 Dec 2026, the first-launch probe): asked all at
   *  once, eight keys' variants passed the four the renderer keeps (variantCacheMax) — those evicted while compiling were abandoned
   *  (`wanted`), never ready, and the calibration stood at 2–3 of 8 for good */
  private calibrationTodo: number[] = [];
  /** the next calibration key started once the one before is in (or given up, dropped by a stop): called each live frame */
  private pumpCalibration() {
    const now = performance.now();
    while (this.calibrationTodo.length) {
      const key = this.calibrationTodo[0]!;
      const v = this.variants.get(key);
      if (!this.anticipation.has(key) || v?.rt || v?.failed || v?.rtGivenUp) {
        if (this.calibrationHead?.key === key) {
          if (v?.rt) this.calibrationTook.push({ key, seconds: (now - this.calibrationHead.at) / 1000 });
          this.calibrationHead = null;
        }
        this.calibrationTodo.shift();
        continue;
      }
      if (this.calibrationHead?.key !== key) this.calibrationHead = { key, at: now };
      if (!v?.busy) this.traceVariant("rt", key);
      return;
    }
  }
  /** B4 — the calibration key under way and when it started; the keys in, each its time to ready [s] (calibration's announce) */
  private calibrationHead: { key: number; at: number } | null = null;
  private calibrationTook: { key: number; seconds: number }[] = [];
  /** B3 (Sam's D36, 16 Dec 2026) — the keys an open menu offers (the scenes' gallery, the weather, the saves to load), compiled ahead
   *  while it is open: at most two at a time (one while a calibration runs — the renderer keeps four kernels' sets), the next started
   *  as one is in; dropped when it closes (those compiled stay). Their keys also enter the census once played, the next calibration's */
  private menuTodo: number[] = [];
  /** (a measuring lever, false in play — PLAN-REGLAGES-MACHINES B5, 16 Dec 2026) the auroras' code kept in the kernel when none is drawn
   *  (its bit 16384 set, its runtime gate P.bary.z at 0): what the bit's removal — a uniform branch instead — would cost a frame
   *  (tests/e2e/probes/key-bit-cost.e2e.test.ts) */
  debugAuroraCode = false;
  /** Sam's D38 (16 Dec 2026, B3/J7-7): whether a compile ahead — not the frame's own — may start now: a pipeline's start froze the image
   *  58–91 ms on an M1 Max (tests/e2e/probes/anticipation-hitch). main.ts: the game held (a menu, the title, the veil) or the player's
   *  hands off for 2 s; true until it is set (and in the tests) */
  compileQuiet: () => boolean = () => true;
  /** the compiles ahead held for a quiet moment since the start, each once (D38) */
  get compilesHeldQuiet(): number {
    return this.variantQueue.heldForQuiet;
  }
  /** (a measuring lever, false in play — B5) the weather's code kept in the traced kernel with fair weather (its key bit 1024 set, its
   *  storm parameter earth4.z at 0): what the bit as a uniform branch would cost (tests/e2e/probes/key-bit-cost.e2e.test.ts KB_SET=weather) */
  debugWeatherCode = false;
  /** (a measuring lever, 0 in play — B5) the hole's features' bits forced into the key (1 band, 2 polarisation, 4 jet, 8 hot spot, 16
   *  hot flow): their code in the kernel while their settings are off (tests/e2e/probes/key-bit-cost.e2e.test.ts KB_SET=lab). Each
   *  alone measured free at Gargantua, the four together +21 % of the trace pass on kerr-mini: Sam's D37 (16 Dec 2026), taking them
   *  out of the key, was undone */
  debugFeatureBits = 0;
  /** the keys a menu offers asked ahead, those not compiled yet (the list replaces the last menu's); their count */
  menuAhead(keys: readonly number[]): number {
    if (this.lost) return 0;
    const now = performance.now();
    this.anticipation.dropPending("menu", now);
    this.menuTodo = [];
    for (const key of keys) {
      if (key === this.featureKey || this.variants.get(key)?.rt || this.menuTodo.includes(key)) continue;
      this.anticipation.ask("menu", key, now);
      this.menuTodo.push(key);
    }
    this.pumpMenu();
    return this.menuTodo.length;
  }
  /** the menu closed: its keys not compiled yet dropped (the compile running finishes); their count */
  menuAheadStop(): number {
    this.menuTodo = [];
    return this.anticipation.dropPending("menu", performance.now());
  }
  /** the menu's keys under way, at most two (one beside a calibration): the next started as one is in */
  private pumpMenu() {
    this.menuTodo = this.menuTodo.filter((k) => {
      const v = this.variants.get(k);
      return this.anticipation.has(k) && !v?.rt && !v?.failed && !v?.rtGivenUp;
    });
    const cap = this.calibrationTodo.length ? 1 : 2;
    for (const k of this.menuTodo.slice(0, cap)) if (!this.variants.get(k)?.busy) this.traceVariant("rt", k);
  }
  /** B3 — the scenes' own keys on this device, to ask ahead when a menu of them opens (the gallery): the most likely first, one per
   *  kernel, those compiled left out */
  sceneKeysAhead(names: readonly string[]): number[] {
    return sceneKeys(REACHABLE_KEYS, names, { rasterHint: this.rasterHint }, (k) => !!this.variants.get(k)?.rt);
  }
  /** B3 — the keys of the census's paths `vias` (the title's ship destinations), in their order, those compiled left out */
  viaKeysAhead(vias: readonly string[]): number[] {
    return keysOfVias(REACHABLE_KEYS, START_KEYS, vias, { rasterHint: this.rasterHint }, (k) => !!this.variants.get(k)?.rt);
  }
  /** B3 — the keys the weather panel's choices lead to from here: the near weather's bit (K12, 1024) turned the other way — the one
   *  bit a change of weather moves; none under the Earth-raster profile, which fixes it for the whole low flight (AH5) */
  weatherKeysAhead(): number[] {
    if (this.featureKey === FEATURES_ALL || this.featureKey & FEATURE_RASTER_PRIMARY) return [];
    return [this.featureKey ^ 1024];
  }
  /** the tracer's key of the live frame (a save keeps it: its kernel asked ahead when the load menu opens — B3) */
  get kernelKey(): number {
    return this.featureKey;
  }
  /** B4 — the first launch's keys (no key kept): B1's reachable keys' most likely on this device (its raster's hint or not), one per
   *  kernel, those not compiled yet — the title's own is, the first image's —, at most the calibration's budget */
  firstKeys(): number[] {
    const todo = REACHABLE_KEYS.filter((k) => !this.variants.get(k.key)?.rt);
    return firstLaunchKeys(todo, { rasterHint: this.rasterHint }, CALIBRATION_MAX);
  }
  /** B4 — the calibration under way: its keys, those ready, those left, the time announced [s] (the session's compiles' mean) */
  calibration() {
    const secs = this.compileLog.filter((c) => c.ok && c.pipeline === "main").map((c) => c.seconds);
    const counts = calibrationCounts(this.anticipation.report().entries, secs);
    // (16 Dec 2026, the first-launch probe: 29 s announced, 217 s taken on the M1 Max cold — the session's mean was the title's one
    // compile. Each key left by its own size and the session's cold pace, as the scene's stage announces its own)
    if (counts.left && this.calibrationTodo.length) {
      // (each key's own time on the reference × this machine's factor, learnt on its keys in or its title's compile —
      // load/calibration.ts KEY_READY_S: 39 s announced for 195 on kerr-mini by the source's size)
      const now = performance.now();
      const head = this.calibrationHead;
      const title = this.compileLog.find((c) => c.ok && c.pipeline === "main" && c.key === TITLE_MAIN.key);
      const byCost = keyCostEta(
        this.calibrationTodo.map((key) => ({ key, ranS: head?.key === key ? (now - head.at) / 1000 : 0 })),
        this.calibrationTook,
        title?.seconds ?? null,
      );
      if (byCost !== null) {
        counts.estimateS = byCost;
        return counts;
      }
      const etas = this.calibrationTodo.map((k) => this.keyCompileEta(k));
      if (etas.every((x) => x !== null)) counts.estimateS = Math.round(etas.reduce((a, b) => a + (b ?? 0), 0));
      // (the pace learnt on the title's small kernel says too little of the big ones — a compile grows faster than its source: 68 s
      // announced for 429 — so once a calibration key is in, its own keys' mean time × those left, when that says more)
      const mine = new Set(
        this.anticipation
          .report()
          .entries.filter((e) => e.source === "calibration")
          .map((e) => e.key),
      );
      const own = this.compileLog.filter((c) => c.ok && c.pipeline === "main" && mine.has(c.key)).map((c) => c.seconds);
      if (own.length) {
        const byOwn = Math.round((counts.left * own.reduce((a, b) => a + b, 0)) / own.length);
        counts.estimateS = Math.max(counts.estimateS ?? 0, byOwn);
      }
    }
    return counts;
  }
  /** B4 — the calibration's keys not ready yet dropped (their queued compiles no longer wanted; the one running finishes; those
   *  compiled stay); their count —
   *  through load/calibration.ts Calibrator.stop, the one action of the meter's button, __bh and TARS */
  stopCalibration(): number {
    return this.anticipation.dropPending("calibration", performance.now());
  }
  /** the compiles queued ahead of a launch dropped (the one running finishes: a compile cannot be cancelled) — the calibration's
   *  stay (B4: it runs through the play) */
  prewarmStop() {
    const now = performance.now();
    this.anticipation.drop("title", now);
    this.anticipation.drop("voyage", now);
    this.anticipation.drop("ahead", now);
    this.voyageKey = -1;
  }
  /** (a measuring lever) false: a voyage's goal's kernel not compiled ahead (prewarmNear), as before 13 Nov 2026 */
  prewarmVoyage = true;
  /** the key compiled ahead for the voyage under way (prewarmNear); −1: none */
  voyageKey = -1;
  /**
   * A voyage's goal: the kernel of the world it ends by compiled from its start (ANALYSE-STRATEGIE §8, anticipate the compiles) —
   * the camera's key with that world's near kind (NEAR_KIND), the Earth's own bits (runways, surface, scenery, the terrain's raster)
   * left out away from it, and the bits a moment there sets (the auroras of an adapted eye, a body's shadow, a dust storm's weather)
   * not guessed. Not urgent (CompileQueue's second slot: the frame's own pass it); the previous voyage's dropped. Measured
   * 13 Nov 2026 (kerr-mini, e2e aurora-jupiter AJ_COLD): the near-Jupiter kernels 60 s cold at the arrival, 5 s warm; a voyage
   * lasts settings.voyageWall (20 s): the head start at most. The e2e: tests/e2e/voyage-prewarm.e2e.test.ts.
   */
  prewarmNear(id: string) {
    const drop = () => {
      if (this.voyageKey !== -1) this.anticipation.drop("voyage", performance.now());
      this.voyageKey = -1;
    };
    drop();
    if (!this.prewarmVoyage || !this.nearKinds || this.lost || !this.firstFrameDoneAt) return;
    const nb = this.lastBodies.find((b) => b.id === id);
    if (!nb) return;
    const kind = nearKindOf(nb);
    const EARTH_ONLY = 256 | 4096 | 8192 | FEATURE_TERRAIN_CACHE | FEATURE_TERRAIN_RASTER | FEATURE_RASTER_PRIMARY;
    let key = this.cameraKey & ~(NEAR_KIND_MASK << NEAR_KIND_SHIFT) & ~(16384 | 2048 | 1024);
    if (kind !== 1) key &= ~EARTH_ONLY;
    key |= kind << NEAR_KIND_SHIFT;
    if (key === this.cameraKey || this.variants.get(key)?.rt) return;
    this.voyageKey = key;
    this.anticipation.ask("voyage", key, performance.now());
    this.traceVariant("rt", key);
  }

  /**
   * Each specialised pipeline from a module of its own, specialised as source: its constant-false branches and the functions
   * only they reached removed before the module is made (src/system/wgsl-specialise.ts — docs/PLAN-LEAN-TRACER-KERNELS.md
   * P1b). Tint keeps dead code in what it hands the driver's compiler, and DXC paid for it as for live code: key 516's main,
   * 41 s of DXC, 1.6 s specialised, the same DXIL. Off (false): every pipeline from the one module, as before.
   */
  sourceSpecialise = (globalThis as { __kernelSpecialise?: boolean }).__kernelSpecialise !== false;
  private specialiser: WgslSpecialiser | null = null;
  /** the specialised modules by their source (the same text, the same module: two keys whose constants prune alike share
   *  it — and the browser's shader cache keys on it, across sessions) */
  private specialisedModules = new Map<string, GPUShaderModule>();
  /** T8b: the specialiser's worker (wgsl-specialise-worker.js — the composed source sent once), its replies by id; none (the
   *  scripts' and tests' pages, a worker refused or failed): the specialiser in the page */
  private specialiseWorker: Worker | null | undefined;
  private specialiseWaiting = new Map<number, { ok: (code: string) => void; no: (e: Error) => void }>();
  private specialiseId = 1;
  /** the specialisations' time in the worker [ms] (their total, the longest, their count) — off the page's thread */
  readonly specialiseCpu = { ms: 0, max: 0, n: 0 };
  private specialiseCode(constants: Record<string, number>, entryPoint: string): Promise<string> {
    if (this.specialiseWorker === undefined) {
      this.specialiseWorker = null;
      if (typeof Worker !== "undefined" && typeof location !== "undefined")
        try {
          const w = new Worker(new URL("wgsl-specialise-worker.js", location.href), { type: "module" });
          w.onmessage = (e: MessageEvent<{ id: number; code?: string; ms: number; error?: string }>) => {
            const q = this.specialiseWaiting.get(e.data.id);
            if (!q) return;
            this.specialiseWaiting.delete(e.data.id);
            const c = this.specialiseCpu;
            c.ms += e.data.ms;
            c.n++;
            if (e.data.ms > c.max) c.max = e.data.ms;
            if (e.data.code !== undefined) q.ok(e.data.code);
            else q.no(new Error(e.data.error ?? "specialisation failed"));
          };
          w.onerror = (e) => {
            // (failed: the waiting ones done in the page, the page's specialiser from now)
            console.warn("Specialiser worker failed — specialising in the page:", e.message);
            this.specialiseWorker = null;
            for (const [, q] of this.specialiseWaiting) q.no(new Error("specialiser worker failed"));
            this.specialiseWaiting.clear();
          };
          w.postMessage({ op: "source", code: this.traceSource });
          this.specialiseWorker = w;
        } catch {
          this.specialiseWorker = null;
        }
    }
    const w = this.specialiseWorker;
    if (!w) {
      this.specialiser ??= new WgslSpecialiser(this.traceSource);
      return Promise.resolve(this.specialiser.specialise(constants, entryPoint));
    }
    const id = this.specialiseId++;
    return new Promise<string>((ok, no) => {
      this.specialiseWaiting.set(id, { ok, no });
      w.postMessage({ op: "specialise", id, constants, entry: entryPoint });
    }).catch(() => {
      this.specialiser ??= new WgslSpecialiser(this.traceSource);
      return this.specialiser.specialise(constants, entryPoint);
    });
  }
  private async specialisedModule(constants: Record<string, number>, entryPoint: string, id?: string): Promise<GPUShaderModule> {
    const code = await this.specialiseCode(constants, entryPoint);
    if (id) this.codeKB.set(id, code.length / 1024);
    let m = this.specialisedModules.get(code);
    if (m) {
      // (most recently used last: the oldest dropped first)
      this.specialisedModules.delete(code);
    } else {
      m = this.device.createShaderModule({ code, label: `trace ${entryPoint} (specialised)` });
      if (this.specialisedModules.size >= (this.lightKernels ? 12 : 32))
        this.specialisedModules.delete(this.specialisedModules.keys().next().value!);
    }
    this.specialisedModules.set(code, m);
    return m;
  }

  /** At most four keys (LRU): the current one, the one compiled ahead and those the game goes back and forth
   *  between — the surface's and the scenery's bits come and go in play (the scenery cleared every 8 km, the
   *  surface's pages, the weather, the runways): two kept made each change a compile of seconds again. Each
   *  key is up to five specialised compiles — and the browser's shader disk cache has a budget (plan §2.2-F). */
  private evictVariants() {
    const keys = [...this.variants.keys()];
    const max = this.lightKernels ? Math.min(2, this.variantCacheMax) : this.variantCacheMax;
    for (const k of keys.slice(0, Math.max(0, keys.length - max))) this.variants.delete(k);
  }
  /** (the lightening lightKernels — PLAN-REGLAGES-MACHINES M2, 9 Dec 2026 —: two keys' variants kept, not four, and 12 specialised
   *  modules, not 32 — on the iPad Safari's GPU process grew ~100 MiB with each key's set compiled, 190 → 442 MiB from space to
   *  Toulon's scenery, and jetsam killed it over its 300 MB soft limit; a key gone back to is compiled again) */
  lightKernels = false;
  /** (the lightening lightStillTrace — PLAN-REGLAGES-MACHINES M2, 9 Dec 2026 —: near the Earth a still view held on the realtime frames
   *  as the raster holds it, the quality kernel never compiled — on the iPad, frozen at the start, it was a second kernel set in
   *  Safari's GPU process when the flight's compiled, and jetsam killed it; the photo mode clears rasterHold and refines) */
  lightStillTrace = false;
  /** how many keys' variants are kept (four in play; a measuring bench that goes back and forth between many tunings keeps
   *  them all: each compiled once) */
  variantCacheMax = 4;

  /**
   * The cockpit's mask (mask.wgsl), before a realtime frame's trace: the tiles the flown craft's own opaque parts
   * covered last frame — the cabin, the panel, the frame —, a margin round them, marked not to be traced. Only from
   * the cockpit, the own mask drawn the frame before, with the head where it was then (the cabin holds still on the
   * image: it turns with the camera) — the free look, the lens, the eye on the craft the same; the flight's shake
   * (its line of sight turned, its up rolled) within SHAKE_PX of it, in the margin —, no depth of field; else, once,
   * the marks cleared. The margin: the reconstruction's reach (two blocks), 6 px, the shake's, the motion blur's
   * reach (40 px) when it is on. The shake weighed where a turn moves the image most: at its corners (sec² of their
   * angle off the axis — 1.8× the centre's at 60°). Not traced: −1; the own mask there but the rays traced (the look,
   * the shake past its margin): −2, the cabin still left out of the light meter — its exposure the same either way.
   * Off under the cost view (its heat maps and costStats read every pixel).
   */
  private encodeCockpitMask(enc: GPUCommandEncoder, t: Target, s: Settings, block: number) {
    if (!this.maskPipeline || !this.maskCellPipeline || t !== this.live) return;
    const own =
      this.cockpitMask && !this.costViewMode && s.ship && this.ship.ready && this.ownMaskStamp === this.frameStamp - 1 && !this.dofOn(s, t)
        ? this.ship.ownMaskOf(t.hdr)
        : null;
    let on = false;
    if (own && own.pose.length === 12) {
      const now = ownPose([s.shipLookYaw, s.shipLookPitch], s.fov, this.shipPose ?? (s.shipMount as Mount));
      const p = own.pose;
      const same = (i: number) => Math.abs(p[i]! - now[i]!) < 1e-3;
      // (the shake: the line of sight's and the up's turns, against the pixel's angle)
      const turn = (i: number) => Math.hypot(p[i]! - now[i]!, p[i + 1]! - now[i + 1]!, p[i + 2]! - now[i + 2]!);
      const tanH = Math.tan((s.fov * Math.PI) / 360);
      const pixelAngle = (2 * tanH) / t.height;
      // (a turn δ moves a pixel at an angle θ off the axis by δ sec²θ: the corners')
      const sec2 = 1 + tanH * tanH * (1 + (t.width / t.height) ** 2);
      // (not the telescope's view: the instrument's, the cabin's parts magnified past recognition — the canopy's bow, the
      // HUD's combiner, near clear — its cells left untraced kept the sky behind them stale, an old crescent in the eclipse)
      on =
        !s.telescope &&
        [0, 1, 2, 3, 4, 5].every(same) &&
        turn(6) * sec2 + turn(9) * 0.5 * Math.hypot(t.width, t.height) * pixelAngle < SHAKE_PX * pixelAngle;
    }
    // (1: not traced; 2: traced, the cabin only left out of the meter; 0: cleared once)
    const mode = on ? 1 : own && own.pose.length === 12 ? 2 : 0;
    if (!mode && !this.maskSet.get(t)) return;
    this.maskSet.set(t, mode !== 0);
    const r = own?.rect ?? [0, 0, 0, 0];
    const margin = 2 * block + 6 + SHAKE_PX + (s.motionBlur > 0 ? 40 : 0);
    const u = new ArrayBuffer(32);
    // (the same margin either way: the meter leaves out the same points whether the rays there are traced or not)
    new Uint32Array(u, 0, 4).set([t.width, t.height, mode, margin]);
    new Int32Array(u, 16, 4).set(r);
    this.device.queue.writeBuffer(this.maskBuf, 0, u);
    // (the cells, 8 × 8 px each: the target's own buffer)
    const cw = Math.ceil(t.width / 8),
      ch = Math.ceil(t.height / 8);
    let cells = this.maskCells.get(t);
    if (!cells || cells.size < cw * ch * 4) {
      cells?.destroy();
      cells = this.device.createBuffer({ size: Math.max(cw * ch * 4, 16), usage: GPUBufferUsage.STORAGE, label: "cockpit mask cells" });
      this.maskCells.set(t, cells);
    }
    const pass = enc.beginComputePass(this.prof.pass("cockpit mask"));
    if (mode) {
      pass.setPipeline(this.maskCellPipeline);
      pass.setBindGroup(
        0,
        this.device.createBindGroup({
          layout: this.maskCellPipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: (own?.tex ?? this.ship.ownMaskDummy()).createView() },
            { binding: 2, resource: { buffer: this.maskBuf } },
            { binding: 3, resource: { buffer: cells } },
          ],
        }),
      );
      pass.dispatchWorkgroups(cw, ch);
    }
    pass.setPipeline(this.maskPipeline);
    pass.setBindGroup(
      0,
      this.device.createBindGroup({
        layout: this.maskPipeline.getBindGroupLayout(0),
        entries: [
          { binding: 1, resource: { buffer: t.moments } },
          { binding: 2, resource: { buffer: this.maskBuf } },
          { binding: 3, resource: { buffer: cells } },
        ],
      }),
    );
    pass.dispatchWorkgroups(Math.ceil(t.width / 16), Math.ceil(t.height / 16));
    pass.end();
  }

  /** the trace's passes encoded; false: no kernel for the scene yet (still compiling) — nothing traced */
  private dispatchTrace(
    enc: GPUCommandEncoder,
    t: Target,
    x: number,
    y: number,
    quality: boolean,
    s?: Settings,
    timed?: (ms: number) => void,
  ): boolean {
    this.cameraKey = this.featureKey;
    // (the sea's FFT waves of this frame first: the tracer samples them)
    if (this.seaFftDue && this.seaFft) {
      this.seaFft.encode(
        enc,
        this.seaFftT,
        this.seaLambda,
        this.prof.pass("sea fft"),
        this.seaFoamJ,
        this.seaPhys,
        this.seaFftActive,
        this.seaFoamWorldOn ? this.seaFoamFrame : null,
        this.seaFftSplitProfile ? (step) => this.prof.pass(`sea fft: ${step}`) : undefined,
      );
      this.seaFftDue = false;
    }
    // (the far field's LUT first: every realtime frame, once an epoch while a still view refines —
    // skipped while its pipeline is still compiling in the background, the epoch left unmarked so
    // the next frame tries again)
    if (this.lutOn && t.lut && (!quality || this.lutEpoch !== this.epoch)) {
      const lut = this.traceVariant(quality ? "lutq" : "lut");
      if (lut) {
        this.lutEpoch = quality ? this.epoch : -1;
        const lp = enc.beginComputePass(this.prof.pass("far-field LUT"));
        lp.setPipeline(lut);
        lp.setBindGroup(0, t.traceBind);
        lp.setBindGroup(1, t.lut.write);
        lp.dispatchWorkgroups(Math.ceil(t.lut.w / 8), Math.ceil(t.lut.h / 8));
        lp.end();
      }
    }
    // A bounded surface level, prepared before the rays; all atmosphere/optics remain in their existing path.
    // Wait for the specialised kernel: the general fallback draws the reference surface.
    // (B2's witness: the scene's realtime kernels taken as missing — the waiting sky's too —, stage 0 drawing)
    const missing = !quality && performance.now() < this.missKernelsUntil;
    this.stage0Prev = this.stage0Now;
    this.stage0Now = false;
    // (C4: after a frame of stage 0, its pixels are no samples of the scene — stamped as the tracer stamps, they stood in for the
    // scene's own until each was traced again: block² frames, the sky at one pixel in 256 in flight ~4 s of a dark image under the
    // scene come back, the meter reading it 8 stops down — 18 Dec 2026, e2e probe; stage 0 off, none). Rejected as a cut rejects them;
    // its history too (its lines are laid over the scene by fadeStage0, not left to the temporal pass)
    if (this.stage0Prev && t === this.live) {
      this.frameTimes.length = 0;
      this.epoch = this.validFrom = this.frameStamp;
      this.paramsU[17 * 4 + 1] = this.validFrom;
      this.device.queue.writeBuffer(this.paramBuf, 17 * 16, this.paramsU.subarray(17 * 4, 18 * 4));
      if (t.temporal) t.temporal.valid = false;
    }
    const pipeline = missing ? null : this.traceVariant(quality ? "q" : "rt");
    // (the scene's tracer still compiling: the raster's ground and the waiting sky — trace.wgsl skyFill — draw the image)
    const waiting = !pipeline && !quality && !missing && this.skyFillOn ? this.traceVariant("skyFill") : null;
    if (!quality && this.terrainCacheWanted && (pipeline ? pipeline !== this.tracePipeline : !!waiting)) {
      this.terrainSurfaceCache ??= TerrainCache.create(this.device, this.traceSource);
      this.terrainSurfaceCache.setSources({
        params: this.paramBuf,
        table: this.bodyBuf,
        elevation: this.earthMaps.elev,
        tiles: this.earthTiles.texture,
        sampler: this.sampler,
      });
      const near = this.lastNear;
      const geo = near ? patchGeodetic(near, WGS84_F) : null;
      // (the surface cache up to the raster's band's top: it may draw there — D16)
      const at = geo && geo.h * WGS84_A < rasterCeiling(true) ? geo : null;
      const changed = this.terrainSurfaceCache.encode(
        enc,
        at,
        // (T4: the tiles' changes apart — each level baked again where one shows in its ring —; the global maps' tier whole)
        // (and the tide: the heights baked count from it)
        `${this.earthMaps.tier}|${seaTide()}`,
        () => this.prof.pass("terrain surface cache"),
        this.terrainRasterRequested ? this.terrainRasterLevel : -1,
        // (the tiles' reference as the tracer has it this frame: the bake's nodes read from it exactly)
        this.paramsF[69 * 4 + 3]! > 0.5 ? [this.paramsF[69 * 4]!, this.paramsF[69 * 4 + 1]!, this.paramsF[69 * 4 + 2]!] : null,
        this.earthTiles.changes,
      );
      // (H5: the Earth's horizons on the cache's levels 4–6 — a band of their bake, a level published whole after its heights;
      // the setting horizonMaps off: none)
      this.earthHorizons ??= new EarthHorizons(this.device);
      const cache = this.terrainSurfaceCache;
      this.earthHorizons.encode(
        enc,
        this.bodyBuf,
        s?.horizonMaps !== false,
        (lv) => cache.levelWindow(lv),
        (lv) => cache.levelGeneration(lv),
        () => this.prof.pass("earth horizons", { label: "earth horizons" }),
        this.prof.table().find((p) => p.label === "earth horizons")?.last,
      );
      // (T7: the shore's distances on the cache's levels 3 and 4 — a level baked whole when the cache bakes it again —, for the
      // waves' wash; with it)
      this.earthShore ??= new EarthShore(this.device);
      this.earthShore.encode(
        enc,
        this.bodyBuf,
        this.shoreWash,
        (lv) => cache.levelWindow(lv),
        (lv) => cache.levelGeneration(lv),
        () => this.prof.pass("earth shore", { label: "earth shore" }),
        this.shoreSwell(),
        this.frameMs(),
      );
      // (realtime: nothing rejected — a bake is the same ground, its window moved or its heights refined by new tiles, and
      // the temporal pass's clamp takes the change; rejecting the history there threw it away for the eight frames of the
      // levels' bakes at every tile landing — on an M1 at one pixel shaded in 64, a blur every second in low flight)
      if (changed && !this.tracingRealtime && this.paramsF[MOUTH_LIST_AT + 7]! > 0.5) {
        // The level affects this submission: reject older samples/history in this very frame.
        this.frameTimes.length = 0;
        this.epoch = this.validFrom = this.frameStamp;
        this.paramsU[17 * 4 + 1] = this.validFrom;
        this.device.queue.writeBuffer(this.paramBuf, 17 * 16, this.paramsU.subarray(17 * 4, 18 * 4));
        if (t.temporal) t.temporal.valid = false;
      }
    }
    // The raster patch's visibility, after the cache it reads and before the rays that start from it.
    this.tsmDrawn = false;
    this.sunDrawn = false;
    this.incidentNow = null;
    this.incidentWritten = false;
    this.treeFeetNow = false;
    if (!quality && s) this.encodeTerrainRasterVisibility(enc, t, s);
    // (the ground traced: exact, the trees back on it)
    if (!this.treeFeetNow) this.treeFeet?.restore(this.earthScenery.trees);
    // (the incident Sun's row — R3 — cleared when no Earth raster wrote it this frame: another world, the traced pipeline)
    if (!quality && !this.incidentWritten && this.incidentRow[3] !== 0) {
      this.incidentRow.fill(0);
      this.device.queue.writeBuffer(this.bodyBuf, (TABLE_SUN + 5) * 16, this.incidentRow);
    }
    // (the same for the relief's shadow map)
    if (!quality && !this.sunDrawn && this.sunTableOn) {
      this.device.queue.writeBuffer(this.bodyBuf, (TABLE_SUN + 3) * 16, new Float32Array(4));
      this.sunTableOn = false;
    }
    // (no shadow map this frame — the raster off, the traced pipeline —: its frame cleared, not the last one's read)
    if (!quality && !this.tsmDrawn && this.tsmTableOn) {
      this.device.queue.writeBuffer(this.bodyBuf, (TABLE_TSM + 3) * 16, new Float32Array(4));
      this.tsmTableOn = false;
    }
    const hint = !quality && this.rasterHint ? (this.terrainRaster?.distanceTexture() ?? null) : null;
    // (the clouds' shadow map — trace.wgsl cloudShadow — before every kernel that reads it)
    if (!quality) this.encodeCloudShadow(enc, t);
    // (the clouds' light volume — trace.wgsl cloudLightVolume —: after their shadow map, which it reads, before the cloud pass)
    if (!quality) this.encodeCloudLightVolume(enc, t);
    // (the clear sky's light — trace.wgsl skyAmbient — before every kernel that reads it: the ground's, the clouds')
    this.encodeSkyAmbient(enc, t);
    // (the aerial perspective's table before the rays that read it)
    this.shipAirOn = !quality && !!this.aerialPipe && this.shipAirAllowed;
    if (!quality && this.aerialPipe) {
      const ap = enc.beginComputePass(this.prof.pass("aerial perspective"));
      ap.setPipeline(this.aerialPipe);
      ap.setBindGroup(0, t.traceBind);
      ap.setBindGroup(1, this.aerialWrite);
      ap.dispatchWorkgroups(Math.ceil(AERIAL_SIZE[0] / 8), Math.ceil(AERIAL_SIZE[1] / 8));
      ap.end();
    }
    // (the raster's shading kernels compile after the image's — realtimeCascade —: until they are there for this key, its
    // pixels traced as before, not left by the trace to a pass that cannot run — the ground missing for seconds, minutes on
    // a slow D3D12 driver)
    // (the rays' per-pixel ground kernel — shade, the pixels the material does not take — retired on 23 Dec 2026: the material had
    // every pixel of the scenery's meshes since J9, shade was compiled at each launch and never dispatched)
    if (!quality && hint && this.rasterPrimaryOn && !this.traceVariant("shadeLite")) this.dropRasterPrimary(t);
    // (the ground at every pixel — shadeLite, TERRE-UNREAL U1 —: once its kernel is there, the parameters' bit written for this
    // submission; shadeMark leaves it its pixels)
    this.rasterLiteNow = false;
    this.rasterWaterNow = false;
    if (!quality && hint && this.rasterPrimaryOn && this.traceVariant("shadeLite")) {
      this.rasterLiteNow = true;
      // (its water's pass — shadeWater — once its kernel is there: shadeLite leaves it the water's pixels)
      // (not another world's: its water is bodyLite's — and the Earth's unseen sea would stop the FFT, seaFftParams)
      this.rasterWaterNow = !this.bodyRasterNow && !!this.traceVariant("shadeWater");
      this.paramsF[MOUTH_LIST_AT + 5] = this.paramsF[MOUTH_LIST_AT + 5]! + RASTER_LITE_FLAG + (this.rasterWaterNow ? RASTER_WATER_FLAG : 0);
      this.device.queue.writeBuffer(this.paramBuf, (MOUTH_LIST_AT + 4) * 4, this.paramsF.subarray(MOUTH_LIST_AT + 4, MOUTH_LIST_AT + 8));
    }
    // (the cloud pass: the clouds marched once a texel of half the image, before the rays that read them)
    // (the Earth's clouds: not over another world's raster ground)
    if (!quality && hint && this.rasterPrimaryOn && !this.bodyRasterNow && this.cloudPass && this.cloudPassOn) {
      const cp = this.traceVariant("clouds");
      if (cp && t.cloudWrite) {
        if (t.cloudBind?.tex !== hint)
          t.cloudBind = {
            tex: hint,
            bind: this.device.createBindGroup({ layout: this.traceLayout, entries: this.traceEntries(t, this.ship.envBuf, hint, false) }),
          };
        const c = enc.beginComputePass(this.prof.pass("clouds (half)"));
        c.setPipeline(cp);
        c.setBindGroup(0, t.cloudBind.bind);
        c.setBindGroup(1, t.cloudWrite);
        // (amortised — VIPER C2 —: a quarter of the half image's texels, this frame's checker)
        const x = this.cloudAmortizedNow || this.cloudDiagonalNow ? 32 : 16;
        c.dispatchWorkgroups(Math.ceil(t.width / x), Math.ceil(t.height / (this.cloudAmortizedNow ? 32 : 16)));
        c.end();
        this.encodeCloudHistory(enc, t);
        // (drawn: the kernels read it — the parameters' bit written for this submission)
        this.cloudPassDrawn = true;
        this.paramsF[MOUTH_LIST_AT + 5] = this.paramsF[MOUTH_LIST_AT + 5]! + CLOUD_PASS_FLAG;
        this.device.queue.writeBuffer(this.paramBuf, (MOUTH_LIST_AT + 4) * 4, this.paramsF.subarray(MOUTH_LIST_AT + 4, MOUTH_LIST_AT + 8));
      }
    }
    // (the quality kernel still compiling — frame() keeps a still view on the realtime path until then;
    // the scene's realtime kernel still compiling at the start: no image yet — unless the raster's ground and the waiting sky
    // can draw it)
    this.skyWaiting = false;
    if (!pipeline) {
      // (no kernel can draw the scene: stage 0 — B2 —, else the last image kept)
      if (!waiting || !hint || !this.rasterLiteNow) return !quality && this.drawStage0(enc, t, s);
      this.starsRasterNow = false;
      this.discsDrawn = 0;
      const wp = enc.beginComputePass(this.prof.pass("sky (waiting)"));
      wp.setPipeline(waiting);
      wp.setBindGroup(0, this.hintBindFor(t, hint));
      wp.setBindGroup(1, t.lut ? t.lut.read : this.lutDummy!);
      wp.dispatchWorkgroups(Math.ceil(t.width / 8), Math.ceil(t.height / 8));
      wp.end();
      this.encodeLite(enc, t, hint);
      this.skyWaiting = true;
      return true;
    }
    const label = quality ? "trace (converging)" : "trace";
    // (the catalogue's stars at their own pixels — trace.wgsl shadeStars, TERRE-UNREAL U8 —: its kernel there, the stars
    // splatted this frame, the matrix given: the parameters' bit — the rays then draw the Milky Way's map alone —, the matrix
    // into the stamps' words after the discs')
    const starsPipe =
      !quality && this.rasterLiteNow && !this.bodyRasterNow && this.starsSplat && this.starMatrix && t === this.live
        ? this.traceVariant("shadeStars")
        : null;
    this.starsRasterNow = !!starsPipe;
    if (starsPipe) {
      this.paramsF[MOUTH_LIST_AT + 5] = this.paramsF[MOUTH_LIST_AT + 5]! + RASTER_STARS_FLAG;
      this.device.queue.writeBuffer(this.paramBuf, (MOUTH_LIST_AT + 4) * 4, this.paramsF.subarray(MOUTH_LIST_AT + 4, MOUTH_LIST_AT + 8));
      this.device.queue.writeBuffer(t.stamps, (t.width * t.height + 4 * SKY_DISCS_MAX) * 4, this.starMatrix!);
    }
    // (the sky's bodies' discs at one ray a pixel — trace.wgsl main's layers z ≥ 1, TERRE-UNREAL U8 —: their rectangles in the
    // stamps' words past the image, the dispatch as wide as the widest of them)
    // (off the Earth's raster — an orbit, another world's sky —: the small ones alone, while the rays are a block apart. One ray in
    // 8 × 8 pixels caught the Sun's 10 px from the station's orbit on one image and missed it on the next — 18 images of 144 of the
    // Shuttle's film, 27 Dec 2026)
    const ownSky = this.rasterLiteNow && !this.bodyRasterNow;
    // (at a ray a pixel too: its single jittered ray drew the Sun three pixels wider for that image)
    const sparse = !ownSky && this.sparseDiscs;
    const discs = !quality && t === this.live && (ownSky || sparse) ? this.discRects(t, sparse) : [];
    // (their own kernel once in — TERRE-UNREAL U9 —: a pass after the sky's, else main's layers z ≥ 1)
    const discsPipe = discs.length && this.discsOwn(this.featureKey) ? this.traceVariant("discs") : null;
    const gx = Math.max(1, Math.ceil(x / 8)),
      gy = Math.max(1, Math.ceil(y / 8));
    let dgx = 1,
      dgy = 1;
    // (written each frame, none as zeros: the sky's rays leave the rectangles to the discs' layers)
    if (t === this.live) {
      const words = new Uint32Array(4 * SKY_DISCS_MAX);
      discs.forEach((r, i) => words.set(r, 4 * i));
      this.device.queue.writeBuffer(t.stamps, t.width * t.height * 4, words);
      for (const r of discs) {
        // (a block of 2 × 2 a thread for an interleaved one — trace.wgsl main)
        const st = (r[3] >> 19) & 1 ? 4 : (r[3] >> 18) & 1 ? 2 : 1;
        // (a block more for an interleaved one: its blocks on the image's grid — trace.wgsl main)
        const extra = st > 1 ? st : 0;
        dgx = Math.max(dgx, Math.ceil((r[2] + extra) / st / 8));
        dgy = Math.max(dgy, Math.ceil(((r[3] & 0xffff) + extra) / st / 8));
      }
    }
    this.discsDrawn = discs.length;
    if (t === this.live) {
      this.discBoxes.fill(0);
      discs.slice(0, 2).forEach((r, i) => this.discBoxes.set([r[0], r[1], r[0] + r[2], r[1] + (r[3] & 0xffff)], 4 * i));
    }
    const pass = enc.beginComputePass(timed ? this.prof.timed(label, timed) : this.prof.pass(label));
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, hint ? this.hintBindFor(t, hint) : t.traceBind);
    pass.setBindGroup(1, t.lut ? t.lut.read : this.lutDummy!);
    if (discsPipe) pass.dispatchWorkgroups(gx, gy, 1);
    else pass.dispatchWorkgroups(Math.max(gx, dgx), Math.max(gy, dgy), 1 + discs.length);
    pass.end();
    if (discsPipe) {
      const dp = enc.beginComputePass(this.prof.pass("trace (discs)"));
      dp.setPipeline(discsPipe);
      dp.setBindGroup(0, hint ? this.hintBindFor(t, hint) : t.traceBind);
      dp.setBindGroup(1, t.lut ? t.lut.read : this.lutDummy!);
      dp.dispatchWorkgroups(dgx, dgy, 1 + discs.length);
      dp.end();
    }
    if (starsPipe && hint) {
      const sp = enc.beginComputePass(this.prof.pass("stars (raster)"));
      sp.setPipeline(starsPipe);
      sp.setBindGroup(0, this.hintBindFor(t, hint));
      sp.setBindGroup(1, t.lut ? t.lut.read : this.lutDummy!);
      // (and a group more: our planets smaller than half a pixel, past the catalogue — trace.wgsl shadeStars, sky-photometry.ts)
      sp.dispatchWorkgroups(Math.ceil(STARS_MAX / 64) + 1);
      sp.end();
    }
    // The raster's primary visibility (docs/PLAN-RENDU-RASTER-AAA.md étape 1): the patch's pixels, left by the trace,
    // shaded one a pixel at the image's full size — after it, before the reconstruction that reads both.
    // (at every rate since 3 Dec 2026: at 1 its only work the marks of an earlier frame where the raster covers nothing now taken off — a
    // crown's copies in a pan, resolve's two frames' keep — PROBLEMES « Toulon-Hyères : copies en chevrons »; above 1, the pixels the
    // material leaves this frame marked for resolve. Another world's: encodeLite's)
    const mark = !quality && hint && this.rasterLiteNow && !this.bodyRasterNow ? this.traceVariant("shadeMark") : null;
    if (mark && hint) {
      const sp = enc.beginComputePass(this.prof.pass("earth raster: left pixels"));
      sp.setBindGroup(0, this.hintBindFor(t, hint));
      sp.setBindGroup(1, t.lut ? t.lut.read : this.lutDummy!);
      sp.setPipeline(mark);
      sp.dispatchWorkgroups(Math.ceil(t.width / 8), Math.ceil(t.height / 8));
      sp.end();
    }
    if (!quality && hint && this.rasterLiteNow) this.encodeLite(enc, t, hint);
    return true;
  }

  /**
   * The sea's surface as a mesh (PLAN-MER-WEBGPU S2): under 3 km over the sea, with the FFT's waves on, its quadtree's nodes about
   * the camera (sea/surface-nodes.ts) drawn by the terrain raster's module into its own target, their distances into moments for
   * shadeWater. Off, or nothing drawn: the flat sea, as before.
   */
  private encodeSeaSurface(enc: GPUCommandEncoder, t: Target) {
    const S = this.seaSurf,
      F = this.seaFftLast;
    this.seaSurfaceDrawn = false;
    if (!this.seaSurfaceOn || !S || !F || !this.seaFft?.ready || !this.terrainRaster || F[0]! < 0.5) return;
    // (the near sea's own waves stand there)
    if (this.nearSea?.covers) return;
    if (!(S.hc < 3000) || S.weight <= 0) return;
    const st = this.seaFft.stats;
    const amp = 4 * Math.sqrt(st.height) + 1;
    const hc = Math.max(S.hc, 0.3);
    const tanV = Math.tan((S.fov * Math.PI) / 360);
    const half = Math.atan(tanV * Math.hypot(1, t.width / Math.max(t.height, 1)));
    const maxDist = Math.min(Math.sqrt(2 * S.Re * (hc + amp)) + Math.sqrt(2 * S.Re * amp) + 2000, 200_000);
    const r = seaNodes(
      {
        x: S.abs[0]!,
        y: S.abs[1]!,
        h: hc,
        fwd: S.fwd as [number, number, number],
        cosHalf: Math.cos(Math.min(half + 0.05, Math.PI / 2)),
        maxDist,
        radius: S.Re,
        amp,
      },
      this.seaSurfNodes,
    );
    const u = this.seaSurfU;
    u.set([...S.tuC, S.weight, ...S.tcC, 0, ...S.up, hc, ...S.tu, S.Re, ...S.tc, 0, S.cam[0]!, S.cam[1]!, 0, 0, ...S.map], 0);
    u.set([F[4]!, F[5]!, F[6]!, F[7]!], 28);
    u.set([F[16]!, F[17]!, F[18]!, F[19]!, F[20]!, F[21]!, F[22]!, F[23]!], 32);
    // (w: the waves' bound [m] — a crest drawn before the land only where the land behind stands over it, seaFs)
    u.set([F[24]!, SEA_GRID, SEA_RANGE * SEA_LEAF, this.seaCrestsOverLand ? amp : 1e9], 40);
    this.seaSurfaceDrawn = this.terrainRaster.encodeSea(enc, {
      uniform: u,
      nodes: r.data,
      count: r.count,
      grid: SEA_GRID,
      fft: this.seaFft.texture,
      sampler: this.seaSampler,
      moments: t.moments,
      profile: (label, d) => this.prof.pass(label, d),
      computeProfile: (label) => this.prof.pass(label),
    });
  }
  /**
   * The screen's water tiles (Sam's decision 1, 13 Nov 2026: the screen classified by tiles, each kernel launched where it serves):
   * a small kernel of their own — a workgroup an 8 × 8 tile — reads the moments' marks shadeLite and its light's kernel left,
   * and lists the tiles holding a pixel marked water (RASTER_WATER); a second one, a thread, makes the list's launch in rows
   * (system/screen-tiles.ts: over 65 535 tiles in one dimension — a film's sea at 3840 × 2160 — nothing was launched, the sea black);
   * the count and the list copied to the stamps' tail where the water's kernels read their tile (trace.wgsl waterTilePixel). Returns the
   * indirect arguments' buffer. Launched over the whole screen with nothing to do, the water's three kernels cost 2.1 ms on kerr-mini (J0,
   * 13 Nov 2026); the marks written by the ground's kernels instead cost them ~0.8 ms.
   */
  private encodeWaterTiles(enc: GPUCommandEncoder, t: Target): GPUBuffer | null {
    const n = Math.ceil(t.width / 8) * Math.ceil(t.height / 8);
    // (B5: its pipeline compiled asynchronously from the renderer's creation — never here; the water waits for it, a few ms at the
    // start, long before the water's own kernel)
    if (!this.waterTilesPipe || !this.waterLaunchPipe || !this.waterTilesLayout) {
      this.askSmallPipes();
      return null;
    }
    let w = t.waterTiles;
    if (!w || w.n !== n) {
      w?.out.destroy();
      w?.u.destroy();
      const out = this.device.createBuffer({
        label: "earth water: tiles' list",
        size: (WATER_TILE_HEAD + n) * 4,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
      });
      const u = this.device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      const bind = this.device.createBindGroup({
        layout: this.waterTilesLayout,
        entries: [
          { binding: 0, resource: { buffer: t.moments } },
          { binding: 1, resource: { buffer: out } },
          { binding: 2, resource: { buffer: u } },
        ],
      });
      w = t.waterTiles = { out, u, bind, n };
    }
    const base = t.stamps.size / 4 - 4 - n;
    this.device.queue.writeBuffer(w.u, 0, new Uint32Array([t.width, t.height, Math.ceil(t.width / 8), 0]));
    enc.clearBuffer(w.out, 0, WATER_TILE_HEAD * 4);
    const p = enc.beginComputePass(this.prof.pass("earth water: tiles"));
    p.setPipeline(this.waterTilesPipe);
    p.setBindGroup(0, w.bind);
    p.dispatchWorkgroups(Math.ceil(t.width / 8), Math.ceil(t.height / 8));
    p.setPipeline(this.waterLaunchPipe);
    p.dispatchWorkgroups(1);
    p.end();
    // (its count in the word before the list — the head's last —: where the ground's second count was, read by then)
    enc.copyBufferToBuffer(w.out, (WATER_TILE_HEAD - 1) * 4, t.stamps, (base - 1) * 4, (n + 1) * 4);
    return w.out;
  }
  private waterTilesPipe: GPUComputePipeline | null = null;
  private waterLaunchPipe: GPUComputePipeline | null = null;
  private waterTilesLayout: GPUBindGroupLayout | null = null;
  /** the last frame's 8 × 8 tiles holding water, the workgroups their kernels were launched over (their rows: up to a row more than
   *  the tiles; 0 past a dispatch's limit, where WebGPU drops the launch) and all the image's, read back — a diagnostic: the e2e
   *  studio-sea-4k; null before the first water */
  async waterTileCounts(): Promise<{ water: number; launched: number; all: number } | null> {
    const w = this.live?.waterTiles;
    if (!w) return null;
    const stage = this.device.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(w.out, 0, stage, 0, 16);
    this.device.queue.submit([enc.finish()]);
    await stage.mapAsync(GPUMapMode.READ);
    const [x, y, z, water] = new Uint32Array(stage.getMappedRange().slice(0)) as unknown as [number, number, number, number];
    stage.destroy();
    const dropped = Math.max(x, y, z) > this.device.limits.maxComputeWorkgroupsPerDimension;
    return { water, launched: dropped ? 0 : x * y * z, all: w.n };
  }
  /** B5 (16 Dec 2026 — LOAD-4) — the frame's two small compute pipelines, the water's tiles and the history's resample (they were
   *  compiled synchronously at their first frame): asked asynchronously at the renderer's creation, asked again after a refusal; the
   *  frame skips their pass until they are in */
  private smallPipesAsked = false;
  private askSmallPipes() {
    if (this.smallPipesAsked) return;
    this.smallPipesAsked = true;
    const ask = (desc: GPUComputePipelineDescriptor, set: (p: GPUComputePipeline) => void) =>
      this.device.createComputePipelineAsync(desc).then(set, () => {
        this.smallPipesAsked = false;
      });
    if (!this.waterTilesPipe || !this.waterLaunchPipe) {
      const d = this.device;
      const C = GPUShaderStage.COMPUTE;
      this.waterTilesLayout ??= d.createBindGroupLayout({
        label: "earth water: tiles",
        entries: [
          { binding: 0, visibility: C, buffer: { type: "read-only-storage" } },
          { binding: 1, visibility: C, buffer: { type: "storage" } },
          { binding: 2, visibility: C, buffer: { type: "uniform" } },
        ],
      });
      const layout = d.createPipelineLayout({ bindGroupLayouts: [this.waterTilesLayout] });
      const module = d.createShaderModule({ label: "earth water: tiles", code: WATER_TILES_WGSL });
      void ask({ label: "earth water: tiles: sort", layout, compute: { module, entryPoint: "sort" } }, (p) => (this.waterTilesPipe = p));
      void ask(
        { label: "earth water: tiles: launch", layout, compute: { module, entryPoint: "launch" } },
        (p) => (this.waterLaunchPipe = p),
      );
    }
    if (!this.resamplePipe)
      void ask(
        {
          layout: "auto",
          compute: {
            module: this.device.createShaderModule({
              code: `@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) g: vec3u) {
  let size = textureDimensions(dst);
  if (g.x >= size.x || g.y >= size.y) { return; }
  let c = textureSampleLevel(src, samp, (vec2f(g.xy) + 0.5) / vec2f(size), 0.0);
  textureStore(dst, g.xy, vec4f(c.rgb, min(c.a, 1.0)));
}`,
            }),
            entryPoint: "main",
          },
        },
        (p) => (this.resamplePipe = p),
      );
  }
  /** the sea's surface drawn this frame (encodeSeaSurface) */
  seaSurfaceDrawn = false;

  /** the raster's material — shadeLite — and its water's pass, over the patch's pixels */
  private encodeLite(enc: GPUCommandEncoder, t: Target, hint: GPUTexture) {
    const lite = this.traceVariant("shadeLite");
    if (lite && this.bodyRasterNow) {
      // (another world's ground — trace.wgsl bodyLite —: a thread a pixel of the rate's pattern, packed as shade's; the pixels
      // left marked for the reconstruction — shadeMark)
      const rate = this.rasterRate;
      const mark = rate > 1 ? this.traceVariant("shadeMark") : null;
      // (the shadeMark kernel still compiling: the pattern's pixels shaded, the others kept from the last frames a moment)
      const bw = rate >= 8 ? 4 : rate > 1 ? 2 : 1;
      const bh = rate >= 16 ? 4 : rate > 2 ? 2 : 1;
      const lp = enc.beginComputePass(this.prof.pass("body lite (raster)"));
      lp.setPipeline(lite);
      lp.setBindGroup(0, this.hintBindFor(t, hint));
      lp.setBindGroup(1, this.liteDeferred ? this.liteBinds(t).mat! : this.liteBinds(t).lite);
      lp.dispatchWorkgroups(Math.ceil(Math.ceil(t.width / bw) / 8), Math.ceil(Math.ceil(t.height / bh) / 8));
      if (mark) {
        // (shadeMark's layout is main's — its group 1 the LUT's: shadeLite's, the material's record or liteOut, does not match)
        lp.setPipeline(mark);
        lp.setBindGroup(1, t.lut ? t.lut.read : this.lutDummy!);
        lp.dispatchWorkgroups(Math.ceil(t.width / 8), Math.ceil(t.height / 8));
      }
      lp.end();
      return;
    }
    if (lite) {
      const lb = this.liteBinds(t);
      // (the rate's pattern — PLAN-J5 J5-6: a thread a pixel shaded, packed —, the material's, its light's and its finishing's kernels;
      // the others left marked — shadeMark)
      const rate = this.rasterRate;
      const bw = rate >= 8 ? 4 : rate > 1 ? 2 : 1;
      const bh = rate >= 16 ? 4 : rate > 2 ? 2 : 1;
      const gx = Math.ceil(Math.ceil(t.width / bw) / 8),
        gy = Math.ceil(Math.ceil(t.height / bh) / 8);
      const pair = this.liteFinishOf.get(lite);
      // (its tiles sorted first — system/lite-tiles.ts —: the bare ground's to their lighter kernel, the sky's to none)
      const view = this.terrainRaster?.view;
      if (pair?.tiles) {
        this.liteTiles ??= new LiteTiles(this.device, this.paramBuf, PARAMS.runways, PARAMS.wake);
        // (its own small pipelines, asked at its making: a few ms)
        if (!this.liteTiles.ready || !view) return;
        // (the near sea's reach as this frame's parameters have it: 0, nothing hidden)
        const under = this.liteUnderOn && this.paramsF[PARAMS.wake + 1]! > 0 ? pair.under : null;
        const lists = this.liteTiles.encode(enc, this.prof.pass("earth lite: tiles"), t.liteTiles, {
          width: t.width,
          height: t.height,
          block: [bw, bh],
          bare: this.liteBareOn && !!pair.bare,
          seen: hint,
          view,
          stamps: t.stamps,
          frame: this.paramsU[PARAMS.frame]!,
          low: under
            ? (launch) => {
                const up = enc.beginComputePass(this.prof.pass("earth lite: under the near sea"));
                up.setPipeline(under);
                up.setBindGroup(0, this.hintBindFor(t, hint));
                up.setBindGroup(1, this.liteDeferred ? lb.mat! : lb.lite);
                up.dispatchWorkgroupsIndirect(launch, 0);
                up.end();
              }
            : null,
          again: () => this.prof.pass("earth lite: tiles left"),
        });
        if (!lists) return;
        t.liteTiles = lists;
      }
      const lp = enc.beginComputePass(this.prof.pass("earth lite (raster)"));
      lp.setPipeline(lite);
      lp.setBindGroup(0, this.hintBindFor(t, hint));
      lp.setBindGroup(1, this.liteDeferred ? lb.mat! : lb.lite);
      if (pair?.tiles) {
        lp.dispatchWorkgroupsIndirect(t.liteTiles!.out, 16);
        if (this.liteBareOn && pair.bare) {
          lp.setPipeline(pair.bare.material);
          lp.dispatchWorkgroupsIndirect(t.liteTiles!.out, 0);
        }
      } else lp.dispatchWorkgroups(gx, gy);
      lp.end();
      // (deferred — withLiteDeferred —: the light's kernel over the material's record)
      if (pair?.light) {
        const gp = enc.beginComputePass(this.prof.pass("earth lite: light"));
        gp.setPipeline(pair.light);
        gp.setBindGroup(0, this.hintBindFor(t, hint));
        gp.setBindGroup(1, lb.light!);
        // (over the material's tiles, the same lists: the whole kernel's — every one but the sky's while the bare ones' are not in —,
        // then the bare ground's)
        if (pair.tiles) {
          gp.dispatchWorkgroupsIndirect(t.liteTiles!.out, 16);
          if (this.liteBareOn && pair.bare?.light) {
            gp.setPipeline(pair.bare.light);
            gp.dispatchWorkgroupsIndirect(t.liteTiles!.out, 0);
          }
        } else gp.dispatchWorkgroups(gx, gy);
        gp.end();
      }
      // (its finishing pass — the air and the clouds before the surfaces it left in liteOut: tracer-source.ts withLiteSplit)
      const fin = pair?.finish;
      if (fin) {
        const fp = enc.beginComputePass(this.prof.pass("earth lite: finishing"));
        fp.setPipeline(fin);
        fp.setBindGroup(0, this.hintBindFor(t, hint));
        fp.setBindGroup(1, lb.finish);
        fp.dispatchWorkgroups(gx, gy);
        fp.end();
      }
      // (the water's needs its finishing pass — the staged water's first step: its pixels' air and clouds there —; none without it)
      const water = this.rasterWaterNow && fin ? this.waterKernel("shadeWater") : null;
      // (the sea's surface between them — PLAN-MER-WEBGPU S2 —: the water's pass shades it at its exact point)
      if (water) this.encodeSeaSurface(enc, t);
      // (the water's tiles — those shadeLite and its light's kernel marked —: their list, the water's kernels dispatched over it)
      const wt = water ? this.encodeWaterTiles(enc, t) : null;
      if (water && wt) {
        const wp = enc.beginComputePass(this.prof.pass("earth water (raster)"));
        // (the sea's reflections deferred — E2 —: the water's kernel writes their record, shadeWaterFinish draws them)
        const wfin = this.waterFinishOf.get(water) ?? null;
        const wb = wfin && lb.water ? lb.water : lb.lite;
        wp.setPipeline(water);
        wp.setBindGroup(0, this.hintBindFor(t, hint));
        wp.setBindGroup(1, wb);
        wp.dispatchWorkgroupsIndirect(wt, 0);
        wp.end();
        // (the open sea's pixels by their own lighter kernel — PLAN-MER-WEBGPU S3 —, the FFT's waves on: P.seafft[0].x 2 written over
        // the frame's parameters before their submission — shadeWater leaves them those pixels)
        // (and some open sea seen lately — shadeWater's stamp, read back: a coast without any paid its classification, 1.5 ms)
        const open =
          this.seaWaterOpenOn &&
          this.seafftAt >= 0 &&
          this.paramsF[this.seafftAt]! > 0.5 &&
          this.frameStamp - this.seaOpenSeenStamp <= SEA_OPEN_UNSEEN_FRAMES
            ? this.waterKernel("shadeWaterOpen")
            : null;
        if (open) {
          this.device.queue.writeBuffer(this.paramBuf, this.seafftAt * 4, SEA_OPEN_FLAG);
          const op = enc.beginComputePass(this.prof.pass("earth water open (raster)"));
          op.setPipeline(open);
          op.setBindGroup(0, this.hintBindFor(t, hint));
          op.setBindGroup(1, this.waterFinishOf.has(open) && lb.water ? lb.water : lb.lite);
          op.dispatchWorkgroupsIndirect(wt, 0);
          op.end();
        }
        // (the water's air and clouds — the staged water's first step (CHALLENGE-J1-J2 idea 2, Sam's decision of 13 Nov 2026) —:
        // the finishing pass again, over the pixels both water kernels left in liteOut, RASTER_SPLIT_WATER; the ground's finished
        // before the water read them — seaSSR)
        // (E2: shadeWaterFinish — the sea's reflections, then the air and the clouds)
        const wf = enc.beginComputePass(this.prof.pass("earth water: finishing"));
        wf.setPipeline(wfin && lb.waterFinish ? wfin : fin!);
        wf.setBindGroup(0, this.hintBindFor(t, hint));
        wf.setBindGroup(1, wfin && lb.waterFinish ? lb.waterFinish : lb.finish);
        // (shadeWaterFinish over the water's tiles; shadeLiteFinish — no deferred record — over the whole screen, as for the ground)
        if (wfin && lb.waterFinish) wf.dispatchWorkgroupsIndirect(wt, 0);
        else wf.dispatchWorkgroups(Math.ceil(t.width / 8), Math.ceil(t.height / 8));
        wf.end();
      }
    }
  }

  /**
   * Instrument beam: Gaussian of FWHM beamUas, with GM/c² subtending uasPerM, at the hole's distance
   * (1 M ≈ 1/r rad from the camera). Blurred on the coarsest mip level where σ ≥ 2 px; the display
   * samples that level (bilinear magnification of a band-limited image).
   */
  private beamSetup(s: Settings, t: Target) {
    if (s.band === "visible" || s.beamUas <= 0) return null;
    const pixelAngle = (2 * Math.tan((s.fov * Math.PI) / 360)) / t.height;
    const sigmaPx = s.beamUas / 2.3548 / s.uasPerM / Math.max(s.distance, 2) / pixelAngle;
    if (sigmaPx < 1) return null;
    const level = Math.max(0, Math.min(t.bloomLevels - 1, Math.floor(Math.log2(sigmaPx / 2))));
    return { level, sigma: sigmaPx / 2 ** level };
  }

  private encodeBeam(enc: GPUCommandEncoder, t: Target, s: Settings) {
    const b = this.beamSetup(s, t);
    if (!b) return;
    const d = this.device;
    const w = Math.max(1, t.width >> b.level);
    const h = Math.max(1, t.height >> b.level);
    if (!t.beam || t.beam.level !== b.level) {
      t.beam?.tex.destroy();
      t.beam?.buf.destroy();
      const tex = d.createTexture({
        size: [w, h],
        format: "rgba16float",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING,
      });
      const buf = d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      const lv = t.hdr.createView({ baseMipLevel: b.level, mipLevelCount: 1 });
      const mk = (p: GPUComputePipeline, src: GPUTextureView, dst: GPUTextureView) =>
        d.createBindGroup({
          layout: p.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: src },
            { binding: 2, resource: dst },
            { binding: 10, resource: { buffer: buf } },
          ],
        });
      t.beam = { level: b.level, tex, buf, h: mk(this.postBeamH, lv, tex.createView()), v: mk(this.postBeamV, tex.createView(), lv) };
    }
    d.queue.writeBuffer(t.beam.buf, 0, new Float32Array([b.sigma, Math.ceil(3 * b.sigma), 0, 0]));
    for (const [p, g] of [
      [this.postBeamH, t.beam.h],
      [this.postBeamV, t.beam.v],
    ] as const) {
      const pass = enc.beginComputePass(this.prof.pass("beam"));
      pass.setPipeline(p);
      pass.setBindGroup(0, g);
      pass.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
      pass.end();
    }
  }

  /**
   * Variance-guided à-trous denoiser on the resolved image: 4 iterations (steps 1, 2, 4, 8 px,
   * footprint ±30 px) ping-ponging hdr[0] → tmp → hdr[0] → tmp → hdr[0]. Only for accumulated
   * images (progressive / offline), where every pixel knows the variance of its estimate.
   */
  /** the LUT's textures and bind groups for an image of W × H (a sample every 8 px, corners included) */
  private makeLut(W: number, H: number) {
    const d = this.device;
    const w = Math.ceil(W / 8) + 2,
      h = Math.ceil(H / 8) + 2;
    const usage = GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC;
    const tex = [
      d.createTexture({ size: [w, h], format: "rgba32float", usage }),
      d.createTexture({ size: [w, h], format: "r32float", usage }),
    ];
    return {
      tex,
      w,
      h,
      write: d.createBindGroup({
        layout: this.lutWriteLayout,
        entries: [{ binding: 0, resource: tex[0]!.createView() }, { binding: 1, resource: tex[1]!.createView() }, ...this.aerialRead()],
      }),
      read: d.createBindGroup({
        layout: this.lutReadLayout,
        entries: [{ binding: 2, resource: tex[0]!.createView() }, { binding: 3, resource: tex[1]!.createView() }, ...this.aerialRead()],
      }),
    };
  }
  /** (targets without a LUT: a texel's worth, never read — the flag is off) */
  private lutDummy: GPUBindGroup | null = null;
  // the aerial perspective's table (trace.wgsl aerial): its textures, layouts, bind group, its pass's pipeline this frame
  private aerialWriteLayout!: GPUBindGroupLayout;
  private aerialLayout!: GPUPipelineLayout;
  private aerialTex: GPUTexture[] = [];
  private aerialWrite!: GPUBindGroup;
  private aerialSampler!: GPUSampler;
  private aerialPipe: GPUComputePipeline | null = null;
  /** the live view's last realtime frame would read the aerial table (the camera in a world's air), its pass's kernel
   *  there or not (aerialPipe) */
  aerialWanted = false;
  private envReadLayout!: GPUBindGroupLayout;
  private envRead!: GPUBindGroup;
  /** the air before the near world's ground read from the aerial perspective's table (a switch for comparisons) */
  aerialTable = true;
  /** the aerial table's light stored × the frame's pre-exposure (trace.wgsl apScale; false: raw, as before the 18/10
   *  audit — a switch for comparisons) */
  aerialPreExposed = true;
  /** the ground's marches in a shell as high as the relief round the camera can be, not 9 600 m (a switch for comparisons) */
  reliefCeiling = true;
  private mapCells: MapCells | null = null;
  /** the device binds the table's two textures more (AERIAL_TEXTURE_LIMIT) */
  private get aerialOK() {
    return this.device.limits.maxSampledTexturesPerShaderStage >= AERIAL_TEXTURE_LIMIT;
  }
  /** the table's entries in the kernels' second bind group layouts */
  private aerialReadLayout(): GPUBindGroupLayoutEntry[] {
    if (!this.aerialOK) return [];
    const C = GPUShaderStage.COMPUTE;
    return [
      { binding: 4, visibility: C, texture: { sampleType: "float", viewDimension: "3d" } },
      { binding: 5, visibility: C, texture: { sampleType: "float", viewDimension: "3d" } },
      { binding: 6, visibility: C, sampler: { type: "filtering" } },
    ];
  }
  /** the table's entries for the main kernel's second bind group */
  private aerialRead(): GPUBindGroupEntry[] {
    if (!this.aerialOK) return [];
    return [
      { binding: 4, resource: this.aerialTex[0]!.createView() },
      { binding: 5, resource: this.aerialTex[1]!.createView() },
      { binding: 6, resource: this.aerialSampler },
    ];
  }

  /** the live frame's phase, for the post chain (the temporal reprojection runs on realtime frames) */
  private taPhase: FrameStats["phase"] = "realtime";
  /** the raster's history's least α when the view is held — still, its clock stopped (C0-12: the frozen image's flicker) */
  rasterHeldAlpha = 1 / 48;
  /** the previous live frame's camera (axes, tan of the half field, aspect), pre-exposure, place */
  private taPrev: {
    right: Vec3;
    up: Vec3;
    fwd: Vec3;
    tanH: number;
    asp: number;
    pre: number;
    r: number;
    region: string;
    time: number;
    near: { index: number; centre: Vec3; radius: number; axes: [Vec3, Vec3, Vec3] } | null;
    /** the camera's place on its near body, in metres (placeOnBody); null: no near body */
    at: Vec3 | null;
  } | null = null;
  /** the reprojection's weights: a pixel a ray landed on, one between rays; the clamp's width [σ] */
  // (the least α of a fresh pixel — 1/16: its history's weight capped at 15 frames (audit R2) —, a pixel
  // between rays' weight, the clamp's width in σ)
  taParams: [number, number, number] = [1 / 16, 0.05, 2.0];
  /** the last realtime frame splatted the catalogue stars (R8: t.stars, over its reprojected image) */
  private starsSplat = false;
  /** the catalogue stars splatted in realtime under the reprojection (R8; a switch for comparisons) */
  splatStars = true;
  /** the near body's ground reprojected when the camera is carried with it (a switch for comparisons) */
  carryGround = true;
  /** the near body's ground reprojected by its rigid motion while the camera moves over it (audit R4; a switch for comparisons) */
  reprojectGround = true;
  /** (the last reprojection: the camera standing still on the near body's ground) */
  taStill: { still: boolean; mMetres: number; turn: number } | null = null;
  /** the craft's raster passes left out — the flown one, the others — (a switch for measuring their cost) */
  debugSkipShip = false;
  /** Edmunds' raster layers left out, for measuring their cost by A/B on the frame (PLAN-EDMUNDS-AAA E0, 21 Dec 2026): 1 the
   *  volumetric clouds, 2 the object shadow map and its ground shadows, 4 the props, 8 the near 3D trees, 16 the far
   *  billboards, 32 Brand's camp, 64 their depths not written into `sceneDepth` (each layer, the grass, the astronaut tested
   *  against the ground alone, as before 21 Dec 2026 — E1's negative witness) */
  edmundsSkip = 0;
  /** the detail (the relief's finest windows, the scenery's box) led where the view looks (a switch for comparisons) */
  gazeStreaming = true;
  /** the rays the flown craft's own opaque parts hide from the cockpit not traced (mask.wgsl; a switch for comparisons) */
  cockpitMask = true;
  /** the craft's light probe traced every this many frames while what it sees moves (a switch for comparisons) */
  probeEveryMoving = 1;
  /** the bodies a ray from the camera may meet listed for the kernel (ourSegment), not all looked at (a switch for comparisons) */
  bodyList = true;
  /** the bodies of ours, those the camera's list and the mouth's hold (−1: every body — the list off or too long) */
  bodyListSizes = { ours: 0, camera: 0, mouth: 0 };
  /** The cost view (a debug view, trace.wgsl COST_VIEW): each ray's work as a heat map in place of the image —
   *  0 off, 1 all of it, 2 … 13 one kind (docs/BH-API.md: the ground's march, its heights, its shadows, the clouds,
   *  the air, the water, the scenery, the integrator, the noise, the stars, the bodies, the main loop) —, shown raw
   *  (no exposure, tone map, depth of field, motion blur), its own kernel variant; the image
   *  traced again (a held one too). 14 and 15: the raw counts, for costStats. */
  get costView() {
    return this.costViewMode;
  }
  set costView(v: number) {
    if (v === this.costViewMode) return;
    this.costViewMode = v;
    this.invalidate();
    this.resetTemporal();
  }
  private costViewMode = 0;
  /**
   * The cost view's raw counts read back (costView 14: the ground's march steps, its heights read, its shadows'
   * steps; 15: the main loop's steps, the bodies tested, the integrator's tries — each pixel's, its samples'
   * mean): for each, the share of the pixels where it is not nil, and there its mean, median, 90th and 99th
   * percentiles. Null outside those views.
   */
  async costStats(): Promise<{ share: number; mean: number; p50: number; p90: number; p99: number }[] | null> {
    const t = this.live;
    if ((this.costViewMode !== 14 && this.costViewMode !== 15) || !t) return null;
    const size = t.width * t.height * 16;
    const st = this.device.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(t.accum, 0, st, 0, size);
    this.device.queue.submit([enc.finish()]);
    await st.mapAsync(GPUMapMode.READ);
    const a = new Float32Array(st.getMappedRange().slice(0));
    st.unmap();
    st.destroy();
    const n = t.width * t.height;
    return [0, 1, 2].map((c) => {
      const v: number[] = [];
      for (let i = 0; i < n; i++) {
        const w = a[4 * i + 3]!;
        const x = w > 0 ? a[4 * i + c]! / w : 0;
        if (x > 0) v.push(x);
      }
      v.sort((x, y) => x - y);
      const q = (f: number) => v[Math.min(v.length - 1, Math.floor(f * v.length))] ?? 0;
      return { share: v.length / n, mean: v.reduce((s, x) => s + x, 0) / Math.max(v.length, 1), p50: q(0.5), p90: q(0.9), p99: q(0.99) };
    });
  }
  /**
   * Debug tuning (trace.wgsl TUNE_*: the air's samples, the relief's shadow steps…): its constants, a kernel
   * variant of their own — what a loop's count costs, A/B in one build. {} the kernel as it is.
   */
  get tune(): Record<string, number> {
    return this.tunes.get(this.tuneKey) ?? {};
  }
  set tune(t: Record<string, number>) {
    const json = JSON.stringify(t ?? {});
    let k = 0;
    if (json !== "{}") {
      for (const [key, v] of this.tunes) if (JSON.stringify(v) === json) k = key;
      if (!k) {
        k = (this.tunes.size % TUNE_MASK) + 1;
        this.tunes.set(k, { ...t });
      }
    }
    if (k === this.tuneKey) return;
    this.tuneKey = k;
    this.invalidate();
    this.resetTemporal();
  }
  private tuneKey = 0;
  private tunes = new Map<number, Record<string, number>>();
  /** the camera's move that breaks the history: the nearest ground's or scenery's shift on the image [px] (a switch for comparisons) */
  taParallaxPx = 64;
  /** the history is dropped on the next frame (a new scene, a jump) */
  resetTemporal() {
    this.taPrev = null;
    // (another scene: its exposure found at once, not adapted to)
    this.meterCut = true;
  }
  /**
   * How far the nearest of the near body's ground or scenery may be [m]: the camera's height over the ground
   * (its relief where known), less the trees' and buildings' height where the Earth's scenery is drawn; a metre
   * at least.
   */
  private nearestSurfaceM(near: { index: number; centre: Vec3; radius: number; axes: Vec3[] }, mPerM: number) {
    const id = this.lastBodies[near.index]?.id;
    const eye = bodyEye(near);
    const h =
      id && solarBody(id) ? heightOverGround(id, eye.map((x) => x * near.radius) as Vec3) : (Math.hypot(...eye) - 1) * near.radius * mPerM;
    return Math.max(1, h - (id === "earth" && this.earthScenery.active ? SCENERY_TOP_M : 0));
  }

  /**
   * Temporal reprojection (realtime, the camera moving): the previous frame's image, found by the
   * camera's rotation (exact for the sky and everything far, whatever the lensing), clamped to the
   * range of the current frame's samples at the block's scale, blended in (post.wgsl: temporal); on
   * the refining frames, or after a jump, the history is only refreshed from the image.
   */
  /** The temporal reprojection's pass; true when it ran (its camera motion written: the motion blur may follow). */
  /** this frame's share of the usual frame (its time since the last one against their median, 1 at most): the motion blur's
   *  shutter is a frame's, not a late frame's */
  /** The motion blur's smear over this frame's motion on the image (post.wgsl motionBlur, TA.mb.x): a fixed exposure (Q6 I6 A4 —
   *  settings.motionBlur × 1/30 s) over the time this frame's motion took — v·dt × T/dt: v·T at any frame rate, a hitch's long
   *  step smeared no longer —; at most 2 (a frame twice faster than the exposure). */
  private shutterShare(motionBlur: number) {
    // (a film — __bh.film, PLAN-VIDEOS-PROMO PV0 —: its own shutter, a share of its frame's motion — 0.5, the cinema's 180° —, each frame one
    // step of the film's; not the wall's time between rendered frames, which a stepped capture stretches to seconds)
    if (this.film) return this.film.shutter;
    const now = this.frameMs();
    const dt = now - this.shutterAt;
    this.shutterAt = now;
    if (!(dt > 0 && dt < 1000)) return motionBlur;
    return Math.min(2, (motionBlur * (1000 / 30)) / dt);
  }
  private shutterAt = 0;
  /** The raster's pixel budget (its attachments, ~8 bytes a pixel — terrain-raster-frame.ts): past it the raster idles, the near Earth
   *  traced alone. The game's (TERRAIN_RASTER_MAX_PIXELS, 4.19 Mpx); a Studio film's larger while it renders (studio/tiers.ts
   *  STUDIO_RASTER_MAX_PIXELS — PLAN-RENDU-VIDEO-AAA RV6: a 1080p film at ratio 2), set back after. */
  get rasterMaxPixels() {
    return this.rasterMaxPixelsNow;
  }
  set rasterMaxPixels(px: number) {
    this.rasterMaxPixelsNow = px;
    if (this.terrainRaster) this.terrainRaster.maxPixels = px;
  }
  private rasterMaxPixelsNow = TERRAIN_RASTER_MAX_PIXELS;
  /** a film being captured frame by frame (__bh.film — PLAN-VIDEOS-PROMO PV0): its shutter, a share of each frame's motion (0.5: 180°); the
   *  renderer's clock the film's (frameNow) while it is set */
  film: { shutter: number } | null = null;
  /** the last film seen, its clock at its first image; whether this is that image — drawn again and again while its data come in, its clock
   *  still —: no fade in it */
  private filmFirst: { film: object; at: number } | null = null;
  private filmOpening = false;
  private filmOpens(): boolean {
    if (!this.film) return false;
    if (this.filmFirst?.film !== this.film) this.filmFirst = { film: this.film, at: frameNow() };
    return frameNow() === this.filmFirst.at;
  }

  private encodeTemporal(enc: GPUCommandEncoder, t: Target, s: Settings): boolean {
    const d = this.device;
    // (the rejections by identity counted afresh — identityRejects)
    // (this frame's counts — [0], [1], [4], [5] —; the totals since the boot kept)
    enc.clearBuffer(this.idRejectBuf(), 0, 8);
    enc.clearBuffer(this.idRejectBuf(), 16, 8);
    const retired = this.carryRetired;
    if (retired) {
      this.carryRetired = null;
      d.queue.onSubmittedWorkDone().then(() => retired.destroy());
    }
    const cam = this.lastCam;
    if (!cam) return false;
    if (!t.temporal) {
      const hist = [0, 1].map(() =>
        d.createTexture({
          size: [t.width, t.height],
          format: "rgba16float",
          usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST,
        }),
      );
      const alb = [0, 1].map(() =>
        d.createTexture({
          size: [t.width, t.height],
          format: "rgba16float",
          usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING,
        }),
      );
      const buf = d.createBuffer({ size: 208, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      const hdr0 = t.hdr.createView({ baseMipLevel: 0, mipLevelCount: 1 });
      // (bind k: reads history k, writes history 1 − k)
      const mkBinds = (motion: GPUTexture, prev: GPUTexture) =>
        [0, 1].map((k) =>
          d.createBindGroup({
            layout: this.postTemporal.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: hdr0 },
              { binding: 1, resource: this.clampSampler },
              { binding: 2, resource: hist[1 - k]!.createView() },
              { binding: 3, resource: hist[k]!.createView() },
              { binding: 4, resource: { buffer: t.accum } },
              { binding: 5, resource: { buffer: t.resolveBuf } },
              { binding: 6, resource: { buffer: t.stamps } },
              { binding: 11, resource: { buffer: t.moments } },
              { binding: 21, resource: { buffer: buf } },
              { binding: 23, resource: { buffer: t.stars } },
              { binding: 28, resource: alb[k]!.createView() },
              { binding: 29, resource: alb[1 - k]!.createView() },
              { binding: 49, resource: motion.createView() },
              { binding: 50, resource: prev.createView() },
              { binding: 51, resource: this.identNow().createView() },
              { binding: 52, resource: this.identPrevNow().createView() },
              { binding: 53, resource: { buffer: this.idRejectBuf() } },
            ],
          }),
        );
      const motion = this.motionTexNow();
      const motionPrev = this.motionPrevNow();
      const binds = mkBinds(motion, motionPrev);
      const starBinds = hist.map((h) =>
        d.createBindGroup({
          layout: this.postStars.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: h.createView() },
            { binding: 2, resource: hdr0 },
            { binding: 23, resource: { buffer: t.stars } },
          ],
        }),
      );
      t.temporal = {
        hist,
        alb,
        albOk: false,
        buf,
        binds,
        motion,
        motionPrev,
        ident: this.identNow(),
        identPrev: this.identPrevNow(),
        mkBinds,
        idx: 0,
        valid: false,
        pre: 1,
        held: false,
        moving: false,
        from: 0,
        starBinds,
      };
      this.carryHistory(enc, t.temporal);
    }
    const ta = t.temporal;
    const tanH = Math.tan((s.fov * Math.PI) / 360);
    const asp = t.width / t.height;
    const pre = preExposure(this.ev(s));
    const prev = this.taPrev;
    const ln = this.lastNear;
    const mPerM = 1476.625 * (s.massSolar || 1);
    const at = ln ? placeOnBody(ln, mPerM) : null;
    // (the camera moved on its near body: each pixel is carried by its depth — the parallax, the ground's rigid
    // move (R4) —, but what the move uncovers, and a depth taken between rays, are wrong: the frame is traced
    // afresh once the move shifts the nearest ground or scenery by more than taParallaxPx of a pixel. High above
    // the body — a vessel in orbit, a cruise — the shift stays under it: the reprojection kept)
    const shift = at && prev?.at ? Math.hypot(at[0] - prev.at[0], at[1] - prev.at[1], at[2] - prev.at[2]) : 0;
    const moved =
      !!prev &&
      (prev.at !== null || at !== null) &&
      (prev.at === null ||
        at === null ||
        (shift > 0 &&
          // (not with the raster's ground at every pixel — shadeLite —: its depth exact at each, the reprojection right; dropped
          // there, the history came and went in bursts in flight, each frame's single jittered sample shimmering between)
          !this.rasterLiteNow &&
          shift / this.nearestSurfaceM(ln!, mPerM) > (this.taParallaxPx * 2 * tanH) / t.height));
    // (the image's motion this frame [px]: the camera's turn — its line of sight's and its up's — and the nearest ground's
    // parallax; what the motion's denser rays answer, next frame — motionBlock)
    if (prev && prev.region === cam.region) {
      // (the turn: the line of sight against its own 8 frames ago, over the time between — the flight's shake, a jitter
      // about the mean, cancels there; a frame's own difference took it for a turn, a few pixels in straight flight —
      // — in pixels a second: a frame's own pixels grow as the frames slow, the denser rays' then kept them denser)
      const past = this.fwdPast;
      const now = this.frameMs();
      past.push({ f: [...cam.fwd] as Vec3, at: now });
      if (past.length > 9) past.shift();
      const p0 = past[0]!;
      const turnRad =
        past.length > 1
          ? (Math.hypot(cam.fwd[0] - p0.f[0], cam.fwd[1] - p0.f[1], cam.fwd[2] - p0.f[2]) * 1000) / Math.max(now - p0.at, 1)
          : 0;
      const px = t.height / (2 * tanH);
      this.imageTurnPx = turnRad * px;
      // (Q5 VIPER C2: the image's motion this frame [px] — the turn since the last frame and the nearest ground's parallax —, not a
      // second's: a stepped flight's frames come slowly in wall time, a turn per second told nothing of a frame's)
      const pf = past.length > 1 ? past[past.length - 2]!.f : cam.fwd;
      const turnFrame = Math.hypot(cam.fwd[0] - pf[0], cam.fwd[1] - pf[1], cam.fwd[2] - pf[2]) * px;
      const groundFrame = ln && shift > 0 ? (shift / Math.max(this.nearestSurfaceM(ln, mPerM), 1)) * px : 0;
      this.frameMotionPx = turnFrame + groundFrame;
      // (the seen ground's slide [px a second]: fifteen of the view's directions, those below the horizon each to the
      // ground — its height over it, flat, no farther than 40 km —, the camera's move over the body across each over its
      // distance; their mean, the sky's nothing — as fast as the ground slides, as much of it as the view shows. Not the
      // ground under the craft — out of view, a few hundred metres off at any low height: every flight over the line)
      this.imageGroundPx = 0;
      const dt = (now - (past[past.length - 2]?.at ?? now)) / 1000;
      if (ln && at && prev.at && prev.near?.index === ln.index && dt > 0 && dt < 0.5) {
        const id = this.lastBodies[ln.index]?.id;
        const h = id && solarBody(id) ? heightOverGround(id, bodyEye(ln).map((x) => x * ln.radius) as Vec3) : 0;
        const r = Math.hypot(at[0], at[1], at[2]);
        if (h > 0 && r > 0) {
          const up = at.map((x) => x / r);
          const vel = at.map((x, i) => (x - prev.at![i]!) / dt);
          const body = (v: Vec3) => ln.axes.map((a) => a[0]! * v[0] + a[1]! * v[1] + a[2]! * v[2]);
          let sum = 0;
          for (const y of [-0.45, -0.15, 0.15])
            for (const x of [-0.7, -0.35, 0, 0.35, 0.7]) {
              const d = [0, 1, 2].map((k) => cam.fwd[k]! + x * tanH * asp * cam.right[k]! + y * tanH * cam.up[k]!) as Vec3;
              const dl = Math.hypot(d[0], d[1], d[2]);
              const db = body([d[0] / dl, d[1] / dl, d[2] / dl]);
              const down = -(db[0]! * up[0]! + db[1]! * up[1]! + db[2]! * up[2]!);
              if (down < 0.01) continue;
              const along = vel[0]! * db[0]! + vel[1]! * db[1]! + vel[2]! * db[2]!;
              const across = Math.hypot(vel[0]! - along * db[0]!, vel[1]! - along * db[1]!, vel[2]! - along * db[2]!);
              // (ground farther than 40 km — an orbit's, a high cruise's — left out, not counted as at 40 km: low
              // flight only)
              if (h / down > 40_000) continue;
              sum += across / (h / down);
            }
          this.imageGroundPx = (sum / 15) * px;
        }
      }
    } else {
      this.fwdPast.length = 0;
      this.imageTurnPx = this.imageGroundPx = 0;
      this.frameMotionPx = Number.POSITIVE_INFINITY;
    }
    // (a jump: the other region, or the distance to the hole changed by more than 5 % in a frame, or a translation)
    const jumped = !prev || prev.region !== cam.region || Math.abs(cam.r - prev.r) > 0.05 * Math.max(cam.r, 1e-9) || moved;
    const on = s.temporalReprojection && this.taPhase === "realtime" && ta.valid && !jumped;
    const near = ln
      ? { index: ln.index, centre: [...ln.centre] as Vec3, radius: ln.radius, axes: ln.axes.map((a) => [...a]) as [Vec3, Vec3, Vec3] }
      : null;
    this.taPrev = {
      right: [...cam.right],
      up: [...cam.up],
      fwd: [...cam.fwd],
      tanH,
      asp,
      pre,
      r: cam.r,
      region: cam.region,
      time: this.lastTime,
      near,
      at,
    };
    // (the camera stopped after moving — a pause between two inputs, or for good: the refinement's first
    // passes drawn in bands, the rest of the image the last frame's sparse rays; the history kept where no
    // band has passed yet, handed over to the refined pixels by their samples, its weight gone after
    // HANDOVER_PASSES full passes. It was replaced at once by that image: a pause of one frame between two
    // inputs dropped the history to the blocks of a single frame — 27 dB in a turn, ~0 accumulated weight)
    // (no refinement — its samples asked for: none —: the history and its stars kept as they are)
    const passes = Math.max(1, Math.min(HANDOVER_PASSES, s.targetSpp));
    const hold =
      !on &&
      s.temporalReprojection &&
      this.taPhase !== "realtime" &&
      ta.valid &&
      !jumped &&
      (ta.moving || ta.held) &&
      this.sampleIndex < passes;
    if (hold) {
      ta.albOk = false;
      this.encodeHandover(enc, t, ta, pre, passes);
      return false;
    }
    if (ta.held) {
      ta.idx = 1 - ta.idx; // (the hand-over: the latest image)
      ta.albOk = false;
    }
    ta.held = false;
    ta.moving = on;
    const stars = this.starsSplat && this.taPhase === "realtime";
    if (!on) {
      // (refresh the history from the image: the next moving frame starts from it — a realtime one, its
      // splatted stars then drawn over it)
      enc.copyTextureToTexture({ texture: t.hdr, mipLevel: 0 }, { texture: ta.hist[ta.idx]! }, [t.width, t.height]);
      ta.valid = true;
      ta.albOk = false;
      ta.pre = pre;
      if (stars) this.encodeStars(enc, t, ta.idx);
      return false;
    }
    const p = prev!;
    // (the camera's move against the near body: its centre's shift, the other way)
    let move: Vec3 = [0, 0, 0];
    if (near && p.near && p.near.index === near.index) {
      const k = near.radius;
      move = [(p.near.centre[0] - near.centre[0]) * k, (p.near.centre[1] - near.centre[1]) * k, (p.near.centre[2] - near.centre[2]) * k];
    }
    // (the near body's ground: within 30 of its radii — drawn afresh, not reprojected; unless the camera is
    // carried with it — on the body's own axes, where it was to a centimetre and turned less than a quarter
    // of a pixel: standing on a turning world, the view held or following the Sun. Its ground then stays
    // where it was in the image: taken from the same pixel (the sky still turned). Drawn afresh in 2×2
    // blocks each frame, its ridges — met by a ray march whose steps grow with the distance — came and
    // went: the ground shook)
    let still = false;
    let held = false;
    if (near && p.near && p.near.index === near.index) {
      const onAxes = (v: Vec3, A: Vec3[]) => A.map((a) => v[0] * a[0]! + v[1] * a[1]! + v[2] * a[2]!);
      const dist = (a: number[], b: number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
      const mMetres =
        dist(onAxes(near.centre, near.axes), onAxes(p.near.centre, p.near.axes)) * near.radius * 1476.625 * (s.massSolar || 1);
      const turn =
        dist(onAxes(cam.fwd as Vec3, near.axes), onAxes(p.fwd, p.near.axes)) +
        dist(onAxes(cam.up as Vec3, near.axes), onAxes(p.up, p.near.axes));
      // (and the light not changed at once: a new date, the history lit as it was — within 5 s of the
      // scene's clock a frame, the Sun turns 0.02° over the ground)
      const step = Math.abs(this.lastTime - p.time) * (1476.625 / C_MPS) * (s.massSolar || 1);
      still = this.carryGround && mMetres < 0.01 && turn < (0.25 * 2 * tanH) / t.height && step < 5; // (the centre's round-off: tenths of a millimetre)
      this.taStill = { still, mMetres, turn };
      // (held: still and the scene's clock not moved — a pause, the world frozen —: the raster's history may average many frames)
      held = still && step === 0;
    }
    // (rigid: the camera moving over the near body — its ground reprojected by the body's motion, R4)
    const rigid = !!(near && p.near && p.near.index === near.index && !still && this.reprojectGround);
    const turnRows: [Vec3, Vec3, Vec3] = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ];
    if (rigid) {
      const A = near!.axes,
        B = p.near!.axes;
      for (let j = 0; j < 3; j++)
        for (let k = 0; k < 3; k++) turnRows[j]![k] = B[0]![j]! * A[0]![k]! + B[1]![j]! * A[1]![k]! + B[2]![j]! * A[2]![k]!;
    }
    d.queue.writeBuffer(
      ta.buf,
      0,
      new Float32Array([
        ...cam.right,
        tanH,
        ...cam.up,
        asp,
        ...cam.fwd,
        this.taParams[2],
        ...p.right,
        p.tanH,
        ...p.up,
        p.asp,
        ...p.fwd,
        // (w: a new publication of the scenery drawn this frame — its generation changed: the history's rejection by identity
        // turns away what it brought or took, post.wgsl identityKept)
        this.republishedNow(),
        // (the history's exposure to this frame's; on; a fresh pixel's least α, a pixel between rays' weight)
        pre / p.pre,
        1,
        // (the raster's ground fresh at every pixel each frame: a third of it — the history antialiases, it does not carry the
        // image, its resampling under the motion's magnification smearing the ground at 1/16)
        // (held — the camera still, the clock stopped —: its least α down to rasterHeldAlpha, the history averaging ~1/α frames —
        // the jittered quarter-shading's noise floor, ~2 % a pixel frame to frame, converging instead: C0-12's ≤ 1 % frozen; any
        // move or tick gives the third back at once)
        // (PLAN-J2 J2-6, one long history — the temporal upsampling running —: this pass's own short, its least α
        // raised to singleNativeAlpha; the long one the upsampling's alone, its α the one this pass had — TU.u.w)
        this.nativeAlphaFor(
          t,
          this.rasterLiteNow ? (held ? this.rasterHeldAlpha : Math.max(this.taParams[0], RASTER_LITE_ALPHA)) : this.taParams[0],
        ),
        this.taParams[1],
        // (w: the ground's reach — negative: carried with it, the same pixel)
        ...move,
        near ? (still ? -30 : 30) * near.radius : 0,
        // (the near body's centre now [M], its ground reprojected rigidly — moving over it, not carried: R4)
        ...(rigid ? near!.centre.map((c) => c * near!.radius) : [0, 0, 0]),
        rigid ? 1 : 0,
        // (its turn between the frames: an offset from its centre now → then, Σ a_prev[i] (a_now[i] · v))
        // (w of the rows: m2.w J2-6's floor of the carried ground's α — 0 off; m0.w, m1.w unused — J2-5's disocclusion's, retired)
        ...turnRows.flatMap((r, k) => [...r, k === 2 && this.taauLongAlpha > 0 ? this.singleNativeAlpha : 0]),
        // (the motion blur's shutter — over a frame of the usual length: a late frame's move, two or three times longer, smeared
        // the ground for that frame, a blur every second or so; w: the history's albedo beside it — RASTER_DETAIL)
        this.shutterShare(s.motionBlur),
        0,
        0,
        this.rasterDetailNow && ta.albOk ? 1 : 0,
      ]),
    );
    this.refreshTemporalMotion(ta);
    if (this.stageProbe) {
      if (!this.stageShade || this.stageShade.width !== t.width || this.stageShade.height !== t.height) {
        this.stageShade?.destroy();
        this.stageShade = d.createTexture({
          size: [t.width, t.height],
          format: "rgba16float",
          usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC,
          label: "stage probe: shade",
        });
      }
      enc.copyTextureToTexture({ texture: t.hdr, mipLevel: 0 }, { texture: this.stageShade }, [t.width, t.height]);
    }
    const pass = enc.beginComputePass(this.prof.pass("temporal"));
    pass.setPipeline(this.postTemporal);
    pass.setBindGroup(0, ta.binds[ta.idx]!);
    pass.dispatchWorkgroups(Math.ceil(t.width / 8), Math.ceil(t.height / 8));
    pass.end();
    ta.idx = 1 - ta.idx;
    ta.albOk = true;
    ta.pre = pre;
    // (the canvas's own image from it and this frame's samples, before the image is overwritten by the native result)
    this.encodeTaau(enc, t, stars);
    if (stars) this.encodeStars(enc, t, ta.idx);
    else enc.copyTextureToTexture({ texture: ta.hist[ta.idx]! }, { texture: t.hdr, mipLevel: 0 }, [t.width, t.height]);
    return true;
  }

  /** the temporal upsampling (post.wgsl taau): on where the live image is rendered under the canvas, moving. On by default
   *  since Q6b (4 Nov 2026): measured the same motion a frame for every mode (tests/e2e/motion-quality.e2e.test.ts), it beats
   *  the display's Catmull–Rom in a turn — Tarifa 39.6 → 44.4 dB, sharpness 0.74 → 0.95 of the reference, ≈ +1.8 ms. (Off
   *  from 21 Oct: a flight in real time, its motion a frame unlike from one mode to another — PERF-2026-10-21.md.) */
  taauOn = true;
  /**
   * PLAN-J2 J2-0 — the image's sharpness, image by image (src/frame-probes.ts): on, each image drawn ends with the Laplacian's
   * energy of the scene's colour in a box (`sharpBox`), logged in `sharpLog` with its scale and source. Off by default: nothing
   * created, nothing encoded.
   */
  sharpProbe = false;
  private sharp: SharpnessProbe | null = null;
  get sharpLog(): SharpRow[] {
    return this.sharp?.log ?? [];
  }
  get sharpSkipped(): number {
    return this.sharp?.skipped ?? 0;
  }
  /** the box measured [fractions of the image: x0, y0, x1, y1] */
  get sharpBox(): [number, number, number, number] {
    return this.sharp?.box ?? [380 / 1600, 120 / 1000, 1220 / 1600, 700 / 1000];
  }
  set sharpBox(b: [number, number, number, number]) {
    this.sharp ??= new SharpnessProbe(this.device);
    this.sharp.box = b;
  }
  private encodeSharp(enc: GPUCommandEncoder, t: Target, s: Settings, phase: string) {
    this.sharp ??= new SharpnessProbe(this.device);
    const u = t.taau?.on ? t.taau : null;
    const cv = this.context.canvas as HTMLCanvasElement;
    const ev = this.ev(s);
    this.sharp.encode(enc, u ? u.out : t.hdr, u ? u.w : t.width, u ? u.h : t.height, 2 ** ev / preExposure(ev), {
      frame: this.frameStamp,
      t: performance.now(),
      scale: (u ? u.w : t.width) / Math.max(cv.width, 1),
      renderScale: t.width / Math.max(cv.width, 1),
      source: u ? "taau image" : "hdr",
      phase,
      invalidations: this.invalidations,
    });
  }
  /**
   * PLAN-J2 J2-0 — the reconstruction's stages kept for a read (the sea's white points: where they come from): on, each image the
   * temporal pass runs on copies the native image entering it (`hdr` resolved — the shading, the rays —) aside; `sceneStages()`
   * then reads that copy, the native history it made (`temporal`) and the temporal upsampling's image (`taau`), the same image's,
   * in one submission. Off by default: no copy, no texture.
   */
  stageProbe = false;
  private stageShade: GPUTexture | null = null;
  /** its samples' kernel σ [output px] (×scale: render px) */
  taauSigma = 0.5;
  /** its kernel σ on water [output px] (the raster's mark tells it — trace.wgsl rasterMark): the sea's glints far off filtered as
   *  the reference does (Q6d: at 0.5 the far sea 1.33 of the reference's sharpness, at 0.7 1.05; the land at 0.7 lost 0.15) */
  taauSigmaWater = 0.7;
  /** the native result's weight in its history each frame (post.wgsl taau: no drift where few samples land) */
  taauNative = 0.02;

  private dropTaau(t: Target) {
    const u = t.taau;
    if (!u) return;
    u.hist.forEach((h) => h.destroy());
    u.out.destroy();
    u.buf.destroy();
    t.taau = null;
  }

  /**
   * The temporal upsampling's pass, after the native temporal one (ta.idx its result): at the canvas's size where the live
   * image is rendered under it — else off, the display upscaling the render as before.
   */
  /** whether the temporal upsampling runs for this target: on, the live image rendered under the canvas (moving) */
  private taauWanted(t: Target) {
    const cv = this.context.canvas as HTMLCanvasElement;
    return (
      this.taauOn &&
      !!this.postTaau &&
      t === this.live &&
      !!t.temporal &&
      cv.width > t.width * 1.01 &&
      cv.height > t.height * 1.01 &&
      !this.costViewMode
    );
  }

  private encodeTaau(enc: GPUCommandEncoder, t: Target, stars: boolean) {
    const cv = this.context.canvas as HTMLCanvasElement;
    const W = cv.width,
      H = cv.height;
    if (!this.taauWanted(t)) {
      if (t.taau) t.taau.on = false;
      return;
    }
    const d = this.device;
    if (!t.taau || t.taau.w !== W || t.taau.h !== H) {
      this.dropTaau(t);
      const mk = (label: string) =>
        d.createTexture({
          label,
          size: [W, H],
          format: "rgba16float",
          // (COPY_SRC: the image read back — sceneColor, PLAN-J1 J1-6)
          usage:
            GPUTextureUsage.TEXTURE_BINDING |
            GPUTextureUsage.STORAGE_BINDING |
            GPUTextureUsage.COPY_SRC |
            (label === "taau image" ? GPUTextureUsage.RENDER_ATTACHMENT : 0),
        });
      t.taau = {
        w: W,
        h: H,
        hist: [mk("taau history 0"), mk("taau history 1")],
        out: mk("taau image"),
        buf: d.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
        binds: new Map(),
        idx: 0,
        valid: false,
        on: false,
        displayBinds: new Map(),
      };
    }
    const u = t.taau;
    const ta = t.temporal!;
    const motion = this.motionTexNow();
    const motionPrev = this.motionPrevNow();
    const ident = this.identNow(),
      identPrev = this.identPrevNow();
    const gen = `${this.motionGen(motion)}.${this.motionGen(motionPrev)}.${this.motionGen(ident)}.${this.motionGen(identPrev)}`;
    const key = `${u.idx}:${ta.idx}:${gen}`;
    let bind = u.binds.get(key);
    if (!bind) {
      bind = d.createBindGroup({
        layout: this.postTaau.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: t.hdr.createView({ baseMipLevel: 0, mipLevelCount: 1 }) },
          { binding: 1, resource: this.clampSampler },
          { binding: 2, resource: u.hist[1 - u.idx]!.createView() },
          { binding: 3, resource: u.hist[u.idx]!.createView() },
          { binding: 6, resource: { buffer: t.stamps } },
          { binding: 11, resource: { buffer: t.moments } },
          { binding: 21, resource: { buffer: ta.buf } },
          { binding: 23, resource: { buffer: t.stars } },
          { binding: 25, resource: ta.hist[ta.idx]!.createView() },
          { binding: 26, resource: u.out.createView() },
          { binding: 27, resource: { buffer: u.buf } },
          { binding: 49, resource: motion.createView() },
          { binding: 50, resource: motionPrev.createView() },
          { binding: 51, resource: ident.createView() },
          { binding: 52, resource: identPrev.createView() },
          { binding: 53, resource: { buffer: this.idRejectBuf() } },
        ],
      });
      // (a new motion texture: the bind groups made for the old ones dropped)
      for (const k of u.binds.keys()) if (!k.endsWith(`:${gen}`)) u.binds.delete(k);
      u.binds.set(key, bind);
    }
    const scale = t.width / W;
    const f = new Float32Array(8);
    f.set([this.taauNative, Math.max(this.taauSigmaWater * scale, 0.3), Math.max(this.taauSigma * scale, 0.3), u.valid ? 1 : 0]);
    // (u.w: J2-6 — the upsampling's own least α, its float's bits, when the native pass keeps a short history; 0: TA.k.z, shared)
    new Uint32Array(f.buffer).set([this.frameStamp, this.rasterHaltonNow ? 1 : 0, stars ? 1 : 0, 0], 4);
    if (this.taauLongAlpha > 0) f[7] = this.taauLongAlpha;
    d.queue.writeBuffer(u.buf, 0, f);
    const pass = enc.beginComputePass(this.prof.pass("taau"));
    pass.setPipeline(this.postTaau);
    pass.setBindGroup(0, bind);
    pass.dispatchWorkgroups(Math.ceil(W / 8), Math.ceil(H / 8));
    pass.end();
    u.idx = 1 - u.idx;
    u.valid = true;
    u.on = true;
  }

  /** the display's bind group with the temporal upsampling's image in the render's place */
  private taauDisplayBind(t: Target, pipeline: GPURenderPipeline): GPUBindGroup | null {
    const u = t.taau!;
    let b = u.displayBinds.get(pipeline);
    if (!b) {
      const base = t.displayBinds.get(pipeline);
      if (!base) return null;
      b = this.device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: u.out.createView() },
          { binding: 1, resource: { buffer: this.displayBuf } },
          { binding: 2, resource: t.bloomTex.createView({ baseMipLevel: 0, mipLevelCount: 1 }) },
          { binding: 3, resource: this.clampSampler },
          { binding: 4, resource: { buffer: t.polGrid } },
          { binding: 5, resource: this.ship.target(t.hdr).resolved.createView() },
          { binding: 6, resource: this.ship.target(t.hdr).plume.createView() },
          { binding: 7, resource: (t.dof?.tex ?? this.dofDummy).createView() },
          { binding: 8, resource: t.bloomTex.createView() },
          { binding: 9, resource: { buffer: t.flare.out } },
          { binding: 10, resource: this.lensDirt.createView() },
          { binding: 11, resource: this.ship.target(t.hdr).scene.createView() },
          { binding: 12, resource: this.ship.target(t.hdr).hullDist.createView() },
        ],
      });
      u.displayBinds.set(pipeline, b);
    }
    return b;
  }

  /** The image: history k with the realtime frame's splatted stars over it (R8; it keeps none itself). */
  private encodeStars(enc: GPUCommandEncoder, t: Target, k: number) {
    const pass = enc.beginComputePass(this.prof.pass("stars"));
    pass.setPipeline(this.postStars);
    pass.setBindGroup(0, t.temporal!.starBinds[k]!);
    pass.dispatchWorkgroups(Math.ceil(t.width / 8), Math.ceil(t.height / 8));
    pass.end();
  }

  /**
   * The camera held after moving (post.wgsl temporal, TA.k.y = 2): the history it ended with (ta.idx,
   * the same pixels: the camera has not moved since) blended into the refined ones, into the other
   * image — the display's, and the next move's history (held).
   */
  /**
   * The live image carried over a resize: the camera held after moving, the image refines at the full scale — a new target,
   * its history empty: no hand-over (encodeHandover), the first pass's rows not yet refined showed the bare samples (the
   * raster's ground shaded one pixel in sixteen: black) for a pass's time, ~8 s on an M1. The old target's last history
   * copied here at its resize; the new one's made from it, resampled, in encodeTemporal (and back the other way when the
   * camera moves again: the refined image the motion's first history). Its weight a sample's at most (the history's α is
   * its accumulated weight, up to 15): resampled, blurred, it fills the rows the refinement has not reached and gives way to
   * it from the first pass — at its full weight the refined image was a fourteenth of a pixel after a pass, 8 s on an M1.
   */
  private historyCarry: { tex: GPUTexture; pre: number; moving: boolean } | null = null;
  private resamplePipe: GPUComputePipeline | null = null;
  private keepHistory(old: Target) {
    const ta = old.temporal!;
    const prev = this.historyCarry;
    if (prev) this.device.queue.onSubmittedWorkDone().then(() => prev.tex.destroy());
    const tex = this.device.createTexture({
      size: [old.width, old.height],
      format: "rgba16float",
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    const enc = this.device.createCommandEncoder();
    enc.copyTextureToTexture({ texture: ta.hist[ta.idx]! }, { texture: tex }, [old.width, old.height]);
    this.device.queue.submit([enc.finish()]);
    this.historyCarry = { tex, pre: ta.pre, moving: ta.moving || ta.held };
  }
  private carryHistory(enc: GPUCommandEncoder, ta: NonNullable<Target["temporal"]>) {
    const c = this.historyCarry;
    if (!c) return;
    this.historyCarry = null;
    // (its resample not in yet — the first frames —: the history starts afresh, as without a carry)
    if (!this.resamplePipe) {
      this.askSmallPipes();
      return;
    }
    const dst = ta.hist[ta.idx]!;
    const pass = enc.beginComputePass();
    pass.setPipeline(this.resamplePipe);
    pass.setBindGroup(
      0,
      this.device.createBindGroup({
        layout: this.resamplePipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: c.tex.createView() },
          { binding: 1, resource: this.clampSampler },
          { binding: 2, resource: dst.createView() },
        ],
      }),
    );
    pass.dispatchWorkgroups(Math.ceil(dst.width / 8), Math.ceil(dst.height / 8));
    pass.end();
    ta.valid = true;
    ta.albOk = false;
    ta.pre = c.pre;
    ta.moving = c.moving;
    // (let go once this frame is submitted: the next encodeTemporal)
    this.carryRetired = c.tex;
  }
  private carryRetired: GPUTexture | null = null;

  private encodeHandover(enc: GPUCommandEncoder, t: Target, ta: NonNullable<Target["temporal"]>, pre: number, passes: number) {
    if (!ta.held) ta.from = this.frameStamp;
    const k = new Float32Array(52);
    // (k: the history's exposure to this frame's, the mode; mb.y: the history's weight left, z: the
    // hand-over's first frame — the history has the samples before, the realtime ones)
    k.set([pre / ta.pre, 2], 24);
    k[49] = Math.max(0, 1 - (this.sampleIndex + 1) / passes); // (0 on the last: no step when it ends)
    new Uint32Array(k.buffer)[50] = ta.from;
    this.device.queue.writeBuffer(ta.buf, 0, k);
    this.refreshTemporalMotion(ta);
    const pass = enc.beginComputePass(this.prof.pass("temporal"));
    pass.setPipeline(this.postTemporal);
    pass.setBindGroup(0, ta.binds[ta.idx]!);
    pass.dispatchWorkgroups(Math.ceil(t.width / 8), Math.ceil(t.height / 8));
    pass.end();
    ta.held = true;
    enc.copyTextureToTexture({ texture: ta.hist[1 - ta.idx]! }, { texture: t.hdr, mipLevel: 0 }, [t.width, t.height]);
  }

  /**
   * The camera's motion blur over the reprojected image (the temporal pass's camera motion and depth),
   * into its own image, copied back: the bloom, the ship over it, the display follow.
   */
  private encodeMotionBlur(enc: GPUCommandEncoder, t: Target) {
    const ta = t.temporal;
    if (!ta) return;
    // (the moving meshes' and the craft's own motion read — PLAN-J1 J1-5: the craft in the scene, blurred by its motion, not the
    // ground's behind it)
    const motion = this.motionTexNow();
    if (!t.blur || t.blur.motion !== motion) {
      const tex =
        t.blur?.tex ??
        this.device.createTexture({
          size: [t.width, t.height],
          format: "rgba16float",
          usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC,
        });
      const bind = this.device.createBindGroup({
        layout: this.postMotion.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: t.hdr.createView({ baseMipLevel: 0, mipLevelCount: 1 }) },
          { binding: 2, resource: tex.createView() },
          { binding: 11, resource: { buffer: t.moments } },
          { binding: 21, resource: { buffer: ta.buf } },
          { binding: 49, resource: motion.createView() },
        ],
      });
      t.blur = { tex, bind, motion };
    }
    const pass = enc.beginComputePass(this.prof.pass("motion blur"));
    pass.setPipeline(this.postMotion);
    pass.setBindGroup(0, t.blur.bind);
    pass.dispatchWorkgroups(Math.ceil(t.width / 8), Math.ceil(t.height / 8));
    pass.end();
    enc.copyTextureToTexture({ texture: t.blur.tex }, { texture: t.hdr, mipLevel: 0 }, [t.width, t.height]);
  }

  /**
   * The occlusion depth (post.wgsl occlusion): each pixel's own traced depth where a ray landed this frame,
   * else the nearest of the fresh rays that enclose it — what the astronaut, the grass, the stones, the
   * vessels, the station and the Endurance are hidden by. moments.y stays the depth of field's.
   */
  private encodeSceneDepth(enc: GPUCommandEncoder, t: Target) {
    // (the clouds before it, the cloud pass's this frame — else a 1 × 1 of nothing)
    const mk = (a: GPUTexture, b: GPUTexture) =>
      this.device.createBindGroup({
        layout: this.postOcclusion.getBindGroupLayout(0),
        entries: [
          { binding: 5, resource: { buffer: t.resolveBuf } },
          { binding: 6, resource: { buffer: t.stamps } },
          { binding: 11, resource: { buffer: t.moments } },
          { binding: 24, resource: { buffer: t.sceneDepth } },
          { binding: 47, resource: a.createView() },
          { binding: 48, resource: b.createView() },
        ],
      });
    this.occlusionCloudDummy ??= this.device.createTexture({ size: [1, 1], format: "rgba32float", usage: GPUTextureUsage.TEXTURE_BINDING });
    let bind: GPUBindGroup;
    if (this.cloudPassDrawn && t.cloudA && t.cloudB) {
      if (t.sceneDepthCloudBind?.tex !== t.cloudA) t.sceneDepthCloudBind = { tex: t.cloudA, bind: mk(t.cloudA, t.cloudB) };
      bind = t.sceneDepthCloudBind.bind;
    } else bind = t.sceneDepthBind ??= mk(this.occlusionCloudDummy, this.occlusionCloudDummy);
    const pass = enc.beginComputePass(this.prof.pass("occlusion depth"));
    pass.setPipeline(this.postOcclusion);
    pass.setBindGroup(0, bind);
    pass.dispatchWorkgroups(Math.ceil(t.width / 8), Math.ceil(t.height / 8));
    pass.end();
  }

  private encodeDenoise(enc: GPUCommandEncoder, t: Target, s: Settings) {
    const d = this.device;
    if (!t.denoise) {
      const tex = d.createTexture({
        size: [t.width, t.height],
        format: "rgba16float",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING,
      });
      const hdr0 = t.hdr.createView({ baseMipLevel: 0, mipLevelCount: 1 });
      const tmp = tex.createView();
      const bufs = [0, 1, 2, 3].map(() => d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
      const binds = bufs.map((buf, i) =>
        d.createBindGroup({
          layout: this.postAtrous.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: i % 2 === 0 ? hdr0 : tmp },
            { binding: 2, resource: i % 2 === 0 ? tmp : hdr0 },
            { binding: 12, resource: { buffer: buf } },
          ],
        }),
      );
      t.denoise = { tex, bufs, binds };
    }
    t.denoise.bufs.forEach((b, i) => d.queue.writeBuffer(b, 0, new Float32Array([2 ** i, 1.5 * s.denoiseStrength, i, 0])));
    for (const g of t.denoise.binds) {
      const pass = enc.beginComputePass(this.prof.pass("denoise"));
      pass.setPipeline(this.postAtrous);
      pass.setBindGroup(0, g);
      pass.dispatchWorkgroups(Math.ceil(t.width / 8), Math.ceil(t.height / 8));
      pass.end();
    }
  }

  /** The craft (ShipRenderer.encodeShip) for target t: `inScene` — PLAN-J1 J1-5 — into the live image's scene before the history,
   *  with its motion and identity in the scene's targets (the Earth's visibility's, else the renderer's own motion target);
   *  else composited by the display after it, as before. */
  /** The live image's motion target the meshes drawn into the scene before the history write (the craft — J1-5 —, the
   *  astronaut and the living ground): the visibility pass's, its size; else the renderer's own, cleared — once a frame: the
   *  getter encodePost hands both */
  private sceneMotion(enc: GPUCommandEncoder, t: Target): GPUTexture {
    const terrainMotion = this.terrainRaster?.motionTexture() ?? null;
    return terrainMotion && terrainMotion.width === t.width && terrainMotion.height === t.height
      ? terrainMotion
      : this.craftMotionTarget(enc, t);
  }
  /** the flown craft's inside put together at the canvas's size by the temporal upsampling (ship.wgsl fineIn) — a measuring lever */
  cockpitFine = true;
  /** its point in the pixel this frame (post.wgsl taau: the same index), the render's scale; null: at its centre — seen from outside, the
   *  image held, no upsampling */
  private shipFine(t: Target, s: Settings) {
    if (!this.cockpitFine || !s.ship || (s.shipMount !== "cockpit" && s.shipMount !== "cabin")) return null;
    if (this.taPhase !== "realtime" || !this.taauWanted(t)) return null;
    return { i: (this.frameStamp % 16) + 1, k: t.width / (this.context.canvas as HTMLCanvasElement).width };
  }
  private encodeShipNow(enc: GPUCommandEncoder, t: Target, s: Settings, inScene: boolean, motionNow?: () => GPUTexture) {
    let compose: ShipCompose | undefined;
    if (inScene) {
      const own = this.terrainRaster?.surfaceTextures() ?? null;
      const motion = motionNow ? motionNow() : this.sceneMotion(enc, t);
      compose = { frame: this.frameStamp, motion, identity: own?.identity ?? null, stars: t.stars };
    }
    // (G4-3D, 7th lot: this frame's map from the Sun — relief and buildings — read on the GIS objects; none when it was not drawn now)
    const ax = this.earthAxesCam;
    this.ship.setSceneSun(
      this.sunDrawn && this.sunFrame === this.frameStamp && ax ? { axes: ax, table: this.sunTable, cascades: this.sunCascadeRows } : null,
    );
    this.ship.encodeShip(
      enc,
      t.hdr,
      {
        // (W14h — the EOTS on the gaze: our own craft seen through — not drawn)
        vessel: (s.ship && !this.seeThrough) || (!s.ship && this.shipInView) ? s.vessel : undefined,
        place: !s.ship && this.shipInView ? this.shipPlace! : undefined,
        others: this.shipOthers(s),
        sea: this.shipSea(s),
        lift: this.liftNow ? this.sceneryLiftNow : null,
        keyDir: this.shipKeyDir(),
        // (J3-2: the aerial table written this frame — the realtime image, the camera in a world's air)
        airOn: this.shipAirOn,
        mPerM: 1476.625 * (s.massSolar || 1),
        forceShadow: !!this.character?.active,
        inside: s.ship && (s.shipMount === "cockpit" || s.shipMount === "cabin"),
        fine: inScene ? this.shipFine(t, s) : null,
        // (the own mask only where the next frame's cockpit mask can use it: a realtime frame, no cost view, no
        // depth of field)
        ownMask:
          this.cockpitMask &&
          !this.seeThrough &&
          s.ship &&
          (s.shipMount === "cockpit" || s.shipMount === "cabin") &&
          t === this.live &&
          this.taPhase === "realtime" &&
          !this.costViewMode &&
          !this.dofOn(s, t),
        dash: this.cockpitDash ?? undefined,
        controls: this.cockpitControls ?? undefined,
        gear: this.shipGear ?? undefined,
        jet: s.vessel === "f35" && this.jetPose ? { ...this.jetPose, ...this.jetForce } : null,
        a320:
          s.vessel === "a320" && this.a320Pose
            ? { props: { ...this.a320Pose.props, ...this.a320Force }, spins: this.a320Pose.spins }
            : null,
        shuttle:
          s.vessel === "shuttle" && this.shuttlePose
            ? { ...this.shuttlePose, props: { ...this.shuttlePose.props, ...this.shuttleForce } }
            : null,
        heli: isHeli(s.vessel) ? this.heliPose : null,
        a320Deck: s.vessel === "a320" && this.a320Deck ? { ...this.a320Deck, ...this.a320Force } : null,
        shuttleDeck: s.vessel === "shuttle" ? this.shuttleDeck : null,
        heliDeck: isHeli(s.vessel) ? this.heliDeck : null,
        cabin:
          isHeli(s.vessel) && this.heliDeck
            ? lampsOf({ cabinLight: Number(this.heliDeck["heli/light"] ?? 0), nightLighting: s.nightLighting }, this.cockpitGlow)
            : lampsOf(s, this.cockpitGlow),
        pcd: s.vessel === "f35" ? this.pcdLook : null,
        a320Glass: s.vessel === "a320" && this.a320Deck ? this.a320Glass : null,
        lamps: {
          ...(this.followLamps ?? { navLights: s.navLights, strobeLights: s.strobeLights, landingLights: s.landingLights }),
          t: this.frameMs() / 1000,
        },
        search: this.searchNow(s),
        glares: this.glaresNow(s),
        flood: this.floodNow(s),
        mount: this.shipPose ?? (s.shipMount as Mount),
        lean: this.shipLean,
        look: [s.shipLookYaw, s.shipLookPitch],
        fov: s.fov,
        aspect: t.width / t.height,
        albedo: s.shipAlbedo,
        metal: s.shipMetal,
        rough: s.shipRough,
        light: s.shipLight,
        coat: s.shipCoat,
        scratches: this.lookCamera && !this.lens && s.ship && s.shipMount === "cockpit" && t === this.live ? this.canopyScratches : 0,
        pre: preExposure(this.ev(s)),
        plasma: this.shipPlasma,
        reentry: this.shipReentry,
        probeAxes: this.shipProbeAxes,
        thrust: this.shipThrust,
        glow: preExposure(this.ev(s)) / 2 ** this.ev(s),
        contrails: this.shipContrails,
      },
      // (on foot: the astronaut and the grass before it hide the hull — else the station or JWST, before it in orbit)
      this.characterRenderer.occluder ??
        (this.station.depthTexture()
          ? { depth: this.station.depthTexture()!, rect: this.station.rect }
          : this.jwst.depthTexture()
            ? { depth: this.jwst.depthTexture()!, rect: this.jwst.rect }
            : this.soho.depthTexture()
              ? { depth: this.soho.depthTexture()!, rect: this.soho.rect }
              : this.camp.depthTexture()
                ? { depth: this.camp.depthTexture()!, rect: this.camp.rect }
                : undefined),
      t.sceneDepth,
      compose,
    );
    if (t === this.live) this.encodeCctv(enc);
    // (the own mask drawn this frame: the next realtime trace's cockpit mask — encodeCockpitMask)
    if (t === this.live) this.ownMaskStamp = this.ship.ownDrawn ? this.frameStamp : -1;
    // (where it was drawn: the display reads its image there, the bloom too)
    const box = this.ship.rectFor(t.hdr);
    const rect = new Float32Array(box);
    // (debugSkip "box-rim": the box to its very edges, as before 29 Dec 2026 — the e2e craft-box's witness)
    const read = this.ship.debugSkip.has("box-rim") ? rect : new Float32Array(innerBox(box, t.hdr.width, t.hdr.height));
    this.device.queue.writeBuffer(this.displayBuf, 112, read);
    this.device.queue.writeBuffer(t.shipRect, 0, rect);
    if (inScene) this.craftMotionOn ||= this.ship.composed;
  }

  private encodePost(enc: GPUCommandEncoder, t: Target, s?: Settings) {
    // (C4: stage 0 going off the scene come back — its state now, the meter left alone while its backdrop shows; drawn at the end)
    const stage0Out = s ? this.stage0OutNow(t, s) : null;
    this.stage0Backdrop = stage0Out?.fade ?? 0;
    // (the temporal upsampling's image shown only where its pass ran this frame — encodeTaau —; its history only if it ran the
    // last one too: a held camera's frames refine the native image alone, the history then a view ago)
    if (t.taau) {
      if (!t.taau.on) t.taau.valid = false;
      t.taau.on = false;
    }
    if (s?.polarization) {
      const { gw, gh } = this.polCells(s, t);
      const pass = enc.beginComputePass(this.prof.pass("polarization"));
      pass.setPipeline(this.postPolGrid);
      pass.setBindGroup(0, t.polGridPass);
      pass.dispatchWorkgroups(Math.ceil(gw / 8), Math.ceil(gh / 8));
      pass.end();
    }
    const r0 = t.gather.size > 16 ? 1 : 0; // index of the resolve pass (live view: after the gather pass)
    // (the bloom's levels only when something reads them: the glow, the lens flare's ghosts, an
    // instrument's beam, the depth of field's taps — without them, the glow at 0, its blur was black: 31 Dec 2026 —; its upsampling only for
    // the glow — the display weighs it by the glow's 0)
    const glow = !s || s.bloom > 0;
    const downs = glow || !s || s.lensFlare > 0 || !!this.beamSetup(s, t) || this.dofOn(s, t);
    t.postPasses.forEach((p, i) => {
      const label = p.label ?? "post";
      const skip = (label.startsWith("bloom down") && !downs) || (label.startsWith("bloom up") && !glow);
      if (!skip) {
        const pass = enc.beginComputePass(this.prof.pass(label));
        pass.setPipeline(p.pipeline);
        pass.setBindGroup(0, p.bind);
        pass.dispatchWorkgroups(Math.ceil(p.w / 8), Math.ceil(p.h / 8));
        pass.end();
      }
      // denoise right after the resolve; beam after the downsampling chain, before the bloom upsampling
      if (s && i === r0 && s.denoise && this.accumulated(t)) this.encodeDenoise(enc, t, s);
      const trace = s && i === r0 && t === this.live ? this.colTraceFrame(enc, t) : null;
      // (the craft drawn: PLAN-J1 J1-5 — on the live image, into the scene before the history — with the occlusion depth it is
      // tested and written against, made first —; elsewhere composited after it, as before)
      const shipOn = !!s && i === r0 && this.craftDrawn(s);
      const inScene = shipOn && t === this.live && this.shipInScene && this.ship.composeReady;
      if (s && i === r0 && t === this.live) this.craftMotionOn = false;
      // the occlusion depth the raster passes below test against (Z-P1: fresh, not the stale pixels' own)
      if (s && i === r0) this.encodeSceneDepth(enc, t);
      // (the live image's motion target, asked by the first mesh drawn into the scene — made, or cleared, once)
      let motion: GPUTexture | null = null;
      const motionNow = () => (motion ??= this.sceneMotion(enc, t));
      // Edmunds AAA world passes (volumetric clouds/geysers, geological wonders/wildlife, 3D forests, Brand's Camp)
      // drawn BEFORE the astronaut/grass & ship & temporal upsampling so foreground character/grass/ship ALWAYS
      // occlude distant trees, props & clouds cleanly and TAAU upscales the entire scene in one single pass!
      if (s && i === r0) this.encodeEdmundsWorld(enc, t, s, t === this.live ? motionNow : null);
      // (the astronaut and the living ground — grass, stones, low cover — and the astronaut's shadow on the ground, into the
      // live image before the history (24 Nov 2026): drawn after it, as they were, the temporal upsampling's image — the one
      // shown whenever the live image is rendered under the canvas — never had them: a ghost of the frame before's, leaked
      // through the pixels the interleaved shading leaves, was all that showed. Their pixels marked as the craft's (motion
      // w 1): whole this frame, unjittered, their history by their own motion)
      if (s && i === r0) this.encodeCharacter(enc, t, s, t === this.live ? motionNow : null);
      // (by night, a launch pad's floodlights on the land about it: before its own parts, lit as they are drawn)
      if (s && i === r0) this.encodePadFlood(enc, t, s);
      // (and the lights behind a Shuttle on its final: its runway, the haze)
      if (s && i === r0) this.encodeXenon(enc, t, s);
      // (the flown craft's own beams: its landing lights, a helicopter's searchlight)
      if (s && i === r0) this.encodeCraftBeams(enc, t, s);
      if (s && inScene) this.encodeShipNow(enc, t, s, true, motionNow);
      // (the near sea over all that stands in it — PLAN-MER-PROCHE-AAA —: the land, the walker, the craft, before the histories)
      if (s && i === r0 && t === this.live) this.encodeNearSea(enc, t, s, motionNow);
      if (s && i === r0 && t === this.live && this.encodeTemporal(enc, t, s) && s.motionBlur > 0 && !this.costViewMode)
        this.encodeMotionBlur(enc, t);
      if (trace) trace(enc);
      // the space station, where it is on its orbit (before the Ranger: its glass reflects it — not the craft in the scene's)
      if (s && i === r0) {
        this.encodeStation(enc, t, s);
        this.encodeJwst(enc, t, s);
        this.encodeSoho(enc, t, s);
        if (t === this.live) this.encodeUnderWave(enc, t, s);
      }
      if (s && shipOn && !inScene) this.encodeShipNow(enc, t, s, false);
      else if (i === r0 && !shipOn) {
        this.device.queue.writeBuffer(t.shipRect, 0, new Float32Array(4));
        if (t === this.live) this.ownMaskStamp = -1;
      }
      // the Endurance, over the traced image (before the bloom's levels are made from it)
      // (near it — 60 km —: drawn as a ship at its true size instead, holeShips)
      if (s && i === r0 && s.endurance && this.lastCam && !holeFleet.source?.()?.hideCinematic) {
        if (!this.endurance.ready) {
          this.enduranceLoading ??= loading
            .track(
              "endurance",
              "The Endurance",
              this.endurance.load((u) => loading.fetch(u, "endurance")),
            )
            .then(
              () => this.invalidate(),
              (e) => console.error("Endurance:", e),
            );
        } else {
          const pre = preExposure(this.ev(s));
          this.endurance.encode(enc, t.hdr, t.sceneDepth, s, this.lastCam, this.lastTime, pre, pre / 2 ** this.ev(s));
        }
      }

      // (a launch's flames, smoke and water: over all that stands there, before the glow)
      if (s && i === r0) this.encodeLaunchFx(enc, t, s);
      if (s && i === r0 + t.bloomLevels - 1) this.encodeBeam(enc, t, s);
    });
    // the depth of field, from the finished image and its depths (the Ranger, composited later, sharp)
    // (Sam, 29 Dec 2026: the city's lights on the water) read in the finished image before the lamps that are drawn over it — the
    // lighthouses have their own glitter —, after the temporal histories: a lamp under a pixel is steady there
    const shore = this.shoreLights;
    if (s && t === this.live && shore && this.shoreLightsOn && this.luxUnit > 0) {
      this.shoreLightRenderer ??= new ShoreLightRenderer(this.device);
      const eye = s.ship && this.shipPose ? shipToCamera(this.shipPose, s.shipLookYaw, s.shipLookPitch).t : [0, 0, 0];
      this.shoreLightRenderer.encode(
        enc,
        {
          target: t.taau?.on ? t.taau.out : t.hdr,
          depth: t.sceneDepth,
          marks: t.moments,
          depthSize: [t.width, t.height],
          sea: shore.sea,
          ships: this.shipLamps,
          fov: s.fov,
          mPerM: 1476.625 * (s.massSolar || 1),
          nit: this.luxUnit * preExposure(this.ev(s)),
          haze: shore.haze,
          eye: eye.map((x) => -x),
        },
        this.shoreLightRenderer.ready
          ? {
              gathered: this.prof.pass("shore lights gathered").timestampWrites,
              over: this.prof.pass("shore lights").timestampWrites,
            }
          : {},
      );
    }
    // Physical lamps after both temporal histories: no history can carry a glow through a moving hull.
    if (s && t === this.live && this.trafficLamps.length) {
      this.trafficLampRenderer ??= new TrafficLightRenderer(this.device);
      this.trafficLampRenderer.encode(
        enc,
        t.taau?.on ? t.taau.out : t.hdr,
        t.sceneDepth,
        this.trafficLamps.map((l) => {
          const eye = s.ship && this.shipPose ? shipToCamera(this.shipPose, s.shipLookYaw, s.shipLookPitch).t : [0, 0, 0];
          return { ...l, at: l.at.map((x, i) => x + eye[i]!) };
        }),
        s.fov,
        1476.625 * (s.massSolar || 1),
        preExposure(this.ev(s)) / 2 ** this.ev(s),
        this.prof.pass("traffic lamps").timestampWrites,
        [t.width, t.height],
      );
    }
    // (PLAN-PHARES-AAA PH3) the lighthouses' lamps: points of the sky's photometry — their illuminance at the eye [lux] in the scene's
    // units, the point gain of the stars and planets (sky-photometry.ts pointGain), spread over the halo the pass draws —, so the
    // exposure shows them at night and loses them by day, as it does Venus; after the temporal histories (a flash leaves no trail)
    if (s && t === this.live && this.lighthouseLamps.length && this.luxUnit > 0) {
      this.lighthouseLampRenderer ??= new TrafficLightRenderer(this.device, "lighthouse lamps");
      const target = t.taau?.on ? t.taau.out : t.hdr;
      const tan = Math.tan((s.fov * Math.PI) / 360);
      const omega = ((2 * tan) / target.height) ** 2;
      const gain = pointGain() * this.luxUnit;
      const eye = s.ship && this.shipPose ? shipToCamera(this.shipPose, s.shipLookYaw, s.shipLookPitch).t : [0, 0, 0];
      const lamps: TrafficLamp[] = [];
      for (const l of this.lighthouseLamps) {
        if (!(l.lux > 0)) continue;
        const at = l.at.map((x, i) => x + eye[i]!);
        const z = Math.max(at[2]!, 0.01);
        // (the halo's radius [px] as traffic-lights.wgsl draws it — a 0.6 m lens —, its integral 0.2507 R² pixels)
        const R = Math.min(Math.max(((LIGHTHOUSE_LENS_M * 0.35) / z / tan) * target.height * 0.5, 2), 8) * 2.5;
        const peak = (gain * l.lux) / (0.2507 * R * R * omega);
        lamps.push({ at, colour: l.rgb.map((c) => c * peak), size: LIGHTHOUSE_LENS_M, margin: l.margin });
      }
      this.lighthouseLampRenderer.encode(
        enc,
        target,
        t.sceneDepth,
        lamps,
        s.fov,
        1476.625 * (s.massSolar || 1),
        preExposure(this.ev(s)),
        this.prof.pass("lighthouse lamps").timestampWrites,
        [t.width, t.height],
      );
    }
    // (Sam, 19 Dec 2026) the lamps on the sea: each one's glitter path [cd/m²] in the scene's units (as the beams', no point gain),
    // after the temporal histories (its flashes leave no trail)
    const G = this.lighthouseGlints;
    if (s && t === this.live && G && this.lighthouseGlintsOn && this.luxUnit > 0) {
      this.lighthouseGlintRenderer ??= new LighthouseGlintRenderer(this.device);
      const target = t.taau?.on ? t.taau.out : t.hdr;
      const eye = s.ship && this.shipPose ? shipToCamera(this.shipPose, s.shipLookYaw, s.shipLookPitch).t : [0, 0, 0];
      this.lighthouseGlintRenderer.encode(
        enc,
        target,
        t.sceneDepth,
        G.glints,
        G.sea,
        s.fov,
        1476.625 * (s.massSolar || 1),
        this.luxUnit * preExposure(this.ev(s)),
        this.lighthouseHaze,
        eye.map((x) => -x),
        this.prof.pass("lighthouse glints").timestampWrites,
        [t.width, t.height],
      );
    }
    // (PLAN-PHARES-AAA PH5) the beams in the air: their scattered light [cd/m²] in the scene's units (luxUnit a nit's — the scene's
    // radiance per cd/m² —, without the points' gain: a beam is no point), the pre-exposure's, after the temporal histories
    if (s && t === this.live && this.lighthouseBeams.length && this.luxUnit > 0) {
      this.lighthouseBeamRenderer ??= new LighthouseBeamRenderer(this.device);
      const target = t.taau?.on ? t.taau.out : t.hdr;
      const eye = s.ship && this.shipPose ? shipToCamera(this.shipPose, s.shipLookYaw, s.shipLookPitch).t : [0, 0, 0];
      this.lighthouseBeamRenderer.encode(
        enc,
        target,
        t.sceneDepth,
        this.lighthouseBeams,
        s.fov,
        1476.625 * (s.massSolar || 1),
        this.luxUnit * preExposure(this.ev(s)),
        this.lighthouseHaze,
        eye.map((x) => -x),
        this.prof.pass("lighthouse beams").timestampWrites,
        [t.width, t.height],
      );
    }
    if (s && this.dofOn(s, t)) {
      const dof = t.dof!;
      // (the largest circle: the aperture × 3 % of the image's height)
      this.device.queue.writeBuffer(dof.buf, 0, new Float32Array([s.dofFocus, s.dofAperture * 0.03 * t.height, 32, 0]));
      this.device.queue.writeBuffer(dof.buf, 16, new Uint32Array([t.width, t.height, 0, 0]));
      // (the Endurance's box and depth: nearer than the traced scene where it covers it)
      const er = s.endurance ? this.endurance.rect : [0, 0, 0, 0];
      this.device.queue.writeBuffer(dof.buf, 32, new Float32Array(er));
      const et = this.endurance.depthTexture();
      if (dof.endTex !== et) {
        dof.endTex = et;
        dof.bind = this.device.createBindGroup({
          layout: this.postDof.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: t.hdr.createView() },
            { binding: 1, resource: this.clampSampler },
            { binding: 2, resource: dof.tex.createView() },
            { binding: 11, resource: { buffer: t.moments } },
            { binding: 17, resource: { buffer: dof.buf } },
            { binding: 20, resource: et.createView() },
          ],
        });
      }
      const pass = enc.beginComputePass(this.prof.pass("depth of field"));
      pass.setPipeline(this.postDof);
      pass.setBindGroup(0, dof.bind);
      pass.dispatchWorkgroups(Math.ceil(t.width / 16), Math.ceil(t.height / 16));
      pass.end();
    }
    // the lens flare's meter: where the light that burns out is (a level ≤ 128 px wide)
    if (s && s.lensFlare > 0 && t.flare.bind) {
      const level = Math.min(t.bloomLevels - 1, Math.max(1, Math.ceil(Math.log2(t.width / 128))));
      this.device.queue.writeBuffer(t.flare.u, 0, new Float32Array([2 ** this.ev(s) / preExposure(this.ev(s)), level, 0, 0]));
      const pass = enc.beginComputePass(this.prof.pass("lens flare meter"));
      pass.setPipeline(this.postFlare);
      pass.setBindGroup(0, t.flare.bind);
      pass.dispatchWorkgroups(1);
      pass.end();
    }
    // the light meter, on the live view (the scene: the Ranger is composited at display)
    // (read every METER_EVERY frames — the exposure eases towards its reading each frame meanwhile —, at once while it is to
    // be found afresh or a spot is metered: a pass over the whole image for a value that moves slowly, ~0.8 ms on an M1 —
    // TERRE-UNREAL U6)
    const meterDue = !this.autoEVSet || this.meterCut || !!this.meterSpot || this.meterTick + 1 >= METER_EVERY;
    // (C4: not stage 0's own image — its exposure the scene's)
    const meterOn = s?.autoExposure && t === this.live && !this.meterPending && !this.stage0Covers;
    if (meterOn) this.meterTick = meterDue ? 0 : this.meterTick + 1;
    if (meterOn && meterDue) {
      this.device.queue.writeBuffer(this.histBuf, 0, new Uint32Array(128));
      const sp = this.meterSpot;
      // (another target, the spot taken or let go: its exposure found at once — not eased from the last one's,
      // seconds of a burnt or a black frame)
      const key = sp ? (sp.key ?? "spot") : "";
      if (key !== this.spotKey) {
        this.spotKey = key;
        this.autoEVSet = false;
      }
      this.meterSpotUsed = !!sp;
      this.device.queue.writeBuffer(this.spotBuf, 0, new Float32Array(sp ? [sp.x, sp.y, sp.r, 1] : [0, 0, 0, 0]));
      const pass = enc.beginComputePass(this.prof.pass("light meter"));
      pass.setPipeline(this.meterPipeline);
      pass.setBindGroup(
        0,
        this.device.createBindGroup({
          layout: this.meterPipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: t.hdr.createView({ baseMipLevel: 0, mipLevelCount: 1 }) },
            { binding: 11, resource: { buffer: t.moments } },
            { binding: 20, resource: { buffer: this.histBuf } },
            { binding: 22, resource: { buffer: this.spotBuf } },
          ],
        }),
      );
      pass.dispatchWorkgroups(8, 8);
      pass.end();
      enc.copyBufferToBuffer(this.histBuf, 0, this.histStage, 0, 512);
      this.meterPending = true;
      this.meterPre = preExposure(this.ev(s));
      this.meterSkyUsed = this.meterSky;
      this.meterSkyPhysicalUsed = this.meterSkyPhysical;
      this.meterEVUsed = this.autoEVDrawn;
      this.device.queue.onSubmittedWorkDone().then(() =>
        this.histStage
          .mapAsync(GPUMapMode.READ)
          .then(() => {
            const h = new Uint32Array(this.histStage.getMappedRange().slice(0));
            this.histStage.unmap();
            this.meterPending = false;
            this.readMeter(h);
          })
          .catch(() => (this.meterPending = false)),
      );
    }
    if (s && stage0Out) this.drawStage0Over(enc, t, s, stage0Out);
    // (PLAN-SCANNER-AAA SC1: the scanner last, over everything the scene drew — stage 0's lines included)
    if (s) this.drawScan(enc, t, s);
  }

  /** the cockpit's dashboard (main.ts, from the flight's figures): the local up and the motion on the
   *  ship's axes, the speed [km/s], the height [km], the clock [s] */
  cockpitDash: { up: Vec3; fwd: Vec3; speed: number; alt: number; time: number } | null = null;
  /** the cockpit's controls' poses (cockpit/controls.ts poseData), set each frame the cabin is seen */
  cockpitControls: Float32Array<ArrayBuffer> | null = null;
  /** the Ranger's landing gear: out (0…1), each leg's oleo compression [m] (set each frame by main.ts) */
  shipGear: { ext: number; comp: number[] } | null = null;
  /** the flown F-35's moving parts (src/f35/pose.ts) */
  jetPose: import("./f35/model").F35Pose | null = null;
  /** parts of it held where a test or a capture wants them (scripts/f35-shots.ts: __bh.renderer.jetForce) */
  jetForce: Partial<import("./f35/model").F35Pose> = {};
  /** the flown A320's moving parts: its rig's properties and spins (src/a320/pose.ts), and properties held where a
   *  test or a capture wants them (FlightGear's paths: __bh.renderer.a320Force) */
  a320Pose: { props: import("./a320/rig").Props; spins: import("./a320/rig").Props } | null = null;
  /** the flown Shuttle's (src/shuttle/pose.ts), and properties a test or a capture holds */
  shuttlePose: import("./shuttle/pose").ShuttlePose | null = null;
  /** the flown helicopter's moving parts (src/heli/pose.ts) */
  heliPose: import("./heli/pose").HeliPose | null = null;
  /** its cockpit's properties (src/heli/deck.ts), while it is seen from inside; its displays (src/heli/du) */
  heliDeck: import("./a320/rig").Props | null = null;
  heliDu: import("./heli/du").HeliDu | import("./heli/du/ec130").HeliDu130 | null = null;
  shuttleForce: import("./a320/rig").Props = {};
  /** its flight deck's properties (src/shuttle/deck.ts), while it is seen from inside */
  shuttleDeck: import("./a320/rig").Props | null = null;
  /** its displays (src/shuttle/du), for the captures and the tests */
  shuttleDu: import("./shuttle/du").ShuttleDu | null = null;
  /** (N21) its television (src/shuttle/cctv.ts): what its cameras have before them, its monitors' knobs, their cells in the atlas [0…1] —
   *  set each frame its aft station is manned; null: neither monitor drawn */
  shuttleTv: { scene: CctvScene; knobs: [CctvKnobs, CctvKnobs]; cells: [readonly number[], readonly number[]]; at: Vec3 } | null = null;
  cctv: CctvView | null = null;
  /** The monitors' pictures, after the craft's drawing (its poses, its light, its shadow map): while one is in the view. */
  private encodeCctv(enc: GPUCommandEncoder) {
    const T = this.shuttleTv;
    const V = T && this.ship.tvView();
    if (!T || !V) return;
    // (the monitors' middle in the view, its half-size past the edge)
    const q = T.at.map((x, k) => x - V.eye[k]!);
    const c = V.R.map((r) => r[0] * q[0]! + r[1] * q[1]! + r[2] * q[2]!);
    if (c[2]! < 0.05 || Math.abs(c[0]!) > c[2]! * V.tan[0] + 0.2 || Math.abs(c[1]!) > c[2]! * V.tan[1] + 0.25) return;
    this.cctv ??= new CctvView(this.device);
    const px = (r: readonly number[]) => r.map((x) => Math.round(x * V.atlas.width));
    this.cctv.encode(enc, {
      ...{ scene: T.scene, knobs: T.knobs, cells: [px(T.cells[0]), px(T.cells[1])] },
      ...{ R: V.R, eye: V.eye, atlas: V.atlas, mips: V.mips },
      now: this.frameMs() / 1000,
      drawers: [this.ship, this.station],
    });
  }
  /** the A320's ground vehicles (src/a320/services.ts — main.ts each frame): their meshes, places in its frame [m] and
   *  turns about its up axis [rad] — drawn with it while it is flown */
  a320Ground: import("./a320/services").GroundVehicle[] | null = null;
  /** what hangs under the flown helicopter, what it left (src/heli/hung.ts — craft-feed.ts each frame) */
  heliHung: (import("./heli/hung").Hung | import("./shuttle/shown").CraftPart)[] | null = null;
  a320Force: import("./a320/rig").Props = {};
  /** its displays (src/a320/du — main.ts: captures and tests read their canvases) */
  a320Du: import("./a320/du").DuSet | null = null;
  /** its flight deck's (src/a320/deck.ts — set each frame from inside by main.ts) */
  a320Deck: import("./a320/rig").Props | null = null;
  /** its windshield from inside (src/a320/glass.ts — main.ts): the rain on it, the wipers, the frost */
  a320Glass: import("./ship").ShipView["a320Glass"] = null;
  /** the cockpit's displays' mean colours (cockpit/lights.ts displayColours): the screens' light in the cabin */
  cockpitGlow: Float32Array | null = null;
  /** the F-35's panoramic display's look (set each frame its cockpit is seen — src/f35/pcd.ts look) */
  pcdLook: import("./ship").PcdLook | null = null;

  /** Craft of the fleet in view with none flown (the camera near them): their pass, their light probe. */
  craftsShown = false;

  /**
   * The craft not flown (fleet.ts), where they are seen from the camera's eye: within 60 km, on our side;
   * in the shadow map those within 150 m of the flown one (docked, alongside). Their transforms: the craft's
   * axes on the camera's (rows: the camera's axes on the craft's), the origin [m].
   */
  earthLandAt(q: Vec3): boolean | null {
    const cover = this.earthScenery.contact?.cover(q) ?? 0;
    if (cover) return cover !== 80;
    const h = this.earthMaps.heights;
    if (!h) return null;
    const normal = geodeticNormal(WGS84_A, WGS84_F, q);
    return mapHeightSampler(h.map, h.W, h.H)(normal) > 0;
  }

  /**
   * On foot: the light the astronaut stands in, read back from the probe — the key light's and the sky's
   * (irradiance luminances, in the tracer's units, on a surface facing up), the Sun's height (cosine) and how
   * deep a shadow falls there (the key's share of the light: ~1 on an airless world, less under a sky). Null
   * off foot, or with no fresh probe.
   */
  async characterLight(): Promise<{ key: number; sky: number; cosine: number; shadowDepth: number } | null> {
    const f = this.character?.frame(),
      L = this.characterSun;
    if (!f || !L || !this.characterRenderer.stats().probe) return null;
    const stage = this.device.createBuffer({ size: 256, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(this.ship.shBuf, 0, stage, 0, 256);
    this.device.queue.submit([enc.finish()]);
    await stage.mapAsync(GPUMapMode.READ);
    const sh = new Float32Array(stage.getMappedRange().slice(0));
    stage.unmap();
    stage.destroy();
    // (the body's up in the probe's axes; Ramamoorthi & Hanrahan's irradiance there, as character.wgsl)
    const ax = this.shipProbeAxes,
      n = f.axes[1];
    const d = [0, 1, 2].map((k) => n[0] * ax[0][k]! + n[1] * ax[1][k]! + n[2] * ax[2][k]!);
    const [x, y, z] = d as [number, number, number];
    const basis = [
      0.282095,
      0.488603 * y,
      0.488603 * z,
      0.488603 * x,
      1.092548 * x * y,
      1.092548 * y * z,
      0.315392 * (3 * z * z - 1),
      1.092548 * x * z,
      0.546274 * (x * x - y * y),
    ];
    const A = [Math.PI, 2.094395, 2.094395, 2.094395, 0.785398, 0.785398, 0.785398, 0.785398, 0.785398];
    const lum = (o: number) => 0.2126 * sh[o]! + 0.7152 * sh[o + 1]! + 0.0722 * sh[o + 2]!;
    const sky = Math.max(
      0,
      basis.reduce((e, b, k) => e + A[k]! * b * lum(k * 4), 0),
    );
    const key = sh[47]! > 0.5 ? Math.max(0, lum(44)) : 0;
    const cosine = Math.max(0, dot3(L, n) / Math.hypot(...L));
    const total = key * cosine + sky;
    return { key, sky, cosine, shadowDepth: total > 0 ? (key * cosine) / total : 0 };
  }

  /**
   * The camera on the Earth's near patch, for the living ground round it (what grows is placed round the camera,
   * whoever walks — or none: a free camera, a tripod, a photo, the cockpit of a landed ship): its eye [m,
   * body-fixed], the body's up there, the body's axes in the camera's (those the tracer draws the ground on), the
   * walker's own height query. Null: the camera is not by the Earth.
   */
  private grassView(s: Settings): GrassView | null {
    const near = this.lastNear,
      cam = this.lastCam;
    const nearId = near ? this.lastBodies[near.index]?.id : undefined;
    if (!near || !cam || (nearId !== "earth" && nearId !== "edmunds")) return null;
    const A = near.axes;
    const toCamera = (v: Vec3): Vec3 => {
      const r = [0, 1, 2].map((i) => v[0] * A[0][i]! + v[1] * A[1][i]! + v[2] * A[2][i]!) as Vec3;
      return [dot3(r, cam.right), dot3(r, cam.up), dot3(r, cam.fwd)];
    };
    if (nearId === "edmunds") {
      const mR = near.radius * 1476.625 * s.massSolar;
      const q = bodyEye(near).map((x) => x * mR) as Vec3;
      const ql = Math.hypot(...q) || 1;
      const up: Vec3 = [q[0] / ql, q[1] / ql, q[2] / ql];
      return {
        q,
        up,
        toCamera,
        raw: (p) => {
          const pl = Math.hypot(p[0], p[1], p[2]) || 1;
          return pl - mR - edmundsSample([p[0] / pl, p[1] / pl, p[2] / pl], mR, 0.25).h;
        },
        vegetation: (p) => edmundsVegetationAt(p, mR),
      };
    }
    const q = bodyEye(near).map((x) => x * near.radius * M_METRES) as Vec3;
    // (the ellipsoid's normal: the walker's own up, controller/character.ts)
    const a = WGS84_A,
      b = a * (1 - WGS84_F);
    const n: Vec3 = [q[0] / (a * a), q[1] / (a * a), q[2] / (b * b)];
    const nl = Math.hypot(...n) || 1;
    return {
      q,
      up: [n[0] / nl, n[1] / nl, n[2] / nl],
      toCamera,
      raw: (p) => heightOverGround("earth", p.map((v) => v / M_METRES) as Vec3),
    };
  }

  /** the others on foot (docs/PLAN-RESEAU.md R5 — ui/netsession.ts): in the home frame; brought here onto the
   *  camera's axes for the character's renderer (and their name tags) */
  netWalkers: NetWalkerHome[] = [];
  /** their places from the camera this frame [m, its axes] (their name tags') */
  netWalkersCam: { slot: number; at: Vec3; dist: number }[] = [];

  /** The others on foot from the camera (as the fleet's others are: our side of the throat). */
  private netWalkersOnCamera(s: Settings): CharacterRenderer["remoteWalkers"] {
    const cam = this.lastCam;
    this.netWalkersCam = [];
    if (!this.netWalkers.length || !cam || s.system !== "gargantua" || !s.wormhole || cam.region !== "throat" || cam.ell >= 0) return [];
    const w = mouth(s).w;
    const Xc = homeOf(w, cam.ell, cam.n);
    const mR = 1476.625 * (s.massSolar || 1);
    const toCam = (v: Vec3): Vec3 => {
      const r = homeToRep(w, cam.ell, cam.n, v);
      return [dot3(r, cam.right), dot3(r, cam.up), dot3(r, cam.fwd)];
    };
    const unitV = (v: Vec3): Vec3 => {
      const l = Math.hypot(...v) || 1;
      return [v[0] / l, v[1] / l, v[2] / l];
    };
    const out: CharacterRenderer["remoteWalkers"] = [];
    for (const o of this.netWalkers) {
      const origin = toCam([o.X[0] - Xc[0], o.X[1] - Xc[1], o.X[2] - Xc[2]]).map((c) => c * mR) as Vec3;
      const dist = Math.hypot(...origin);
      if (dist > 3000) continue;
      const axes = o.axes.map((a) => unitV(toCam(a))) as [Vec3, Vec3, Vec3];
      out.push({ key: o.slot, origin, axes, speed: o.speed, airborne: o.airborne });
      this.netWalkersCam.push({
        slot: o.slot,
        at: [origin[0] + axes[1][0] * 2, origin[1] + axes[1][1] * 2, origin[2] + axes[1][2] * 2],
        dist,
      });
    }
    return out;
  }

  private encodeCharacter(enc: GPUCommandEncoder, target: Target, s: Settings, motionNow: (() => GPUTexture) | null) {
    const c = this.character,
      frame = c?.frame() ?? null;
    this.characterRenderer.remoteWalkers = this.netWalkersOnCamera(s);
    // (the astronaut where he walks; the living ground round the camera on the Earth, with him or without)
    // (VIPER B5: and the low cover round a camera low over it)
    this.characterRenderer.coverEnabled = s.earthLowCover;
    const view = s.earthGrass !== "off" || s.earthLowCover ? this.grassView(s) : null;
    const cam = this.lastCam;
    if ((!frame && !view) || !cam) {
      if (this.characterRenderer.drawing) this.characterRenderer.reset();
      return;
    }
    const nearId = this.lastNear ? this.lastBodies[this.lastNear.index]?.id : undefined;
    const body = frame ? frame.body : nearId === "edmunds" ? "edmunds" : "earth";
    const ours = frame ? frame.ours : body === "earth";
    const sp = c && frame ? c.metres() : body === "edmunds" ? 1476.625 * s.massSolar : M_METRES;
    const planet = this.lastBodies.find((b) => b.id === body);
    const sunBody = ours
      ? this.lastBodies.find((b) => b.id === "sun")
      : planet && planet.light >= 0
        ? this.lastBodies[planet.light]
        : this.lastBodies.find((b) => b.id === "star");
    // (where the light is taken: the astronaut's place, else the camera's)
    const sunOrigin = frame
      ? frame.sunOrigin
      : body === "edmunds" && planet
        ? planet.pos
        : (homePosition(s) ?? solarState("earth", this.lastTime).pos);
    const sunWorld = ours ? solarState("sun", this.lastTime).pos : ((sunBody?.pos ?? [0, 0, 0]) as Vec3);
    const d = !ours && planet?.lightDir ? planet.lightDir : (sunWorld.map((v, i) => v - sunOrigin[i]!) as Vec3);
    const dist = Math.hypot(...d) || 1;
    // The camera-frame Sun agrees with the traced scene and the same radiance normalization.
    let L: Vec3;
    if (!ours && body === "edmunds" && this.lastNear) {
      const nl = this.lastNear.light;
      L = [dot3(nl, cam.right), dot3(nl, cam.up), dot3(nl, cam.fwd)];
    } else if (ours) {
      const home = homeToRep(mouth(s).w, cam.ell, cam.n, d.map((v) => v / dist) as Vec3);
      L = [dot3(home, cam.right), dot3(home, cam.up), dot3(home, cam.fwd)];
    } else {
      const sf = sphericalFrame(sunOrigin);
      const d0 = d.map((v) => v / dist) as Vec3;
      const rep: Vec3 = [dot3(d0, sf.er), dot3(d0, sf.et), dot3(d0, sf.ep)];
      L = [dot3(rep, cam.right), dot3(rep, cam.up), dot3(rep, cam.fwd)];
    }
    const elevation = dot3(L, frame ? frame.axes[1] : view!.toCamera(view!.up));
    this.characterSun = L;
    const temp = (!ours ? planet?.lightT : undefined) ?? sunBody?.temperature ?? 5772;
    const E =
      Math.PI *
      10 ** (this.logYOf(Math.round(temp / 50) * 50) - this.lastLogY) *
      (sunBody?.brightness ?? 1) *
      (!ours && planet ? planet.illum : ((sunBody?.radius ?? 0) / dist) ** 2);
    const share = ours ? sunShare(sunOrigin, this.lastTime) : Math.max(0, Math.min(1, (elevation + 0.005) / 0.01));
    const transmission = body === "earth" || body === "edmunds" ? Math.exp(-0.15 / Math.max(0.08, elevation)) : 0.98;
    const daylight = Math.max(0, Math.min(1, (elevation + 0.08) / 0.2));
    const e = E * share * transmission;
    this.characterRenderer.encode(
      enc,
      target.hdr,
      target.sceneDepth,
      c && frame ? { c, frame } : null,
      view,
      {
        sun: L,
        irradiance: [e, e * (0.7 + 0.3 * daylight), e * (0.45 + 0.55 * daylight)],
        sky:
          body === "earth"
            ? [E * 0.045 * daylight, E * 0.07 * daylight, E * 0.11 * daylight]
            : body === "edmunds"
              ? [E * 0.055 * daylight, E * 0.068 * daylight, E * 0.088 * daylight]
              : [E * 0.007, E * 0.007, E * 0.007],
        pre: preExposure(this.ev(s)),
        metres: sp,
        fov: s.fov,
      },
      s.earthTerrain ? this.earthScenery.contact : null,
      // (the ground's data: the scenery and the terrain tiles — the grass's grid made again when they change)
      this.earthScenery.stamp * 100000 + this.earthTiles.stamp,
      s.earthGrass !== "off" ? { density: s.earthGrassDensity, reach: s.earthGrassReach, wind: s.earthGrassWind } : null,
      this.prof,
      this.earthScenery.buffer,
      {
        sh: this.ship.shBuf,
        env: (this.characterViews ??= { env: this.ship.envSpecView, shadow: this.ship.shadowView }).env,
        mips: this.ship.specMips,
        shipShadow: this.characterViews.shadow,
        // (fresh: run within the last half second — the probe refreshes every frame or every fourth)
        axes: this.ship.ready && this.frameMs() - this.envAt < 500 ? this.shipProbeAxes : null,
        shipBound: (s.ship || this.shipInView) && this.ship.ready ? this.ship.shadowBound : null,
      },
      {
        wind: c?.wind() ?? null,
        paved: runwayPaved,
        // (the landed vessel's box: the walker's, else asked of the walk's own conversion — no walker out)
        hull: frame ? c!.hullNow() : view && c?.body === "earth" && c.ours ? c.vesselHull() : null,
      },
      motionNow,
    );
    // (its pixels' motion written: the temporal passes read it, its frame kept for the next one's disocclusions)
    if (motionNow && this.characterRenderer.drawing) this.craftMotionOn = true;
  }

  /** the Kp the auroras are drawn with, and where it came from (system/space-weather.ts kpFor — AM1) */
  auroraKp: { kp: number; source: "live" | "setting"; ageMin?: number } = { kp: 0, source: "setting" };
  /** the oceans' mask asked for the sea's own life (game/seasim.ts loadSeaMask) */
  private seaMaskAsked = false;
  /** its state: "" asked, "ok" in, else why not */
  seaMask = "";
  /** a fight's aircraft (controller/combat.ts — sim.ts): each from the flown craft's origin on the camera's axes
   *  [m], its axes on them, its pose */
  combatOthers: {
    id: ShipMeshId;
    rel: Vec3;
    axes: [Vec3, Vec3, Vec3];
    jet?: F35Pose;
    hidden?: boolean;
    far?: boolean;
    big?: boolean;
    /** a launch pad's part (ship.ts ShipInstance.pad): the pad's number, its towers' sphere — `rel` as the part's */
    pad?: { id: number; rel: Vec3; r: number };
    mirror?: boolean;
    /** a missile's fins' deflections [rad] and its motor (src/game/missile-models.ts) */
    fins?: number[];
    motor?: { level: number; air: number };
    /** a ground unit's pose (src/game/ground-units.ts) */
    ground?: { yaw: number; pitch: number; left: number; burnt: number };
    /** an A320's rig (a traffic airliner near the view: controller/traffic.ts trafficRig — its gear, flaps, reversers) */
    a320?: { props: import("./a320/rig").Props; spins: import("./a320/rig").Props };
    /** drawn instead while its own mesh comes in (the traffic's rigged A320: the plain airliner it stands in for) — and while it is
     *  small on the image (trafficRigShare) */
    alt?: { id: ShipMeshId; rel: Vec3; axes: [Vec3, Vec3, Vec3] };
    /** the traffic aircraft's own id (its feed's): its mesh's choice held from frame to frame */
    uid?: string;
    /** a caster on or near the ground (a traffic airliner low, a ship — ship-casters.ts: the shadow map's second half) */
    cast?: boolean;
    /** a traffic airliner's gear 0…1 and livery (ship.ts ShipInstance.traffic) */
    traffic?: import("./ship").ShipInstance["traffic"];
    /** a GIS object's moving parts' maps now (ship.ts ShipInstance.nodes — gis/models3d.ts) */
    nodes?: Float32Array;
  }[] = [];
  /** The traffic's A320s drawn rigged — the game's A320, its gear, flaps, spoilers and reversers moving, 106 000 triangles — while their
   *  half-length covers at least this share of the image's half-height (0.06: some 60 px long on a 1 000 px image; drawn plain under
   *  four fifths of it, once rigged); the plain airliner — its gear baked, its livery, 11 700 triangles — smaller. Perf lot of 25 Nov
   *  2026 (tests/e2e/traffic-cost): three rigged A320s 3.6 km off the short final, 12 px long, drew 320 000 triangles. 0: always
   *  rigged within the controller's reach (a measuring lever — as before). */
  trafficRigShare = 0.06;
  /** the traffic aircraft drawn rigged last frame (by their feed's id): the band's side */
  private rigShown = new Set<string>();
  /** combatOthers placed from the drawn view's own camera (sim.ts: no craft flown — the free camera, a tour —, or a
   *  spectator's view: the Earth's traffic, the sea's ships, the carriers): drawn from its place when the view has no
   *  craft's eye; false — a craft's view, a replay's — they need one */
  othersFromView = false;
  /** (PLAN-GIS-VIEWER-AAA G4-3D, 7th lot) the Earth's axes on the view's camera frame (each axis's coordinates there — sim.ts, from
   *  controller/netcraft.ts earthView): the map from the Sun read on the GIS objects in the craft's pass (ship.ts setSceneSun) */
  earthAxesCam: number[][] | null = null;
  /** the frame (frameStamp) the map from the Sun and its table were last drawn and written in */
  private sunFrame = -1;
  /** the scenery's exclusions: the sites' runways, the landscapes' viewpoints, the world's runways near (RD13) */
  private sceneryExclusions: SceneryExclusion[] = SCENERY_EXCLUSIONS;
  private trafficRunwayFrames = new Set(EARTH_RUNWAYS);
  /** a fight's flares burning (controller/combat.ts combatGlares — PLAN-RADAR-AAA RD8a): each from the flown craft's
   *  origin on the camera's axes [m], its size [m], its colour (display-referred) */
  combatGlares: { rel: Vec3; r: number; rgb: Vec3; small?: boolean }[] = [];
  /** a launch pad's floodlights about the view (controller/launchpad.ts padFlood): how lit, their clusters placed as the glares */
  padFlood: {
    level: number;
    lux?: number;
    rel: Vec3[];
    /** the pad's middle as `rel`, its axes on the camera's, the land about it over that middle [m] (launch/flood-renderer.ts) */
    about: { at: Vec3; east: Vec3; north: Vec3; up: Vec3; land: number };
  } | null = null;
  private visitGroundSeen: ReturnType<typeof visitGroundNow> = null;
  /** The scenery kept off the runways about the eye, and off a visit's own ground. */
  private keepSceneryOff() {
    const g = this.visitGroundSeen;
    this.sceneryExclusions = [
      ...SCENERY_EXCLUSIONS,
      ...worldRunwaysNow().map((r) => ({
        lat: r.site.lat,
        lon: r.site.lon,
        heading: r.site.rwy ?? 0,
        length: r.len,
        halfWidth: r.halfWidth + 40,
      })),
      ...(g ? [{ lat: g.site.lat, lon: g.site.lon, heading: g.site.rwy ?? 0, length: g.len, halfWidth: g.halfWidth + 90 }] : []),
    ];
  }
  /** the xenon lights behind the landing Shuttle, by night (controller/shuttlerunway.ts) */
  runwayFlood: RunwayFlood | null = null;
  xenonRenderer: XenonRenderer | null = null;
  /** (a measure's lever) not drawn */
  xenonOff = false;

  /** the view from under Miller's giant wave (sea/under-wave.ts); null: no wave has come near the camera */
  underWave: UnderWave | null = null;
  /** (a measure's lever) not drawn */
  underWaveOff = false;
  private encodeUnderWave(enc: GPUCommandEncoder, t: Target, s: Settings) {
    const near = this.lastNear,
      cam = this.lastCam;
    // (the free camera's alone: a craft's view and a walker's stay as they were — the one behind a walker goes under the wave's slope)
    if (!near || !cam || s.ship || this.character?.active || this.lastBodies[near.index]?.id !== "miller") return;
    const probe = this.planetProbes.get("miller");
    const tSec = this.lastTime * 4.925490947e-6 * s.massSolar;
    const mR = near.radius * 1476.625 * s.massSolar;
    if (!this.underWave && waveComing(near, mR, tSec)) {
      this.underWave = new UnderWave(this.device);
      this.underWave.prepare();
    }
    const w = this.underWave && probe && underWaveAt(near, mR, tSec);
    if (!w || !this.underWave || this.underWaveOff) return;
    this.underWave.encode(
      enc,
      t.taau?.on ? [t.hdr, t.taau.out] : [t.hdr],
      (into) =>
        underWaveUniform(
          w,
          {
            near,
            camera: cam,
            fovDegrees: s.fov,
            width: t.width,
            height: t.height,
            time: tSec,
            probe,
            exposure: preExposure(this.ev(s)),
            shown: 2 ** this.ev(s) / preExposure(this.ev(s)),
          },
          into,
        ),
      (name) => this.prof.pass(name).timestampWrites,
    );
  }
  private encodeXenon(enc: GPUCommandEncoder, t: Target, s: Settings) {
    const F = this.runwayFlood;
    const eye = F && F.level > 0 && !this.xenonOff ? this.othersEye(s) : null;
    if (!F || !eye) return;
    const on = (p: readonly number[]) => [p[0]! + eye[0], p[1]! + eye[1], p[2]! + eye[2]] as Vec3;
    const ev = this.ev(s);
    // (the craft that stands in their light: its place and axes in the camera's)
    const C = s.ship && this.shipPose ? shipToCamera(this.shipPose, s.shipLookYaw, s.shipLookPitch) : null;
    const axis = (k: number) => [C!.S[0][k]!, C!.S[1][k]!, C!.S[2][k]!] as Vec3;
    this.xenonRenderer ??= new XenonRenderer(this.device);
    this.xenonRenderer.encode(
      enc,
      {
        ...F,
        at: on(F.at),
        lamps: [on(F.lamps[0]), on(F.lamps[1])],
        fov: s.fov,
        light: (F.level * preExposure(ev)) / 2 ** ev,
        mPerM: 1476.625 * (s.massSolar || 1),

        hull: C ? { at: C.t, axes: [axis(0), axis(1), axis(2)] } : null,
        depth: t.sceneDepth,
        depthSize: [t.width, t.height],
      },
      t.hdr,
      (name) => this.prof.pass(name).timestampWrites,
    );
  }
  /** how dark it is about the flown craft, its lights on (0: by day, or none lit — game/craft-feed.ts); a helicopter's searchlight on: towards
   *  `at` (craft axes), else where the pilot looks, else ahead and down */
  craftNight = 0;
  heliSearch: { at: Vec3 | null } | null = null;
  /** (A5) another player followed: his craft's lights, not our switches' (game/craft-feed.ts) */
  followLamps: { navLights: boolean; strobeLights: boolean; landingLights: boolean } | null = null;
  /** (the way it looks now, on the craft's axes: told to the room) */
  searchWay: Vec3 = [0, -0.35, 0.94];
  craftBeams: CraftBeams | null = null;
  /** (a measure's lever) not drawn */
  beamsOff = false;
  private encodeCraftBeams(enc: GPUCommandEncoder, t: Target, s: Settings) {
    if (!s.ship || !this.shipPose || this.craftNight <= 0 || this.beamsOff) return;
    // (the others' after ours, the nearest first: craft-beams.ts takes four)
    const theirs = this.netLit.beams
      .filter((b) => Math.hypot(...b.p) < NET_BEAMS_M)
      .sort((a, b) => Math.hypot(...a.p) - Math.hypot(...b.p));
    if (!this.ship.beams.length && !theirs.length) return;
    const C = shipToCamera(this.shipPose, s.shipLookYaw, s.shipLookPitch);
    const on = (v: readonly number[]) => [0, 1, 2].map((r) => C.S[r]![0]! * v[0]! + C.S[r]![1]! * v[1]! + C.S[r]![2]! * v[2]!) as Vec3;
    const ev = this.ev(s);
    this.craftBeams ??= new CraftBeams(this.device);
    this.craftBeams.encode(
      enc,
      {
        beams: [...this.ship.beams.map((b) => ({ ...b, p: on(b.p).map((x, k) => x + C.t[k]!) as Vec3, d: on(b.d) })), ...theirs],
        up: on([0, 1, 0]),
        runway: this.beamRunway(),
        fov: s.fov,
        light: (this.craftNight * preExposure(ev)) / 2 ** ev,
        haze: BEAM_HAZE,
        own: this.ship.ownMaskOf(t.hdr) ?? { tex: this.ship.ownMaskDummy(), rect: [0, 0, 0, 0] },
        mPerM: 1476.625 * (s.massSolar || 1),
        depth: t.sceneDepth,
        depthSize: [t.width, t.height],
      },
      t.hdr,
      (name) => this.prof.pass(name).timestampWrites,
    );
  }
  /** The paved runway about the eye on the camera's axes, for its paint's glass beads (craft-beams.ts): of the tracer's four, as it draws
   *  them (P.runways, this frame's), the nearest within 1.5 km of its strip; null: none. */
  private beamRunway(): BeamRunway | null {
    const f = this.paramsF.subarray(PARAMS.runways, PARAMS.sea);
    const near = this.lastNear,
      cam = this.lastCam;
    if (!near || !cam) return null;
    const view = (v: ArrayLike<number>) => {
      const w = [0, 1, 2].map((i) => near.axes[0]![i]! * v[0]! + near.axes[1]![i]! * v[1]! + near.axes[2]![i]! * v[2]!);
      return [cam.right, cam.up, cam.fwd].map((c) => c[0] * w[0]! + c[1] * w[1]! + c[2] * w[2]!) as Vec3;
    };
    let best: BeamRunway | null = null;
    let least = 1500;
    for (let k = 0; k < f[0]!; k++) {
      const r = f.subarray(4 + 16 * k, 20 + 16 * k);
      const flags = r[11]!;
      // (paved alone: grass, earth, snow have no paint; a launch pad's level is no runway)
      if ((flags >> 1) & 7 || flags & PAD_FLAG) continue;
      const along = r.subarray(4, 7),
        across = r.subarray(8, 11),
        d = r.subarray(12, 15);
      const a = d[0]! * along[0]! + d[1]! * along[1]! + d[2]! * along[2]!;
      const c = d[0]! * across[0]! + d[1]! * across[1]! + d[2]! * across[2]!;
      const off = Math.hypot(Math.max(-a, a - r[3]!, 0), Math.max(Math.abs(c) - r[7]!, 0));
      if (off >= least) continue;
      least = off;
      const number = Math.floor(f[68 + (k >= 2 ? 3 : 2)]! / (k & 1 ? 37 : 1)) % 37;
      best = { along: view(along), across: view(across), eye: [a, c], len: r[3]!, halfWidth: r[7]!, number, dry: 1 - this.wetness };
    }
    return best;
  }
  /** The searchlight's way this frame, turned at its motors' pace; null: off. */
  private searchNow(s: Settings): Vec3 | null {
    const L = this.heliSearch;
    if (!L || !isHeli(s.vessel) || !this.shipPose) return null;
    const gaze = s.shipMount === "cockpit" ? (shipToCamera(this.shipPose, s.shipLookYaw, s.shipLookPitch).S[2] as Vec3) : null;
    // (it hangs under the nose: no higher than level, no farther round than its stops)
    const to: Vec3 = L.at ?? (gaze && gaze[2] > -0.3 ? [gaze[0], Math.min(gaze[1], 0.05), gaze[2]] : [0, -0.35, 0.94]);
    const l = Math.hypot(...to) || 1;
    const now = this.frameMs();
    const dt = Math.min(Math.max((now - this.searchMs) / 1000, 0), 0.1);
    this.searchMs = now;
    return (this.searchWay = turnBeam(this.searchWay, [to[0] / l, to[1] / l, to[2] / l], dt));
  }
  private searchMs = 0;
  /** its light on the land past the pad's mound */
  padFloodRenderer: PadFloodRenderer | null = null;
  /** (a measure's lever) not drawn */
  padFloodOff = false;
  private encodePadFlood(enc: GPUCommandEncoder, t: Target, s: Settings) {
    const F = this.padFlood;
    const eye = F && F.level > 0 && !this.padFloodOff ? this.othersEye(s) : null;
    if (!F || !eye) return;
    const on = (p: readonly number[]) => [p[0]! + eye[0], p[1]! + eye[1], p[2]! + eye[2]] as Vec3;
    const { at, land, ...axes } = F.about;
    const ev = this.ev(s);
    this.padFloodRenderer ??= new PadFloodRenderer(this.device);
    this.padFloodRenderer.encode(
      enc,
      {
        at: on(at),
        lamps: F.rel.map(on),
        ...axes,
        land,
        fov: s.fov,
        level: (F.level * preExposure(ev)) / 2 ** ev,
        mPerM: 1476.625 * (s.massSolar || 1),
        depth: t.sceneDepth,
        depthSize: [t.width, t.height],
      },
      t.hdr,
      (name) => this.prof.pass(name).timestampWrites,
    );
  }
  /** the payload bay's lamps and the station's, by night (shuttle/baylights.ts): in the craft's frame, in the station's */
  dockLamps: { level: number; lamps: { p: Vec3; w: number }[]; station: { p: Vec3; w: number }[] } | null = null;
  /** where the station was drawn this frame: from the eye, its axes (camera frame [m]) */
  private stationAt: { rel: Vec3; axes: [Vec3, Vec3, Vec3] } | null = null;
  /** The night's lamps from the eye: the craft's, the station's [m]. */
  private lampsNow(s: Settings): ShipView["flood"] {
    const L = this.dockLamps;
    if (!L || !s.ship || !this.shipPose) return null;
    const { S, t } = shipToCamera(this.shipPose, s.shipLookYaw, s.shipLookPitch);
    const A = this.stationAt;
    const at: Vec3[] = L.lamps.map(({ p }) => [0, 1, 2].map((k) => S[k]![0]! * p[0] + S[k]![1]! * p[1] + S[k]![2]! * p[2] + t[k]!) as Vec3);
    const w = L.lamps.map((q) => q.w);
    if (A)
      for (const q of L.station) {
        at.push([0, 1, 2].map((k) => A.rel[k]! + A.axes[0][k]! * q.p[0] + A.axes[1][k]! * q.p[1] + A.axes[2][k]! * q.p[2]) as Vec3);
        w.push(q.w);
      }
    return at.length ? { level: L.level, at, w, reach: 6, bay: L.lamps.length } : null;
  }
  /** how far the flown craft is drawn leaning on its pad's posts [rad] (controller/launchpad.ts padLeanNow) */
  shipLean = 0;
  /** a launch's flames, smoke and water about its pad (controller/launchfx.ts), the view's place there; null: none in sight */
  launchFx: LaunchFxFrame | null = null;
  /** (a measure's lever) not drawn */
  launchFxOff = false;
  launchFxRenderer: LaunchFxRenderer | null = null;
  /** the player whose launch's flames are the effects' (its slot), not its craft's jets */
  private launchFlamesOf: number | null = null;
  /** the light the meter exposes for with a launch in view [lux] (src/launch/fx.ts flameExposure), as last drawn */
  private launchFire = 0;
  /** A pad's floodlights as the image shows them (0 … 1): drawn as a picture exposed for them has them, and dimmer as the exposure closes
   *  for the flames, by as much as their 400 lux would be. (With no launch in sight, whole.) */
  floodShown(s: Settings): number {
    return this.launchFx && !this.launchFxOff && this.luxUnit > 0 ? Math.min(1, 2 ** this.ev(s) * this.luxUnit * FLOOD_LUX) : 1;
  }
  /** The Shuttle on its pad: the launch's effects compiled then, once the ground's kernels are — asked by the first flame, T−20 s, a cold
   *  kerr-mini had them 14 s before the engines, a save opened in the climb without them. */
  launchFxAhead() {
    if (this.tracerSettled) (this.launchFxRenderer ??= new LaunchFxRenderer(this.device)).prepare(true);
  }
  /** The launch's effects over the image `t`, before its glow is made. */
  private encodeLaunchFx(enc: GPUCommandEncoder, t: Target, s: Settings) {
    const F = this.launchFx;
    const eye = F && this.othersEye(s);
    const shown = !!F && !this.launchFxOff && !!this.launchFxRenderer?.ready;
    this.ship.launchFlames = shown && F.of == null;
    this.launchFlamesOf = shown ? (F.of ?? null) : null;
    this.launchFire = 0;
    if (!F || !eye || this.launchFxOff || !(this.luxUnit > 0)) return;
    const R = (this.launchFxRenderer ??= new LaunchFxRenderer(this.device));
    const pre = preExposure(this.ev(s));
    R.encode(
      enc,
      F,
      {
        // (othersEye: the view's place from the eye)
        eye: eye.map((x) => -x),
        fov: s.fov,
        pre,
        nit: this.luxUnit * pre,
        mPerM: 1476.625 * (s.massSolar || 1),
        probe: this.shipProbeAxes ?? [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ],
        key: this.shipKeyDir(),
        near: s.ship && (s.shipMount === "cockpit" || s.shipMount === "cabin") ? 14 : 0,
        sh: this.ship.shBuf,
        // (as shown: no more than a picture exposed for them has)
        flood: Math.min(this.padFlood?.lux ?? 0, 1 / (2 ** this.ev(s) * this.luxUnit)),
        craft: this.craftImage(t, s),
        depth: this.launchDepth ?? t.sceneDepth,
        depthSize: [t.width, t.height],
        clouds: this.cloudPassDrawn && t.cloudA && t.cloudB ? [t.cloudA, t.cloudB] : null,
        water: (this.waterReflDefer && t.liteMat?.[2]) || null,
        lit: this.soho.depthTexture() && { depth: this.soho.depthTexture()!, rect: this.soho.rect },
      },
      t.taau?.on ? [t.hdr, t.taau.out] : [t.hdr],
      (name) => this.prof.pass(name) as GPUComputePassDescriptor,
    );
    const I = F.fx.input;
    if (I && R.eye) this.launchFire = flameExposure(I.flames, I.air, R.eye, F.fwd, this.padFlood?.lux);
  }
  /** the ships under way near the camera, for their wakes (controller/seatraffic.ts seaWakes) */
  seaWakes: { p: Vec3; fwd: Vec3; U: number; len: number; beam: number }[] = [];
  /** the flown craft when it is on the water (controller/afloat.ts) */
  hullAfloat: HullAfloat | null = null;

  /** the others' craft (docs/PLAN-RESEAU.md R1 — controller/netcraft.ts, ui/netsession.ts): each from the flown
   *  craft's origin on the camera's axes [m], its axes on them, an F-35's pose, its engines */
  netOthers: {
    slot: number;
    /** Gargantua's side (R8): rel and axes already on the camera's axes (the hole's map, its rest frame) */
    side?: "hole";
    id: VesselId;
    rel: Vec3;
    axes: [Vec3, Vec3, Vec3];
    /** its place [M] and axes (left, top, nose) in the home frame: placed from the camera, wherever it is */
    X: Vec3;
    axesHome: [Vec3, Vec3, Vec3];
    /** (DS11) its model when not its kind's: another's drone, its airframe's (controller/netcraft.ts droneMeshKey) */
    mesh?: ShipMeshId;
    jet?: F35Pose;
    /** a helicopter's blades, its doors */
    heli?: import("./heli/pose").HeliPose;
    /** a Space Shuttle's rig, its chute (shuttle/shown.ts) */
    shuttle?: import("./shuttle/pose").ShuttlePose;
    hung?: (import("./heli/hung").Hung | import("./shuttle/shown").CraftPart)[];
    thrust?: ShipInstance["thrust"];
    /** its lights lit now, on its own axes (controller/netlamps.ts) */
    lamps?: import("./controller/netlamps").NetLamp[];
  }[] = [];
  /** the others' lights this image, on the camera's axes: as points of light, as beams on the world (netShips places them) */
  private netLit: { glares: { c: Vec3; rgb: Vec3 }[]; beams: CraftBeam[] } = { glares: [], beams: [] };

  /** The A320's ground vehicles as instances: placed in its frame, turned about its up axis — on its pose from the
   *  camera. */
  private groundShips(s: Settings): ShipInstance[] {
    const G = this.a320Ground;
    if (!G?.length || !s.ship || s.vessel !== "a320" || !this.shipPose) return [];
    const P = shipToCamera(this.shipPose, s.shipLookYaw, s.shipLookPitch);
    const S = P.S as unknown as [Vec3, Vec3, Vec3];
    return G.filter((v) => this.ship.has(v.id)).map((v) => {
      const c = Math.cos(v.yaw),
        n = Math.sin(v.yaw);
      // (its axes: the ship's turned about y — x' = x c + z n, z' = −x n + z c —, then to the camera's)
      const Ry: [Vec3, Vec3, Vec3] = [
        [c, 0, n],
        [0, 1, 0],
        [-n, 0, c],
      ];
      const M = [0, 1, 2].map((r) => [0, 1, 2].map((k) => S[r]![0]! * Ry[0]![k]! + S[r]![1]! * Ry[1]![k]! + S[r]![2]! * Ry[2]![k]!)) as [
        Vec3,
        Vec3,
        Vec3,
      ];
      const t = [0, 1, 2].map((r) => S[r]![0]! * v.p[0] + S[r]![1]! * v.p[1] + S[r]![2]! * v.p[2] + P.t[r]!) as Vec3;
      // (on the ground beside the craft: not hidden by the traced ground's coarse depth — as the craft itself)
      return { id: v.id, S: M, t, shadow: true, far: false };
    });
  }

  /** What hangs under the flown helicopter as instances, on its pose from the camera: a cable never thinner than half a pixel. */
  private hungShips(s: Settings): ShipInstance[] {
    const G = this.heliHung;
    if (!G?.length || !s.ship || !this.shipPose) return [];
    const P = shipToCamera(this.shipPose, s.shipLookYaw, s.shipLookPitch);
    return this.hungOn(s, G, P.S as unknown as [Vec3, Vec3, Vec3], P.t as Vec3);
  }
  /** (a helicopter's, the flown one's or another player's: `S`, `t` its pose from the camera) */
  private hungOn(s: Settings, G: readonly import("./shuttle/shown").CraftPart[], S: [Vec3, Vec3, Vec3], at: Vec3): ShipInstance[] {
    const on = (v: readonly number[], r: number) => S[r]![0]! * v[0]! + S[r]![1]! * v[1]! + S[r]![2]! * v[2]!;
    const pixel = (2 * Math.tan((s.fov * Math.PI) / 360)) / Math.max(this.live?.height ?? 1080, 1);
    return G.filter((v) => this.ship.has(v.id)).map((v) => {
      const t = [0, 1, 2].map((r) => on(v.p, r) + at[r]!) as Vec3;
      const end = [0, 1, 2].map((r) => t[r]! - on(v.y, r)) as Vec3;
      const wide =
        v.id === "heli-cable" ? Math.max(1, (0.9 * pixel * Math.min(Math.hypot(...t), Math.hypot(...end))) / Math.hypot(...v.x)) : 1;
      const M = [0, 1, 2].map((r) => [on(v.x, r) * wide, on(v.y, r), on(v.z, r) * wide]) as [Vec3, Vec3, Vec3];
      // (a shadow near it only: the raft or the one waiting a hundred metres off would stretch the craft's shadow map to them)
      return { id: v.id, S: M, t, shadow: Math.hypot(...v.p) < HUNG_SHADOW_M, far: false };
    });
  }

  private shipOthers(s: Settings): ShipInstance[] {
    const extra = [...this.groundShips(s), ...this.hungShips(s), ...this.netShips(s), ...this.combatShips(s), ...this.holeShips(s)];
    return extra.length ? [...extra, ...this.fleetOthers(s)] : this.fleetOthers(s);
  }

  /** where the others' craft were drawn last (their tags): over each, from the eye [m] */
  netShipsCam: { slot: number; at: Vec3; dist: number }[] = [];

  /** The others' craft as instances: their place from the camera (as the fleet's: a walker far from his own craft
   *  sees another's beside him), their axes, their engines; near ones in the shadow map (a wingman's shadow on the
   *  flown craft, and its on his). */
  private netShips(s: Settings): ShipInstance[] {
    this.netShipsCam = [];
    this.netLit = { glares: [], beams: [] };
    const cam = this.lastCam;
    // (Gargantua's side — R8 —: placed from the camera already, on its axes)
    if (this.netOthers.length && cam?.region === "hole") {
      const eye = s.ship && this.shipPose ? shipToCamera(this.shipPose, s.shipLookYaw, s.shipLookPitch).t : ([0, 0, 0] as Vec3);
      return this.netOthers
        .filter((o) => o.side === "hole")
        .map((o) => ({
          id: o.mesh ?? o.id,
          S: [0, 1, 2].map((k) => [o.axes[0][k]!, o.axes[1][k]!, o.axes[2][k]!]) as [Vec3, Vec3, Vec3],
          t: [o.rel[0] + eye[0], o.rel[1] + eye[1], o.rel[2] + eye[2]] as Vec3,
          shadow: Math.hypot(...o.rel) < vesselHulls[o.id].radius + vesselHulls[s.vessel].radius + 60,
          jet: o.jet,
          heli: o.heli,
          shuttle: o.shuttle,
          thrust: o.thrust,
          far: true,
        }));
    }
    if (!this.netOthers.length || !cam || s.system !== "gargantua" || !s.wormhole || cam.region !== "throat" || cam.ell >= 0) return [];
    const w = mouth(s).w;
    const Xc = homeOf(w, cam.ell, cam.n);
    const mR = 1476.625 * (s.massSolar || 1);
    const toCam = (v: Vec3): Vec3 => {
      const r = homeToRep(w, cam.ell, cam.n, v);
      return [dot3(r, cam.right), dot3(r, cam.up), dot3(r, cam.fwd)];
    };
    const unitV = (v: Vec3): Vec3 => {
      const l = Math.hypot(...v) || 1;
      return [v[0] / l, v[1] / l, v[2] / l];
    };
    const eye = s.ship && this.shipPose ? shipToCamera(this.shipPose, s.shipLookYaw, s.shipLookPitch).t : ([0, 0, 0] as Vec3);
    return this.netOthers
      .filter((o) => o.side !== "hole")
      .flatMap((o): ShipInstance[] => {
        const t = toCam([o.X[0] - Xc[0], o.X[1] - Xc[1], o.X[2] - Xc[2]]).map((c, k) => c * mR + eye[k]!) as Vec3;
        const a = o.axesHome.map((v) => unitV(toCam(v))) as [Vec3, Vec3, Vec3];
        const sep = Math.hypot(...t.map((c, k) => c - eye[k]!));
        this.netShipsCam.push({ slot: o.slot, at: t, dist: Math.hypot(...t) });
        const S = [0, 1, 2].map((k) => [a[0][k]!, a[1][k]!, a[2][k]!]) as [Vec3, Vec3, Vec3];
        const shadow = sep < vesselHulls[o.id].radius + vesselHulls[s.vessel].radius + 60;
        if (o.lamps?.length) {
          const lit = lampsFrom(o.lamps, S, t);
          this.netLit.glares.push(...lit.glares);
          this.netLit.beams.push(...lit.beams);
        }
        const L = o.slot === this.launchFlamesOf ? o.thrust?.levels : undefined;
        const thrust = L ? { ...o.thrust!, levels: L.map((x, k) => (k < L.length - 5 ? x : 0)) } : o.thrust;
        const own = { id: o.mesh ?? o.id, S, t, shadow, jet: o.jet, heli: o.heli, shuttle: o.shuttle, thrust, far: true };
        // (hidden behind what stands nearer, as the craft it hangs from)
        return o.hung ? [own, ...this.hungOn(s, o.hung, S, t).map((x) => ({ ...x, shadow: x.shadow && shadow, far: true }))] : [own];
      });
  }

  /**
   * The sea the craft are mirrored in (ship.ts ShipView.sea): within 20 km over the Earth on our side, its plane —
   * the ellipsoid's h = 0 under the flown craft (WGS84: its height, its normal there) — on the camera's axes from the
   * eye; whether the flown craft is over it (the relief under it at sea level); its waves' height.
   */
  private shipSea(s: Settings): ShipView["sea"] {
    const cam = this.lastCam;
    const N = this.lastNear;
    if (cam && N && this.edmundsSea && this.nearSea?.world.id === "edmunds" && this.lastBodies[N.index]?.id === "edmunds") {
      // (Edmunds's near sea: its plane under the camera. Past its reach no flat image: its far water is its ground's own)
      const g = patchGeodetic(N, 0),
        h = g.h * this.edmundsSea.a,
        n: Vec3 = [dot3(g.up, cam.right), dot3(g.up, cam.up), dot3(g.up, cam.fwd)];
      if (!(h < 1500) || !this.nearSea.covers) return null;
      const under = this.nearSea.under ?? -1;
      return {
        n,
        d: -h,
        hs: this.seaHs,
        t: (this.frameMs() / 1000) % 3600,
        flown: this.nearSea.near,
        under: under > 0,
        near: Number.POSITIVE_INFINITY,
      };
    }
    if (!cam || s.system !== "gargantua" || !s.wormhole || cam.region !== "throat" || cam.ell >= 0) return null;
    const time = this.lastTime;
    const w = mouth(s).w;
    const Xc = homeOf(w, cam.ell, cam.n);
    // (the height over the sea, its surface at the geoid)
    const Xb = toBodyFixed("earth", Xc, time);
    const sea = geoidUnder(Xb) + seaTide();
    const h = altitudeOver("earth", Xc, time) - sea;
    if (!(h < 20_000) || !(h > -50)) return null;
    const upH = figureUp("earth", Xc, time);
    const r = homeToRep(w, cam.ell, cam.n, upH);
    const n0: Vec3 = [dot3(r, cam.right), dot3(r, cam.up), dot3(r, cam.fwd)];
    const l = Math.hypot(...n0) || 1;
    const n: Vec3 = [n0[0] / l, n0[1] / l, n0[2] / l];
    const eye = s.ship && this.shipPose ? shipToCamera(this.shipPose, s.shipLookYaw, s.shipLookPitch).t : ([0, 0, 0] as Vec3);
    // (the flown craft's image under 500 m — higher, the waves have scattered it)
    const flown = h < 500 && groundRelief("earth", Xb) - sea < 0.5;
    // (the near sea knows its own swell: an eye in a trough is not under the water)
    const under = this.nearSea?.under ?? null;
    return {
      n,
      d: dot3(n, eye) - h,
      hs: this.seaHs,
      t: (this.frameMs() / 1000) % 3600,
      flown,
      under: under === null ? h <= 0 : under > 0,
      near: this.nearImages ? (this.nearSea?.covers ?? 0) : 0,
    };
  }

  /** (decision 42) the near world's star's direction in the camera's axes (right, up, forward) — the craft's shadow map's light,
   *  for its cache —; null: none near */
  shipKeyOff = false;
  /** (PLAN-J3 J3-2) the craft seen through the air of its distance (ship.wgsl shipAir, the tracer's aerial table): this frame's, and the
   *  switch (a comparison — default true) */
  private shipAirOn = false;
  shipAirAllowed = true;
  private shipKeyDir(): Vec3 | null {
    const n = this.lastNear,
      cam = this.lastCam;
    if (this.shipKeyOff || !n || !cam || !n.light) return null;
    // (PLAN-J3 J3-1: the key light is the incident Sun where it is written — trace.wgsl keyLight —; back from the Earth's axes
    // to the camera's frame, so the map's key turns with the light the craft is lit by, its lift with the craft's height too)
    const I = this.incidentNow;
    const L = (I ? [0, 1, 2].map((c) => I[0] * n.axes[0][c]! + I[1] * n.axes[1][c]! + I[2] * n.axes[2][c]!) : n.light) as Vec3;
    return [dot3(L, cam.right), dot3(L, cam.up), dot3(L, cam.fwd)];
  }

  /** The fight's flares as the lamps' glares: their place from the eye (as the fight's aircraft's). */
  private glaresNow(s: Settings): { c: Vec3; r: number; rgb: Vec3; small?: boolean }[] {
    // (the others' lights — netShips, just placed —: points of light, the last when there are too many)
    const lit = this.netLit.glares.map((g) => ({ ...g, r: NET_LAMP_R, small: true }));
    const eye = this.combatGlares.length ? this.othersEye(s) : null;
    if (!eye) return lit;
    return [
      ...this.combatGlares.map((g) => ({
        c: [g.rel[0] + eye[0], g.rel[1] + eye[1], g.rel[2] + eye[2]] as Vec3,
        r: g.r,
        rgb: g.rgb,
        small: g.small,
      })),
      ...lit,
    ];
  }
  /** Where what is about the view is given from, on the camera's axes [m] (combatOthers, combatGlares, padFlood): the craft's, or none
   *  when they were placed from the view's own place (a spectator's view shows them too, Sam, 1 Dec 2026); null: not in this view. */
  private othersEye(s: Settings): Vec3 | null {
    if (s.ship && this.shipPose) return shipToCamera(this.shipPose, s.shipLookYaw, s.shipLookPitch).t;
    return this.othersFromView ? [0, 0, 0] : null;
  }
  /** A launch pad's floodlights on the camera's axes (ship.ts ShipView.flood). */
  private floodNow(s: Settings): ShipView["flood"] {
    const F = this.padFlood;
    // (the lights behind a landing Shuttle: from their side alone, their fall their own)
    const X = this.runwayFlood;
    if (X && X.level > 0 && !this.xenonOff) {
      const at = this.othersEye(s);
      if (at)
        return {
          level: X.level,
          at: X.lamps.map((p) => [p[0] + at[0], p[1] + at[1], p[2] + at[2]] as Vec3),
          w: X.onCraft.map((b) => XENON_ON_CRAFT * b),
          reach: XENON.reach,
        };
    }
    // (a helicopter's searchlight on what hangs under it)
    if (this.heliSearch?.at && this.heliHung?.length && this.craftNight > 0 && isHeli(s.vessel) && this.shipPose) {
      const C = shipToCamera(this.shipPose, s.shipLookYaw, s.shipLookPitch);
      // (its « taxi » lamp, as its mesh has it: scripts/build-h145.py, build-ec130.py LAMPS)
      const lamp: Vec3 = s.vessel === "ec130" ? [-0.4, -0.02, 1.45] : [0, 0.35, 3.2];
      return {
        level: this.craftNight,
        at: [[0, 1, 2].map((r) => C.S[r]![0]! * lamp[0] + C.S[r]![1]! * lamp[1] + C.S[r]![2]! * lamp[2] + C.t[r]!) as Vec3],
        ...{ w: [9], reach: 60 },
      };
    }
    if (!F) return this.lampsNow(s);
    const eye = F && this.othersEye(s);
    return eye ? { level: F.level, at: F.rel.map((p) => [p[0] + eye[0], p[1] + eye[1], p[2] + eye[2]] as Vec3) } : null;
  }

  /** The representation chosen for a traffic subject, shared with its lights and atmospheric attachments. */
  trafficRigVisible(o: Renderer["combatOthers"][number], s: Settings): boolean {
    if (!o.a320 || !this.ship.has(o.id)) return false;
    if (!o.alt || !this.ship.has(o.alt.id) || !o.uid || !(this.trafficRigShare > 0)) return true;
    const eye = s.ship && this.shipPose ? shipToCamera(this.shipPose, s.shipLookYaw, s.shipLookPitch).t : [0, 0, 0];
    const scale = Math.hypot(...o.axes[2]);
    const distance = Math.hypot(o.rel[0] + eye[0]!, o.rel[1] + eye[1]!, o.rel[2] + eye[2]!);
    const share = (18.8 * scale) / Math.max(distance * Math.tan((s.fov * Math.PI) / 360), 1e-6);
    return share >= this.trafficRigShare * (this.rigShown.has(o.uid) ? 0.8 : 1);
  }

  /** The fight's aircraft — and the Earth's traffic — as instances: their place from the eye (the craft's; the view's own
   *  place when it has none and they were placed from it — othersFromView: the free camera, a spectator), their axes. */
  private combatShips(s: Settings): ShipInstance[] {
    if (!this.combatOthers.length) return [];
    const eye: Vec3 | null =
      s.ship && this.shipPose ? shipToCamera(this.shipPose, s.shipLookYaw, s.shipLookPitch).t : this.othersFromView ? [0, 0, 0] : null;
    if (!eye) return [];
    const rigged = new Set<string>();
    const small = (o: Renderer["combatOthers"][number]) => {
      const on = this.trafficRigVisible(o, s);
      if (on && o.uid) rigged.add(o.uid);
      return !on;
    };
    const out = this.combatOthers
      // (its mesh asked for — a missile's the first time one flies —: drawn once in; the traffic's rigged A320 meanwhile
      // as the plain airliner it stands in for, not gone — and while it is small on the image: its rig's parts, its 106 000
      // triangles drawn for a few pixels, the plain mesh's 11 700 the same there — trafficRigShare)
      .map((o) =>
        o.alt && !o.hidden && (!this.ship.has(o.id) || (small(o) && this.ship.has(o.alt.id))) ? { ...o, ...o.alt, a320: undefined } : o,
      )
      .filter((o) => !o.hidden && this.ship.has(o.id))
      .map((o) => ({
        id: o.id,
        S: [0, 1, 2].map((k) => [o.axes[0][k]!, o.axes[1][k]!, o.axes[2][k]!]) as [Vec3, Vec3, Vec3],
        t: [o.rel[0] + eye[0], o.rel[1] + eye[1], o.rel[2] + eye[2]] as Vec3,
        shadow: false,
        jet: o.jet,
        a320: o.a320,
        // (a fight's aircraft always over the image; the traffic's hidden behind what it holds nearer — a cloud, a
        // mountain)
        far: o.far ?? false,
        big: o.big,
        pad: o.pad && {
          id: o.pad.id,
          c: [o.pad.rel[0] + eye[0], o.pad.rel[1] + eye[1], o.pad.rel[2] + eye[2]] as Vec3,
          r: o.pad.r,
        },
        mirror: o.mirror,
        fins: o.fins,
        motor: o.motor,
        ground: o.ground,
        cast: o.cast,
        traffic: o.traffic,
        nodes: o.nodes,
      }));
    this.rigShown = rigged;
    return out;
  }

  /** The fleet's Endurance on Gargantua's side, near the camera: at its true size (holefleet.ts). */
  private holeShips(s: Settings): ShipInstance[] {
    const h = this.lastCam?.region === "hole" ? holeFleet.source?.() : null;
    if (!h) return [];
    const eye = s.ship && this.shipPose ? shipToCamera(this.shipPose, s.shipLookYaw, s.shipLookPitch).t : ([0, 0, 0] as Vec3);
    return h.items.map((o) => ({
      id: o.id,
      S: [0, 1, 2].map((k) => [o.axes[0][k]!, o.axes[1][k]!, o.axes[2][k]!]) as [Vec3, Vec3, Vec3],
      t: [o.rel[0] + eye[0], o.rel[1] + eye[1], o.rel[2] + eye[2]] as Vec3,
      shadow: Math.hypot(...o.rel) < vesselHulls[o.id].radius + vesselHulls[s.vessel].radius + 60,
      far: true,
    }));
  }

  private fleetOthers(s: Settings): ShipInstance[] {
    const cam = this.lastCam;
    if (!cam || s.system !== "gargantua" || !s.wormhole || cam.region !== "throat" || cam.ell >= 0) return [];
    const time = this.lastTime;
    const w = mouth(s).w;
    const Xc = homeOf(w, cam.ell, cam.n);
    const mR = 1476.625 * (s.massSolar || 1);
    const toCam = (v: Vec3): Vec3 => {
      const r = homeToRep(w, cam.ell, cam.n, v);
      return [
        r[0] * cam.right[0] + r[1] * cam.right[1] + r[2] * cam.right[2],
        r[0] * cam.up[0] + r[1] * cam.up[1] + r[2] * cam.up[2],
        r[0] * cam.fwd[0] + r[1] * cam.fwd[1] + r[2] * cam.fwd[2],
      ];
    };
    const unitV = (v: Vec3): Vec3 => {
      const l = Math.hypot(...v) || 1;
      return [v[0] / l, v[1] / l, v[2] / l];
    };
    const eye = s.ship && this.shipPose ? shipToCamera(this.shipPose, s.shipLookYaw, s.shipLookPitch).t : ([0, 0, 0] as Vec3);
    const out: ShipInstance[] = [];
    for (const o of fleet.others(time, !s.ship && !this.shipPlace)) {
      const rel = toCam([o.pose.X[0] - Xc[0], o.pose.X[1] - Xc[1], o.pose.X[2] - Xc[2]]).map((c, k) => c * mR + eye[k]!) as Vec3;
      // (the flown craft's origin is the camera's place: its distance from it, not from the eye)
      const sep = Math.hypot(...rel.map((c, k) => c - eye[k]!));
      if (Math.hypot(...rel) > 6e4) continue;
      const a = o.pose.ax.map((v) => unitV(toCam(v))) as [Vec3, Vec3, Vec3];
      const S: [Vec3, Vec3, Vec3] = [0, 1, 2].map((k) => [a[0][k]!, a[1][k]!, a[2][k]!]) as [Vec3, Vec3, Vec3];
      // (none flown: the craft near the camera in the shadow map)
      out.push({
        id: o.id,
        S,
        t: rel,
        shadow: s.ship ? sep < vesselHulls[o.id].radius + vesselHulls[s.vessel].radius + 150 : sep < 4 * (vesselHulls[o.id].radius || 40),
      });
    }
    return out;
  }

  /**
   * The International Space Station: on our side near the Earth (within 3 000 km), where SGP4 — or,
   * near the ship, the game's own fall — puts it; seen from the camera (rep vectors at the camera, its
   * axes), its arrays turned to the Sun. Lit by the Sun — its share above the Earth's limb, reddened
   * through the air there — and by the Earth's sunlit disc below it (on harmonics).
   */
  private encodeStation(enc: GPUCommandEncoder, t: Target, s: Settings) {
    this.station.rect = [0, 0, 0, 0];
    // (the ISS as a point — sky-photometry.ts —: set below when it is one this frame, else the catalogue's count put back)
    let point: { dir: Vec3; mag: number; T: number } | null = null;
    try {
      point = this.encodeStationOrPoint(enc, t, s);
    } finally {
      this.setIssPoint(point);
    }
  }
  /** the catalogue's own stars, the word their count is in, the spare slot holding the ISS's point (sky.ts loadStarCatalogue) */
  private catalogueCount = 0;
  private catalogueCountWord = 0;
  private issPointOn = false;
  /** the ISS's point this frame: its magnitude as drawn (the point gain's fade in), or none (the tests') */
  issPointNow: { mag: number; ratio: number } | null = null;
  /** (a measure's lever) the ISS's mesh at any size, no point */
  issPointOff = false;
  private setIssPoint(p: { dir: Vec3; mag: number; T: number } | null) {
    if (!this.catalogueCount || !this.skyReady) return;
    if (p) {
      const w = new Uint32Array(4);
      new Float32Array(w.buffer, 0, 3).set(p.dir);
      w[3] = packHalf2(p.mag, p.T / 1000);
      this.device.queue.writeBuffer(this.catalogue, (this.catalogueCountWord + 1 + 4 * this.catalogueCount) * 4, w);
    }
    if (!!p !== this.issPointOn) {
      this.issPointOn = !!p;
      this.device.queue.writeBuffer(this.catalogue, this.catalogueCountWord * 4, new Uint32Array([this.catalogueCount + (p ? 1 : 0)]));
    }
  }
  private encodeStationOrPoint(enc: GPUCommandEncoder, t: Target, s: Settings): { dir: Vec3; mag: number; T: number } | null {
    this.issPointNow = null;
    this.stationAt = null;
    const cam = this.lastCam;
    if (!s.iss || !cam || s.system !== "gargantua" || !s.wormhole || cam.region !== "throat" || cam.ell >= 0) return null;
    const time = this.lastTime;
    const w = mouth(s).w;
    const Xc = homeOf(w, cam.ell, cam.n);
    const E = solarState("earth", time);
    const mR = 1476.625 * (s.massSolar || 1);
    const hE = altitudeOver("earth", Xc, time) / 1e3;
    if (!(hE < 3000)) return null;
    void refreshIssElements();
    // (the point needs no mesh: from the ground it is the station's only image)
    const st0 = issTrack.state(time, Xc);
    const pt = st0 ? this.issPointOf(s, t, st0, Xc, time, mR) : null;
    if (pt) return pt;
    if (!this.station.ready) {
      this.stationLoading ??= loading
        .track(
          "iss",
          STATION_LOADING,
          this.station.load((u) => loading.fetch(u, "iss")),
        )
        .then(
          () => this.invalidate(),
          (e) => console.error("ISS:", e),
        );
      return null;
    }
    const st = st0;
    if (!st) return null;
    const toCam = (v: Vec3): Vec3 => {
      const r = homeToRep(w, cam.ell, cam.n, v);
      return [
        r[0] * cam.right[0] + r[1] * cam.right[1] + r[2] * cam.right[2],
        r[0] * cam.up[0] + r[1] * cam.up[1] + r[2] * cam.up[2],
        r[0] * cam.fwd[0] + r[1] * cam.fwd[1] + r[2] * cam.fwd[2],
      ];
    };
    const unitV = (v: Vec3): Vec3 => {
      const l = Math.hypot(...v) || 1;
      return [v[0] / l, v[1] / l, v[2] / l];
    };
    const relH: Vec3 = [st.X[0] - Xc[0], st.X[1] - Xc[1], st.X[2] - Xc[2]];
    const rel = toCam(relH).map((c) => c * mR) as Vec3;
    // (seen from the camera's eye — its attach point, or the outside views' place —, not the ship's centre)
    if (s.ship && this.shipPose) {
      const e = shipToCamera(this.shipPose, s.shipLookYaw, s.shipLookPitch).t;
      for (let k = 0; k < 3; k++) rel[k]! += e[k]!;
    }
    if (Math.hypot(...rel) > 3.5e6) return null;
    const A = issAxes(st.X, st.V, time);
    const axes = A.map((a) => unitV(toCam(a))) as [Vec3, Vec3, Vec3];
    this.stationAt = { rel, axes };
    const lamps = Math.hypot(...rel) < 1000 ? this.lampsNow(s) : null;
    // the Sun from the station: its direction, its disc's share above the Earth's limb (the air's 30 km
    // counted in), reddened through it
    const bodies = this.lastBodies;
    const sunB = bodies.find((b) => b.id === "sun");
    const S = solarState("sun", time).pos;
    const toSun: Vec3 = [S[0] - st.X[0], S[1] - st.X[1], S[2] - st.X[2]];
    const dS = Math.hypot(...toSun);
    const sunH = unitV(toSun);
    const toE: Vec3 = [E.pos[0] - st.X[0], E.pos[1] - st.X[1], E.pos[2] - st.X[2]];
    const dE = Math.hypot(...toE);
    const earthAxes = bodyAxes(solarBody("earth")!, time);
    const inEarth = (v: Vec3): Vec3 => earthAxes.map((axis) => axis[0] * v[0] + axis[1] * v[1] + axis[2] * v[2]) as Vec3;
    const observer = inEarth(toE.map((v) => -v) as Vec3);
    const source = inEarth(sunH);
    const rhoS = Math.asin(Math.min((sunB?.radius ?? 0.00471 * dS) / dS, 1));
    const airA = (WGS84_A + 30e3) / mR;
    const airF = (WGS84_A * WGS84_F) / (WGS84_A + 30e3);
    const share = figureDiskShare(observer, source, rhoS, airA, airF);
    const x = Math.max(-1, Math.min(1, figureSourceElevation(observer, source, airA, airF) / Math.max(rhoS, 1e-6)));
    const red = Math.sqrt(Math.max(0, Math.min(1, (x + 1) / 2)));
    const T = sunB?.temperature ?? 5772;
    const bb = blackbodyXYZ(T);
    const rgb0 = xyzToLinearSRGB([bb[0] / bb[1], 1, bb[2] / bb[1]]).map((c) => Math.max(c, 0)) as Vec3;
    const lum = 0.2126 * rgb0[0] + 0.7152 * rgb0[1] + 0.0722 * rgb0[2];
    const Esun =
      Math.PI * 10 ** (this.logYOf(Math.round(T / 50) * 50) - this.lastLogY) * (sunB?.brightness ?? 1) * ((sunB?.radius ?? 0) / dS) ** 2;
    const tint: Vec3 = [1, 0.5 + 0.5 * red, 0.25 + 0.75 * red];
    const sunE = rgb0.map((c, k) => (c / lum) * Esun * share * tint[k]!) as Vec3;
    // the Earth's sunlit disc below: its radiance (albedo 0.3, Lambert, a little blue) over the cap it
    // fills, on order-2 harmonics (camera frame)
    const sh = new Array<number>(27).fill(0);
    const eDir = unitV(toE);
    const cosCap = Math.cos(Math.asin(Math.min(EARTH_RM / mR / dE, 1)));
    const aux: Vec3 = Math.abs(eDir[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const ex = unitV([eDir[1] * aux[2] - eDir[2] * aux[1], eDir[2] * aux[0] - eDir[0] * aux[2], eDir[0] * aux[1] - eDir[1] * aux[0]]);
    const ey: Vec3 = [eDir[1] * ex[2] - eDir[2] * ex[1], eDir[2] * ex[0] - eDir[0] * ex[2], eDir[0] * ex[1] - eDir[1] * ex[0]];
    const N = 96;
    const dOmega = (2 * Math.PI * (1 - cosCap)) / N;
    const earthCol = [0.85, 0.93, 1.0];
    const rEm = EARTH_RM / mR;
    for (let k = 0; k < N; k++) {
      // (a Fibonacci spiral over the cap)
      const cz = 1 - ((k + 0.5) / N) * (1 - cosCap);
      const sz = Math.sqrt(1 - cz * cz);
      const ph = k * 2.399963229728653;
      const d: Vec3 = [0, 1, 2].map((i) => eDir[i]! * cz + (ex[i]! * Math.cos(ph) + ey[i]! * Math.sin(ph)) * sz) as Vec3;
      // where it meets the ground, the Sun's height there
      const ray = inEarth(d);
      const tt = rayFigure(observer, ray, rEm, WGS84_F);
      if (tt === null) continue;
      const point = observer.map((v, i) => v + ray[i]! * tt) as Vec3;
      const normal = geodeticNormal(rEm, WGS84_F, point);
      const mu = Math.max(0, normal[0] * source[0] + normal[1] * source[1] + normal[2] * source[2]);
      if (mu <= 0) continue;
      const L = (0.3 / Math.PI) * Esun * mu;
      const dc = toCam(d);
      const dl = Math.hypot(...dc) || 1;
      const [nx, ny, nz] = [dc[0] / dl, dc[1] / dl, dc[2] / dl];
      const Y = [
        0.282095,
        0.488603 * ny,
        0.488603 * nz,
        0.488603 * nx,
        1.092548 * nx * ny,
        1.092548 * ny * nz,
        0.315392 * (3 * nz * nz - 1),
        1.092548 * nx * nz,
        0.546274 * (nx * nx - ny * ny),
      ];
      for (let q = 0; q < 9; q++) for (let ch = 0; ch < 3; ch++) sh[3 * q + ch]! += L * earthCol[ch]! * (rgb0[ch]! / lum) * Y[q]! * dOmega;
    }
    const view: StationView = {
      rel,
      axes,
      angles: stationAngles(time, st.X, st.V),
      sun: unitV(toCam(sunH)),
      sunRadius: rhoS,
      sunE,
      sh,
      tanH: Math.tan((s.fov * Math.PI) / 360),
      aspect: t.width / t.height,
      pre: preExposure(this.ev(s)),
      lamps: lamps && { ...lamps, scale: preExposure(this.ev(s)) / 2 ** this.ev(s) },
      mPerM: mR,
      tv: !!this.shuttleTv && Math.hypot(...rel) < 2000,
      // (Q6-ISS: the visiting Dragon at Harmony's forward port — as the live streams show it —, gone while the craft flown is within
      // 30 km of the station: that port the player's — a capsule of 8 m sub-pixel there, no pop seen. The tracker's own `near` is
      // the camera's, true in every view from the station)
      dragon: (() => {
        const P = fleet.activePose?.();
        return !P || Math.hypot(P.X[0] - st.X[0], P.X[1] - st.X[1], P.X[2] - st.X[2]) * M_METRES > 30e3;
      })(),
    };
    // (also into the temporal upsampling's image when it is the one shown: made before the station, it never had it)
    this.station.encode(enc, t.hdr, t.sceneDepth, view, t.taau?.on ? t.taau.out : undefined);
    return null;
  }

  /**
   * The ISS as a point of the catalogue's (15 Dec 2026 — sky-photometry.ts): when the catalogue's stars are drawn at their own
   * pixels (shadeStars: the raster's Earth) and the station is under half a pixel — its mesh then a sliver of a pixel, its 4×
   * MSAA's samples missing it frame after frame —: its magnitude (range, phase, its share of the Sun above the Earth's limb, the
   * point gain's fade), its colour reddened as it enters the shadow, its way in the catalogue's ICRS axes (the home frame's J2000
   * ecliptic: main.ts starMatrixNow's rows). None in the shadow, or nearer: the mesh.
   */
  private issPointOf(
    s: Settings,
    t: Target,
    st: { X: Vec3; V: Vec3 },
    Xc: Vec3,
    time: number,
    mR: number,
  ): { dir: Vec3; mag: number; T: number } | null {
    if (this.issPointOff || !this.starsRasterNow || !this.skyPhysicalNow || t !== this.live) return null;
    const rel: Vec3 = [st.X[0] - Xc[0], st.X[1] - Xc[1], st.X[2] - Xc[2]];
    const range = Math.hypot(...rel) * mR;
    const pixelAngle = (2 * Math.tan((s.fov * Math.PI) / 360)) / t.height;
    const ratio = ISS_HALF / (pixelAngle * Math.max(range, 1));
    if (ratio >= 0.5) return null;
    const S = solarState("sun", time).pos;
    const E = solarState("earth", time).pos;
    // (under the horizon — the Earth between: its polar radius, the sight line's nearest point to its centre — none)
    {
      const ce: Vec3 = [E[0] - Xc[0], E[1] - Xc[1], E[2] - Xc[2]];
      const tc = Math.max(0, Math.min(1, (ce[0] * rel[0] + ce[1] * rel[1] + ce[2] * rel[2]) / (rel[0] ** 2 + rel[1] ** 2 + rel[2] ** 2)));
      if (Math.hypot(ce[0] - tc * rel[0], ce[1] - tc * rel[1], ce[2] - tc * rel[2]) * mR < WGS84_A * (1 - WGS84_F)) return null;
    }
    const toSun: Vec3 = [S[0] - st.X[0], S[1] - st.X[1], S[2] - st.X[2]];
    const dS = Math.hypot(...toSun);
    const sunB = this.lastBodies.find((b) => b.id === "sun");
    const earthAxes = bodyAxes(solarBody("earth")!, time);
    const inEarth = (v: Vec3): Vec3 => earthAxes.map((a) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2]) as Vec3;
    const observer = inEarth([st.X[0] - E[0], st.X[1] - E[1], st.X[2] - E[2]]);
    const source = inEarth([toSun[0] / dS, toSun[1] / dS, toSun[2] / dS]);
    const rhoS = Math.asin(Math.min((sunB?.radius ?? 0.00471 * dS) / dS, 1));
    const airA = (WGS84_A + 30e3) / mR;
    const airF = (WGS84_A * WGS84_F) / (WGS84_A + 30e3);
    const share = figureDiskShare(observer, source, rhoS, airA, airF);
    if (!(share > 1e-3)) return null;
    const x = Math.max(-1, Math.min(1, figureSourceElevation(observer, source, airA, airF) / Math.max(rhoS, 1e-6)));
    const red = Math.sqrt(Math.max(0, Math.min(1, (x + 1) / 2)));
    const cosA = -(rel[0] * toSun[0] + rel[1] * toSun[1] + rel[2] * toSun[2]) / (Math.hypot(...rel) * dS);
    const mag = issMagnitude(range / 1e3, Math.acos(Math.max(-1, Math.min(1, cosA)))) - 2.5 * Math.log10(share) + pointFadeMag(ratio);
    this.issPointNow = { mag, ratio };
    // (ICRS: the rows of the J2000 ecliptic's — main.ts starMatrixNow)
    const l = Math.hypot(...rel);
    const u: Vec3 = [rel[0] / l, rel[1] / l, rel[2] / l];
    const dir: Vec3 = [u[0], 0.91748206 * u[1] - 0.39777716 * u[2], 0.39777716 * u[1] + 0.91748206 * u[2]];
    return { dir, mag, T: 3000 + 2800 * red };
  }

  /**
   * Draws the James Webb Space Telescope (jwst.ts) on its Sun–Earth L2 Halo orbit: prepared on approach (within
   * JWST_PREPARE_KM: its pipelines compiled in the background, its mesh fetched), drawn within JWST_DRAW_KM when it
   * covers a pixel, its GPU memory let go far away (jwst.ts). Reads JWST's tracker, never moves it (the simulation's
   * step does: stationkeep.ts probesFollow) — a camera far from the craft cannot re-anchor it.
   */
  private encodeJwst(enc: GPUCommandEncoder, t: Target, s: Settings) {
    this.jwst.rect = [0, 0, 0, 0];
    const now = performance.now();
    if (!s.jwst || !s.wormhole || s.system !== "gargantua") return this.jwst.distance(Number.POSITIVE_INFINITY, now);
    const cam = this.lastCam;
    if (!cam || cam.region !== "throat" || cam.ell >= 0) return this.jwst.distance(Number.POSITIVE_INFINITY, now);
    const w = mouth(s).w;
    const time = this.lastTime;
    const Xc = homeOf(w, cam.ell, cam.n);
    const mR = 1476.625 * (s.massSolar || 1);
    const st = jwstTrack.peek(time);
    if (!st) return;
    const distKm = (Math.hypot(Xc[0] - st.X[0], Xc[1] - st.X[1], Xc[2] - st.X[2]) * mR) / 1e3;
    this.jwst.distance(distKm, now);
    if (distKm < JWST_PREPARE_KM && !this.jwst.ready && !this.jwst.preparing)
      void loading
        .track(
          "jwst",
          JWST_LOADING,
          this.jwst.prepare((u) => loading.fetch(u, "jwst")),
        )
        .then(
          () => this.invalidate(),
          (e) => console.error("JWST:", e),
        );
    if (!(distKm < JWST_DRAW_KM) || !this.jwst.ready) return;
    const at = this.probePlace(t, s, st.X, Xc, jwstAxes(st.X, st.V, time), time, mR);
    if (!at) return;
    this.jwst.encode(enc, t.hdr, t.sceneDepth, at, t.taau?.on ? t.taau.out : undefined);
  }

  /** A probe (JWST, SOHO) in the camera's frame [m], its axes, the Sun on it — what its renderer takes; null too far to matter. */
  private probePlace(t: Target, s: Settings, X: Vec3, Xc: Vec3, A: [Vec3, Vec3, Vec3], time: number, mR: number): JwstView | null {
    const cam = this.lastCam;
    if (!cam || cam.region !== "throat") return null;
    const w = mouth(s).w;
    const toCam = (v: Vec3): Vec3 => {
      const r = homeToRep(w, cam.ell, cam.n, v);
      return [
        r[0] * cam.right[0] + r[1] * cam.right[1] + r[2] * cam.right[2],
        r[0] * cam.up[0] + r[1] * cam.up[1] + r[2] * cam.up[2],
        r[0] * cam.fwd[0] + r[1] * cam.fwd[1] + r[2] * cam.fwd[2],
      ];
    };
    const unitV = (v: Vec3): Vec3 => {
      const l = Math.hypot(...v) || 1;
      return [v[0] / l, v[1] / l, v[2] / l];
    };
    const relH: Vec3 = [X[0] - Xc[0], X[1] - Xc[1], X[2] - Xc[2]];
    const rel = toCam(relH).map((c) => c * mR) as Vec3;
    if (s.ship && this.shipPose) {
      const e = shipToCamera(this.shipPose, s.shipLookYaw, s.shipLookPitch).t;
      for (let k = 0; k < 3; k++) rel[k]! += e[k]!;
    }
    if (Math.hypot(...rel) > 2e6) return null;
    const sunB = this.lastBodies.find((b) => b.id === "sun");
    const S = solarState("sun", time).pos;
    const toSun: Vec3 = [S[0] - X[0], S[1] - X[1], S[2] - X[2]];
    const dS = Math.hypot(...toSun);
    const T = sunB?.temperature ?? 5772;
    const bb = blackbodyXYZ(T);
    const rgb0 = xyzToLinearSRGB([bb[0] / bb[1], 1, bb[2] / bb[1]]).map((c) => Math.max(c, 0)) as Vec3;
    const lum = 0.2126 * rgb0[0] + 0.7152 * rgb0[1] + 0.0722 * rgb0[2];
    const Esun =
      Math.PI * 10 ** (this.logYOf(Math.round(T / 50) * 50) - this.lastLogY) * (sunB?.brightness ?? 1) * ((sunB?.radius ?? 0) / dS) ** 2;
    return {
      rel,
      axes: A.map((a) => unitV(toCam(a))) as [Vec3, Vec3, Vec3],
      sun: unitV(toCam(unitV(toSun))),
      sunRadius: Math.asin(Math.min((sunB?.radius ?? 0.00471 * dS) / dS, 1)),
      sunE: rgb0.map((c) => (c / lum) * Esun) as Vec3,
      // (in the Earth's shadow, near it: SOHO on its parking orbit)
      sunShare: sunLeft(X, time),
      tanH: Math.tan((s.fov * Math.PI) / 360),
      aspect: t.width / t.height,
      pre: preExposure(this.ev(s)),
      mPerM: mR,
    };
  }

  /**
   * Draws SOHO (soho/renderer.ts) where it was at the scene's date, as JWST is: prepared on approach, drawn when it covers a pixel, let
   * go far away. What the visit shows of it — its exploded view, a part among the others, a fill light — is `sohoLook`.
   */
  /** the scene's depth with SOHO's rocket in it, for the launch's effects this frame (null: the scene's own) */
  private launchDepth: GPUBuffer | null = null;
  private encodeSoho(enc: GPUCommandEncoder, t: Target, s: Settings) {
    this.soho.rect = [0, 0, 0, 0];
    this.launchDepth = null;
    const now = performance.now();
    if (!s.soho || !s.wormhole || s.system !== "gargantua") return this.soho.distance(Number.POSITIVE_INFINITY, now);
    const cam = this.lastCam;
    if (!cam || cam.region !== "throat" || cam.ell >= 0) return this.soho.distance(Number.POSITIVE_INFINITY, now);
    const time = this.lastTime;
    const Xc = homeOf(mouth(s).w, cam.ell, cam.n);
    const mR = 1476.625 * (s.massSolar || 1);
    const st = sohoTrack.peek(time);
    if (!st) return this.soho.distance(Number.POSITIVE_INFINITY, now);
    const distKm = (Math.hypot(Xc[0] - st.X[0], Xc[1] - st.X[1], Xc[2] - st.X[2]) * mR) / 1e3;
    this.soho.distance(distKm, now);
    if (distKm < JWST_PREPARE_KM && !this.soho.ready && !this.soho.preparing)
      void loading
        .track(
          "soho",
          SOHO_LOADING,
          this.soho.prepare((u) => loading.fetch(u, "soho")),
        )
        .then(
          () => this.invalidate(),
          (e) => console.error("SOHO:", e),
        );
    if (!(distKm < JWST_DRAW_KM) || !this.soho.ready) return;
    const A = sohoAxes(st.X, st.V, time);
    const at = this.probePlace(t, s, st.X, Xc, A, time, mR);
    if (!at) return;
    const rocket = launcherNow(st.X, A, time);
    if (rocket && !this.soho.launcherReady)
      void this.soho
        .prepareLauncher((u) => loading.fetch(u, "soho"))
        .then(
          () => this.invalidate(),
          (e) => console.error("SOHO's rocket:", e),
        );
    this.soho.encode(
      enc,
      t.hdr,
      t.sceneDepth,
      { ...at, craft: sohoCraft(st.X, A, time), look: this.sohoLook, launcher: rocket, lamps: rocket && this.sohoLamps(s) },
      t.taau?.on ? t.taau.out : undefined,
    );
    // (its smoke before and behind it: its depth in the scene's)
    if (rocket && this.launchFx) this.launchDepth = this.soho.stampDepth(enc, t.sceneDepth, t.width, t.height, mR);
  }

  /** What lights SOHO's rocket by night: its pad's floodlights, its own flames (their light's places about it) — on the camera's axes [m]. */
  private sohoLamps(s: Settings): { level: number; at: Vec3[]; fire: { at: Vec3; e: number }[] } | undefined {
    const eye = this.othersEye(s);
    if (!eye) return undefined;
    const P = this.padFlood;
    const F = this.launchFx;
    return {
      // (the beams are aimed at it: brighter on it than on what stands about)
      level: P && !this.padFloodOff ? (0.42 * P.level) / 2 ** this.ev(s) : 0,
      at: P?.rel.map((p) => p.map((x, i) => x + eye[i]!) as Vec3) ?? [],
      fire:
        F && !this.launchFxOff
          ? F.fx.lights().map(([e, n, u, cd]) => {
              const d = [e - F.at[0], n - F.at[1], u - F.at[2]];
              const on = (a: readonly number[], i: number) => a[0]! * d[0]! + a[1]! * d[1]! + a[2]! * d[2]! + eye[i]!;
              return { at: [on(F.right, 0), on(F.up, 1), on(F.fwd, 2)], e: cd * this.luxUnit };
            })
          : [],
    };
  }

  /** Draws Edmunds' Lots 4-8 procedural 3D world: K2 forests, geological wonders/POIs, Brand's Camp 3D, and volumetric 3D weather clouds. */
  private encodeEdmundsWorld(enc: GPUCommandEncoder, t: Target, s: Settings, motionNow: (() => GPUTexture) | null = null) {
    this.camp.rect = [0, 0, 0, 0];
    const now = this.frameMs();
    const near = this.lastNear,
      cam = this.lastCam;
    const nearBody = near ? this.lastBodies[near.index] : undefined;
    if (!near || !cam || nearBody?.id !== "edmunds") {
      this.camp.distance(Number.POSITIVE_INFINITY, now);
      this.edmundsClouds.release();
      this.edmundsForest.release();
      this.edmundsProps.release();
      return;
    }
    const mPerM = 1476.625 * s.massSolar;
    const mR = near.radius * mPerM;
    const cb = bodyEye(near).map((x) => x * mR) as Vec3;
    const r = Math.hypot(cb[0], cb[1], cb[2]) || mR;
    const altKm = Math.max((r - mR) / 1000, 0);
    const A = near.axes;
    const toCam = (v: Vec3): Vec3 => {
      const rr = [0, 1, 2].map((i) => v[0] * A[0][i]! + v[1] * A[1][i]! + v[2] * A[2][i]!) as Vec3;
      return [dot3(rr, cam.right), dot3(rr, cam.up), dot3(rr, cam.fwd)];
    };
    const unitV = (v: Vec3): Vec3 => {
      const l = Math.hypot(...v) || 1;
      return [v[0] / l, v[1] / l, v[2] / l];
    };
    const nl = near.light;
    const sunCam = unitV([dot3(nl, cam.right), dot3(nl, cam.up), dot3(nl, cam.fwd)]);
    const sunBody = unitV([dot3(nl, A[0]!), dot3(nl, A[1]!), dot3(nl, A[2]!)]);
    const T = nearBody.lightT || 4900;
    const bb = blackbodyXYZ(T);
    const rgb0 = xyzToLinearSRGB([bb[0] / bb[1], 1, bb[2] / bb[1]]).map((c) => Math.max(c, 0)) as Vec3;
    const lum = 0.2126 * rgb0[0] + 0.7152 * rgb0[1] + 0.0722 * rgb0[2];
    const upCam = unitV(toCam([cb[0] / r, cb[1] / r, cb[2] / r]));
    const sunEl = dot3(sunCam, upCam);
    const dayGate = Math.max(0, Math.min(1, (sunEl + 0.06) / 0.14));
    // Wavelength-dependent Rayleigh atmospheric transmission: neutral warm K2 light at noon, rich golden-amber at golden hour!
    const el = Math.max(0.065, sunEl);
    const transRGB: Vec3 = [Math.exp(-0.12 / el), Math.exp(-0.23 / el), Math.exp(-0.44 / el)];
    const Esun = Math.PI * 10 ** (this.logYOf(Math.round(T / 50) * 50) - this.lastLogY) * nearBody.illum * dayGate * 0.62;
    const sunE = rgb0.map((c, i) => (c / lum) * Esun * transRGB[i]!) as Vec3;
    const pre = preExposure(this.ev(s));
    const tanH = Math.tan((s.fov * Math.PI) / 360);
    const aspect = t.width / t.height;
    const shown = t.taau?.on ? t.taau.out : undefined;
    const timeS = now * 0.001;
    // (E1: each opaque layer's distance written into `sceneDepth` once drawn — the layers after it, the grass, the astronaut, the
    // craft in the scene test against it —; the clouds, translucent, are not)
    this.layerDepth.skip = !!(this.edmundsSkip & 64);
    if (altKm < EDMUNDS_PROPS_PREPARE_KM && !this.layerDepth.ready) void this.layerDepth.prepare();

    // 1) Lot 5: AAA volumetric 3D clouds, rain shafts, valley fog & volumetric volcanic geyser steam plumes — drawn LAST, over the
    // props, the trees and the camp, once their distances are in `sceneDepth` (E1's merges: the march stops at each layer's
    // surface, so the fog, the rain and a low deck lie in front of the trees nearer than them, the sky's clouds stay behind). Before
    // 21 Dec 2026 drawn first, the layers not yet in `sceneDepth`: every tree, however far into the fog, stood crisp over it
    // (« This is Edmunds » stills). Without the merges (layer depth not compiled yet, or ablated: edmundsSkip 64), still first.
    if (altKm < 180 && !this.edmundsClouds.ready && !this.edmundsClouds.preparing) void this.edmundsClouds.prepare();
    const cloudsLast = this.layerDepth.ready && !this.layerDepth.skip;
    const drawClouds = () => {
      if (!(altKm < 32 && this.edmundsClouds.ready && this.edmundsWx && !(this.edmundsSkip & 1))) return;
      const camR = unitV([dot3(cam.right, A[0]!), dot3(cam.right, A[1]!), dot3(cam.right, A[2]!)]);
      const camU = unitV([dot3(cam.up, A[0]!), dot3(cam.up, A[1]!), dot3(cam.up, A[2]!)]);
      const camF = unitV([dot3(cam.fwd, A[0]!), dot3(cam.fwd, A[1]!), dot3(cam.fwd, A[2]!)]);
      // Cloud radiance uses un-halved blackbody radiance matching Edmunds' sky
      const Ecl = 10 ** (this.logYOf(Math.round(T / 50) * 50) - this.lastLogY) * nearBody.illum;
      const sunECl = rgb0.map((c) => (c / lum) * Ecl) as Vec3;
      const cView: EdmundsCloudsView = {
        camR,
        camU,
        camF,
        tanH,
        aspect,
        mPerM,
        up: [cb[0] / r, cb[1] / r, cb[2] / r],
        mR,
        camH: r - mR,
        sunDir: sunBody,
        sunE: sunECl,
        pre,
        frame: this.frameStamp,
        drift: this.edmundsWx.drift,
        rain: this.edmundsWx.rain,
        wx: this.edmundsWx.wx,
        detail: cloudStyle(s).detail,
        timeS,
        geysers: this.edmundsProps.nearestGeysers(cb),
      };
      this.edmundsClouds.encode(enc, t.hdr, t.sceneDepth, cView, shown);
      if (this.nearSea?.near && t === this.live) {
        const [x, y, z] = cView.up,
          c = Math.hypot(x, y) || 1;
        this.edmundsClouds.encodeSky(enc, cView, [-y / c, x / c, 0], [(x * z) / c, (y * z) / c, -c], this.frameMs());
      }
    };
    if (!cloudsLast) drawClouds();

    // 2) Prepare Lots 4, 6, 7 & 8 renderers on approach and collect static 3D shadow casters
    if (altKm < EDMUNDS_PROPS_PREPARE_KM && !this.edmundsProps.ready && !this.edmundsProps.preparing) {
      void this.edmundsProps.prepare();
    }
    if (altKm < EDMUNDS_FOREST_PREPARE_KM && !this.edmundsForest.ready && !this.edmundsForest.preparing) {
      void this.edmundsForest.prepare();
    }
    const rCamp = mR + BRANDS_CAMP_H;
    const relB: Vec3 = [BRANDS_CAMP_Q[0] * rCamp - cb[0], BRANDS_CAMP_Q[1] * rCamp - cb[1], BRANDS_CAMP_Q[2] * rCamp - cb[2]];
    const distKm = Math.hypot(...relB) / 1000;
    this.camp.distance(distKm, now);
    if (distKm < CAMP_PREPARE_KM && !this.camp.ready && !this.camp.preparing) void this.camp.prepare();

    const upB: Vec3 = [cb[0] / r, cb[1] / r, cb[2] / r];
    const aglM = Math.max(0, r - mR - edmundsSample(upB, mR, 8).h);
    const propsNear = aglM < 3000 && altKm < EDMUNDS_PROPS_DRAW_KM && this.edmundsProps.ready;
    const casters = [];
    if (propsNear && aglM <= 950) {
      const pm = this.edmundsProps.shadowMesh(cb, mR);
      if (pm) casters.push(pm);
    }
    if (distKm < CAMP_DRAW_KM && this.camp.ready) {
      const cm = this.camp.shadowMesh(mR);
      if (cm) casters.push(cm);
    }
    const terrainShadow =
      this.sunDrawn && this.terrainRaster?.sunDepth
        ? {
            tex: this.terrainRaster.sunDepth,
            r: [this.sunTable[0]!, this.sunTable[1]!, this.sunTable[2]!] as Vec3,
            u: [this.sunTable[4]!, this.sunTable[5]!, this.sunTable[6]!] as Vec3,
            l: [this.sunTable[8]!, this.sunTable[9]!, this.sunTable[10]!] as Vec3,
            H: this.sunTable[3]!,
            D: this.sunTable[11]!,
          }
        : undefined;
    const farForestKm = Math.max(4, Math.min(EDMUNDS_FOREST_DRAW_KM, s.edmundsFarTreeDist));
    const fView: EdmundsForestView | null =
      altKm < farForestKm && this.edmundsForest.ready
        ? {
            camBodyM: cb,
            mR,
            toCam,
            sun: sunCam,
            sunBody,
            dayGate,
            sunE,
            wind: this.edmundsWx?.wind ?? 5.5,
            timeS,
            tanH,
            aspect,
            pre,
            mPerM,
            terrainShadow,
            casters,
            aglM,
            treeDist: s.edmundsTreeDist,
            treeLod: s.edmundsTreeLod,
            farTreeDistKm: s.edmundsFarTreeDist,
            treeDensity: s.edmundsTreeDensity,
          }
        : null;

    // 3) Unified 2048x2048 Edmunds object shadow map + fullscreen PCF ground shadows (drawn BEFORE props, trees & camp)
    this.edmundsForest.skip = (this.edmundsSkip >> 3) & 3;
    if (fView && !(this.edmundsSkip & 2)) this.edmundsForest.encodeShadows(enc, t.hdr, t.sceneDepth, fView, shown);

    // 4) Lots 7 & 8: Sculpted stone arches, spires, geothermal pools, basalt columns, crystals, Wolf's site, stations, rovers & wildlife
    if (propsNear && !(this.edmundsSkip & 4)) {
      const pView: EdmundsPropsView = {
        camBodyM: cb,
        mR,
        toCam,
        sun: sunCam,
        sunRadius: 0.005,
        sunE,
        timeS,
        tanH,
        aspect,
        pre,
        mPerM,
      };
      const pd = this.edmundsProps.encode(enc, t.hdr, t.sceneDepth, pView, shown);
      if (pd) this.layerDepth.mergeBox(enc, 0, t.sceneDepth, t.hdr.width, t.hdr.height, pd.tex, pd.x, pd.y, mPerM);
    }

    // 5) Lot 6: AAA volumetric 3D K2 forests (0 -> 580 m) + horizon-to-horizon billboards (430 m -> 18 km)
    //    + dynamic GPU birds & atmospheric particles (writing temporal-history rejection into `motion` only when drawn)
    if (fView) {
      const mot = motionNow && aglM <= 950 ? motionNow() : null;
      if (mot) this.craftMotionOn = true;
      const fd = this.edmundsForest.encodeTrees(enc, t.hdr, t.sceneDepth, fView, shown, mot);
      if (fd) this.layerDepth.mergeLog(enc, 1, t.sceneDepth, fd, mPerM, tanH * aspect, tanH, FOREST_DEPTH_NEAR, FOREST_DEPTH_FAR);
    }

    // 6) Lot 4: Brand's Camp 3D outpost at (-4° S, 123° E)
    if (distKm < CAMP_DRAW_KM && this.camp.ready && !(this.edmundsSkip & 32)) {
      const upB = BRANDS_CAMP_Q;
      const eastB = unitV([-upB[1], upB[0], 0]);
      const southB = unitV([
        eastB[1] * upB[2] - eastB[2] * upB[1],
        eastB[2] * upB[0] - eastB[0] * upB[2],
        eastB[0] * upB[1] - eastB[1] * upB[0],
      ]);
      const axes: [Vec3, Vec3, Vec3] = [unitV(toCam(eastB)), unitV(toCam(upB)), unitV(toCam(southB))];
      const campView: CampView = {
        rel: toCam(relB),
        axes,
        sun: sunCam,
        sunRadius: 0.005,
        sunE,
        timeS,
        tanH,
        aspect,
        pre,
        mPerM,
      };
      this.camp.encode(enc, t.hdr, t.sceneDepth, campView, shown);
      const cd = this.camp.depthTexture();
      if (cd) this.layerDepth.mergeBox(enc, 2, t.sceneDepth, t.hdr.width, t.hdr.height, cd, this.camp.rect[0], this.camp.rect[1], mPerM);
    }

    // 7) the clouds, the fog and the rain over every layer (step 1)
    if (cloudsLast) drawClouds();
  }

  /**
   * How far the Ranger's light probe's view moved since the last frame [rad]. Its axes do not turn
   * with the camera: only the camera's travel moves what it sees — the parallax of the bodies large
   * or bright enough to light the ship (and of the hole, of the mouth), the aberration of its changing
   * velocity, the ZAMO's axes turning as it goes round the hole. Infinity: a jump (the other side,
   * the sky's brightness changed).
   */
  private probeDrift(
    s: Settings,
    cam: CameraFrame,
    bodies: GpuBody[],
    origin: Vec3,
    m: ReturnType<typeof mouth>,
    time: number,
    sky: number,
  ) {
    const texel = Math.PI / ENV_H;
    const things = new Map<string, Vec3>();
    const add = (id: string, v: Vec3, radius: number, star: boolean) => {
      const d = Math.hypot(v[0], v[1], v[2]);
      if (d > 0 && (star || radius / d > 0.25 * texel)) things.set(id, [v[0] / d, v[1] / d, v[2] / d]);
    };
    const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const list = bodies.slice(0, MAX_BODIES);
    const start = ourStart(list);
    const side = cam.region === "hole" ? "hole" : cam.ell < 0 ? "ours" : "theirs";
    let er: Vec3 = [0, 0, 0];
    if (side === "ours") {
      list.forEach((b, k) => k >= start && add(b.id, sub(b.pos, origin), b.radius, b.kind === BODY_STAR));
    } else {
      const st = Math.sin(cam.theta);
      const X: Vec3 =
        side === "hole" ? [cam.r * st * Math.cos(cam.phi), cam.r * st * Math.sin(cam.phi), cam.r * Math.cos(cam.theta)] : (m.C as Vec3);
      if (side === "hole") er = [st * Math.cos(cam.phi), st * Math.sin(cam.phi), Math.cos(cam.theta)];
      add("hole", [-X[0], -X[1], -X[2]], Math.max(s.disk ? s.diskOuter : 0, 3), false);
      list.forEach((b, k) => k < start && add(b.id, sub(bodyPlace(list, k), X), b.radius, b.kind === BODY_STAR));
      if (s.wormhole && side === "hole") add("mouth", sub(m.C as Vec3, X), m.w.rho, false);
    }
    // (in the throat's region: the mouth around the camera)
    if (s.wormhole && side !== "hole")
      add("mouth", [-cam.n[0], -cam.n[1], -cam.n[2]], m.w.rho / Math.max(radius(m.w, cam.ell)[0], m.w.rho), false);
    const prev = this.probeSeen;
    this.probeSeen = { side, things, beta: [...cam.beta], er, time, sky };
    if (!prev || prev.side !== side) return Infinity;
    // (the sky's brightness follows the auto exposure: what the probe holds of it is then stale — by
    // half a stop or more, written over in 4 frames; less, its running mean shortened to a few frames)
    const skyStops = Math.abs(Math.log2(sky / prev.sky));
    if (skyStops > 0.5) this.envSpread = 4;
    // (the Sun moved over a quarter of a degree since the probe was last written over whole — the clock set, scrubbed, a jump of minutes —: written over
    // again. A 5-minute jump moves it 1.25°: under the reset's 0.1 rad, one frame's short window, then the slow running mean — up to 512
    // frames, a sixteenth of the texels every 4th — kept the sky of before for minutes: at sunset the craft's sky light 1.2 to 3 times the
    // ground's (PLAN-J3 J3-1, the coherence probe, 14 Nov 2026))
    const angle = (a: Vec3, b: Vec3) => 2 * Math.asin(Math.min(1, 0.5 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])));
    // (the Sun's direction on the near body's axes — what sets its height there: the body's turn sets the sunset, not the Sun's
    // inertial direction, which the things above follow —; else the inertial one)
    const n = this.lastNear;
    const sun: Vec3 | undefined = n
      ? (n.axes.map((a) => a[0] * n.light[0] + a[1] * n.light[1] + a[2] * n.light[2]) as Vec3)
      : things.get("sun");
    if (sun && this.probeSunJump) {
      const at = this.probeSunAt;
      // (a quarter of a degree: near the horizon the sky's light changes a lot for less than a texel — 1.25° moved, every other 5-minute
      // jump missed at a texel's threshold, 14 Nov; at the real clock a minute of the game, four probe frames more)
      if (!at || angle(sun, at) > PROBE_SUN_JUMP || this.envReset) {
        if (at && !this.envReset) this.envSpread = 4;
        this.probeSunAt = sun;
      }
    }
    const skyMoved = skyStops > 0.01 ? texel : 0;
    // the probe's axes turning: the ZAMO's around the hole, the throat's with the orbiting mouth
    const turn = side === "hole" ? angle(er, prev.er) : side === "theirs" ? Math.abs(m.omega * (time - prev.time)) : 0;
    let moved = Math.hypot(cam.beta[0] - prev.beta[0], cam.beta[1] - prev.beta[1], cam.beta[2] - prev.beta[2]);
    for (const [id, d] of things) {
      const p = prev.things.get(id);
      if (p) moved = Math.max(moved, angle(d, p));
    }
    return Math.max(turn + moved, skyMoved);
  }

  /** The Ranger is drawn (its mesh loaded). */
  get shipReady() {
    return this.ship.ready;
  }

  /** The light the Ranger's probe holds now: the luminance of its harmonics' L0 (read back). */
  async readShipLight(): Promise<number> {
    const st = this.device.createBuffer({ size: 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(this.ship.shBuf, 0, st, 0, 16);
    this.device.queue.submit([enc.finish()]);
    await st.mapAsync(GPUMapMode.READ);
    const f = new Float32Array(st.getMappedRange().slice(0));
    st.unmap();
    st.destroy();
    return 0.2126 * f[0]! + 0.7152 * f[1]! + 0.0722 * f[2]!;
  }

  /** The craft's key light now (ship.wgsl shOut[10..11], trace.wgsl keyLight): its direction on the probe's axes, the disc's angular
   *  radius [rad], its irradiance's luminance and on (0/1) — read back (PLAN-J3 J3-1: the craft lit by the ground's Sun); `air`, its
   *  probe on the Earth (the key's air two ways at the camera — envBuf after the key —): `march` the transmittance along its ray
   *  (earthLookNoGround: the one lighting the craft), `table` the ground's (sunThrough), their luminances; `cloud` the clouds' share
   *  (−1 none read), `h` the camera's air height [m]; `skyGround` / `skyCraft` (`skyGroundTaken`: what the ground takes — that or the night's floor, liteSky) the sky's light on a level surface at the camera, the
   *  ground's clear sky (skyIrradiance) and the craft's probe (its harmonics: clouds and all), luminances (−1 none); null off the Earth or
   *  without air (the key's last value kept there) */
  async readShipKey(): Promise<{
    dir: Vec3;
    rs: number;
    e: number;
    on: boolean;
    air: { march: number; table: number; cloud: number; h: number; skyGround: number; skyGroundTaken: number; skyCraft: number } | null;
  }> {
    const st = this.device.createBuffer({ size: 96, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(this.ship.shBuf, 160, st, 0, 32);
    enc.copyBufferToBuffer(this.ship.envBuf, (ENV_W * ENV_H + 2) * 16, st, 32, 64);
    this.device.queue.submit([enc.finish()]);
    await st.mapAsync(GPUMapMode.READ);
    const f = new Float32Array(st.getMappedRange().slice(0));
    st.unmap();
    st.destroy();
    const lum = (o: number) => 0.2126 * f[o]! + 0.7152 * f[o + 1]! + 0.0722 * f[o + 2]!;
    const sky = (o: number) => (f[o]! < 0 ? -1 : lum(o));
    const air =
      f[15]! < 0
        ? null
        : {
            march: lum(8),
            table: lum(12),
            cloud: f[11]!,
            h: f[15]!,
            skyGround: sky(16),
            skyGroundTaken: f[16]! < 0 ? -1 : f[19]!,
            skyCraft: sky(20),
          };
    return { dir: [f[0]!, f[1]!, f[2]!], rs: f[3]!, e: lum(4), on: f[7]! > 0.5, air };
  }

  /** (PLAN-J3 J3-1) The sky's light on a level surface at the camera from the craft's probe, three ways: `exact` its texels integrated
   *  over the hemisphere above (cos θ dω — the probe whole read back, 512 KB), `sh` its harmonics' (as the craft reads it), `ground` the
   *  ground's clear sky (skyIrradiance); luminances. null off the Earth or before the probe wrote its up */
  async readShipSky(): Promise<{
    exact: number;
    sh: number;
    ground: number;
    groundTaken: number;
    groundFloor: number;
    sceneryAtCraft: [number, number];
    shCpu: number;
    shHann: number;
    shLanczos: number;
    shBand4: number;
    bandsProbe: number[];
    bandsGround: number[];
    gridE: number;
    shE0: number;
  } | null> {
    const n = ENV_W * ENV_H;
    const size = (n + 9) * 16;
    const st = this.device.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(this.ship.envBuf, 0, st, 0, size);
    this.device.queue.submit([enc.finish()]);
    await st.mapAsync(GPUMapMode.READ);
    const f = new Float32Array(st.getMappedRange().slice(0));
    st.unmap();
    st.destroy();
    const lum = (o: number) => 0.2126 * f[o]! + 0.7152 * f[o + 1]! + 0.0722 * f[o + 2]!;
    const u = (n + 6) * 4;
    if (!(f[u + 3]! > 0)) return null;
    const up = [f[u]!, f[u + 1]!, f[u + 2]!];
    // (the texels' directions as trace.wgsl env draws them — their centres: θ from the probe's y, φ about it)
    let e = 0;
    const dth = Math.PI / ENV_H;
    const dph = (2 * Math.PI) / ENV_W;
    // (and the same texels projected on the nine harmonics — the shader's basis, trace.wgsl shIrradiance —: their irradiance at up plain,
    // with a Hann window — 0.75, 0.25 on the bands 1, 2 — and a Lanczos one — 0.827, 0.413 —, the ringing the windows take off; plain, it
    // checks this projection against the GPU's harmonics (sh))
    const basis = (d: number[]) => {
      const [x, y, z] = d as [number, number, number];
      return [
        0.282095,
        0.488603 * y,
        0.488603 * z,
        0.488603 * x,
        1.092548 * x * y,
        1.092548 * y * z,
        0.315392 * (3 * z * z - 1),
        1.092548 * x * z,
        0.546274 * (x * x - y * y),
      ];
    };
    const coef = new Float64Array(9);
    // (band 4 — the clamped cosine's next band, A₄ = −π/24; band 3's is zero —: 9 more, the real harmonics' usual constants)
    const basis4 = (d: number[]) => {
      const [x, y, z] = d as [number, number, number];
      const z2 = z * z;
      return [
        2.503343 * x * y * (x * x - y * y),
        -1.770131 * y * z * (3 * x * x - y * y),
        0.946175 * x * y * (7 * z2 - 1),
        -0.669047 * y * z * (7 * z2 - 3),
        0.105786 * (35 * z2 * z2 - 30 * z2 + 3),
        -0.669047 * x * z * (7 * z2 - 3),
        0.473087 * (x * x - y * y) * (7 * z2 - 1),
        -1.770131 * x * z * (x * x - 3 * y * y),
        0.625836 * (x * x * (x * x - 3 * y * y) - y * y * (3 * x * x - y * y)),
      ];
    };
    const coef4 = new Float64Array(9);
    const bandSum = [0, 0, 0, 0];
    const bandW = [0, 0, 0, 0];
    for (let y = 0; y < ENV_H; y++) {
      const th = (y + 0.5) * dth;
      const st2 = Math.sin(th);
      const ct = Math.cos(th);
      for (let x = 0; x < ENV_W; x++) {
        const ph = ((x + 0.5) / ENV_W - 0.5) * 2 * Math.PI;
        const d = [st2 * Math.sin(ph), ct, st2 * Math.cos(ph)];
        const L = lum((y * ENV_W + x) * 4);
        const c = d[0]! * up[0]! + d[1]! * up[1]! + d[2]! * up[2]!;
        if (c > 0) e += L * c * st2;
        // (the probe's radiance in the ground grid's elevation bands — skyAmbient's 8 × 8 grid: sin(elevation) = ((j + ½)/8)², rows 1, 3, 5, 7)
        for (let b = 0; b < 4; b++) {
          const zj = ((2 * b + 1 + 0.5) / 8) ** 2;
          if (Math.abs(c - zj) < 0.03) {
            bandSum[b] = bandSum[b]! + L * st2;
            bandW[b] = bandW[b]! + st2;
          }
        }
        const b = basis(d);
        for (let k = 0; k < 9; k++) coef[k] = coef[k]! + L * b[k]! * st2;
        const b4 = basis4(d);
        for (let k = 0; k < 9; k++) coef4[k] = coef4[k]! + L * b4[k]! * st2;
      }
    }
    for (let k = 0; k < 9; k++) {
      coef[k] = coef[k]! * dth * dph;
      coef4[k] = coef4[k]! * dth * dph;
    }
    const A = [Math.PI, 2.094395, 2.094395, 2.094395, 0.785398, 0.785398, 0.785398, 0.785398, 0.785398];
    const band = [0, 1, 1, 1, 2, 2, 2, 2, 2];
    const bu = basis(up);
    const irr = (w1: number, w2: number) =>
      Math.max(
        0,
        coef.reduce((t, c, k) => t + A[k]! * [1, w1, w2][band[k]!]! * c * bu[k]!, 0),
      );
    return {
      exact: e * dth * dph,
      sh: lum((n + 5) * 4),
      ground: lum((n + 4) * 4),
      // (what the ground takes of its sky — the clear sky carried, or the night's floor, the greater: trace.wgsl liteSky —, its luminance)
      groundTaken: f[(n + 4) * 4 + 3]!,
      // (the night's floor alone — the twilight reference or the night's —, its luminance: which of the two the ground took)
      groundFloor: f[(n + 5) * 4 + 3]!,
      // (the scenery's shadow at the craft as its key light reads it — trees', buildings' (0 shadowed … 1 lit), −1 off the map; PLAN-J3 §8
      // question 3 — keyLight applies it)
      sceneryAtCraft: [f[(n + 8) * 4 + 1]!, f[(n + 8) * 4 + 2]!] as [number, number],
      shCpu: irr(1, 1),
      shHann: irr(0.75, 0.25),
      shLanczos: irr(0.827, 0.413),
      shBand4: Math.max(0, irr(1, 1) + (-Math.PI / 24) * coef4.reduce((t, c, k) => t + c * basis4(up)[k]!, 0)),
      ...(await this.skyBands(bandSum.map((x, b) => (bandW[b]! > 0 ? x / bandW[b]! : -1)))),
    };
  }
  /** (PLAN-J3 J3-1, the coherence probe) the ground's clear sky beside the craft's probe, radiance by radiance: skyAmbient's 8 × 8 grid at
   *  the sea's level (TABLE_SKY + 40…) — its rows 1, 3, 5, 7 averaged over the azimuths (`bandsGround`) beside the probe's texels in the
   *  same elevation bands (`bandsProbe`, given) —, the grid's own irradiance on a level surface, integrated without harmonics (`gridE`),
   *  and the harmonics' at the sea's level (`shE0`); luminances, the scene's units */
  private async skyBands(bandsProbe: number[]) {
    const f = await this.skyTable();
    const lum = (o: number) => 0.2126 * f[o]! + 0.7152 * f[o + 1]! + 0.0722 * f[o + 2]!;
    const g = 40 * 4;
    const bandsGround = [1, 3, 5, 7].map((j) => {
      let t = 0;
      for (let i = 0; i < 8; i++) t += lum(g + (j * 8 + i) * 4);
      return t / 8;
    });
    // (the grid's rows: sin(elevation) = s², s = (j + ½)/8 — dω = 2s ds dφ, ds = 1/8, dφ = 2π/8)
    let gridE = 0;
    for (let j = 0; j < 8; j++) {
      const sj = (j + 0.5) / 8;
      for (let i = 0; i < 8; i++) gridE += lum(g + (j * 8 + i) * 4) * sj * sj * 2 * sj * (1 / 8) * ((2 * Math.PI) / 8);
    }
    // (the harmonics at the lowest level towards up: the three a vertical normal reads — skyIrradianceSeaUp)
    const c = (k: number) => lum((4 + k) * 4);
    const shE0 = Math.max(0, Math.PI * 0.282095 * c(0) + 2.0943951 * 0.488603 * c(2) + 0.7853982 * 0.630784 * c(6));
    return { bandsProbe, bandsGround, gridE, shE0 };
  }

  /** (PROBLEMES, the sea at dusk) the sky the sea mirrors as the tracer reads it — the FFT array's sky layer (sea/fft-gpu.ts SKY_LAYER 16,
   *  takeSky: the probe's GGX levels in its top half), level 0, 256 × 256 —, read back: r, g, b per texel (half floats unpacked); null
   *  without the sea FFT */
  async readSeaSky(): Promise<{ w: number; h: number; rgb: number[] } | null> {
    const fft = this.seaFft;
    if (!fft) return null;
    const N = fft.texture.width;
    const bytesPerRow = N * 8;
    const st = this.device.createBuffer({ size: bytesPerRow * N, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: fft.texture, mipLevel: 0, origin: [0, 0, 16] }, { buffer: st, bytesPerRow }, [N, N, 1]);
    this.device.queue.submit([enc.finish()]);
    await st.mapAsync(GPUMapMode.READ);
    const h = new Uint16Array(st.getMappedRange().slice(0));
    st.unmap();
    st.destroy();
    const half = (u: number) => {
      const e = (u >> 10) & 31,
        m = u & 1023,
        sg = u >> 15 ? -1 : 1;
      return e === 0 ? sg * 2 ** -14 * (m / 1024) : e === 31 ? Number.NaN : sg * 2 ** (e - 15) * (1 + m / 1024);
    };
    const rgb: number[] = [];
    for (let i = 0; i < N * N; i++) rgb.push(half(h[4 * i]!), half(h[4 * i + 1]!), half(h[4 * i + 2]!));
    return { w: N, h: N, rgb };
  }

  /** (PROBLEMES, the sea at dusk) the craft's light probe as it stands — 256 × 128 texels, rgb radiance on the probe's axes (row 0 its
   *  zenith, the equirectangular mapping of trace.wgsl env) —, read back for a look: Float32Array of r, g, b per texel */
  async readShipProbe(): Promise<{ w: number; h: number; rgb: number[] }> {
    const n = ENV_W * ENV_H;
    const st = this.device.createBuffer({ size: n * 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(this.ship.envBuf, 0, st, 0, n * 16);
    this.device.queue.submit([enc.finish()]);
    await st.mapAsync(GPUMapMode.READ);
    const f = new Float32Array(st.getMappedRange().slice(0));
    st.unmap();
    st.destroy();
    const rgb: number[] = [];
    for (let i = 0; i < n; i++) rgb.push(f[i * 4]!, f[i * 4 + 1]!, f[i * 4 + 2]!);
    return { w: ENV_W, h: ENV_H, rgb };
  }

  /** Exposure in use [EV]: the setting, plus the meter's with auto exposure. */
  ev(s: Settings) {
    // (Q6-ISS ISS5: a live stream's camera holding its own exposure — Sen's: the day's, its night black —, unless measured Neutral)
    const fixed = this.issViewNow && s.lookProfile !== "neutral" ? issCamera(this.issViewNow).response?.fixedEV : undefined;
    if (fixed !== undefined) return s.exposure + fixed;
    return s.exposure + (s.autoExposure ? this.autoEVDrawn : 0);
  }

  /** the meter's last reading [EV]: where the auto exposure is going */
  private meterTarget = NaN;
  /** The auto exposure come to the meter's reading (within a tenth of a stop) — a multiple exposure's frame waits for it. */
  get meterSettled() {
    return Number.isFinite(this.meterTarget) && Math.abs(this.meterTarget - this.autoEVDrawn) < 0.1;
  }

  /**
   * The auto exposure brought to the meter's last reading at once (false: no reading yet) — a still scene holds its exposure
   * within a stop of the reading (meter: a new image only for a real change), so one still loading kept the exposure of its
   * first frames: the tests' captures of a frozen view wait on this (tests/e2e/lib/app.ts exposureSettled; T8e: a side 6 %
   * darker for it alone).
   */
  settleExposure(): boolean {
    if (!Number.isFinite(this.meterTarget)) return false;
    if (Math.abs(this.meterTarget - this.autoEVDrawn) > 0.005) {
      this.autoEV = this.autoEVDrawn = this.meterTarget;
      this.autoEVSet = true;
      this.evRedraw = true;
      this.onAssets?.();
    }
    return true;
  }
  /** the meter's last reading less the exposure drawn [EV] (NaN: no reading yet) */
  get exposureGap() {
    return this.meterTarget - this.autoEVDrawn;
  }

  /** The auto exposure's value in use [EV] — a take keeps it, a video sets it back frame by frame. */
  get autoExposureEV() {
    return this.autoEVDrawn;
  }
  set autoExposureEV(ev: number) {
    this.autoEV = this.autoEVDrawn = ev;
    this.autoEVSet = true;
  }

  /** The predicted path drawn now (setCameraPath's), for a take. */
  get cameraPath() {
    return this.pathKey;
  }

  /**
   * The meter opening for an eclipsed Moon in the frame (PLAN-CIEL C6), as a camera's would: the light it
   * reads lowered by the Moon's own dimming (a ten-thousandth at the totality's heart) — the brightest
   * pixels (the Moon) then hold it back; the sky, drawn at its own scale under the auto exposure, unchanged.
   */
  private eclipsedMoonMeter(s: Settings, cam: CameraFrame, bodies: GpuBody[], aspect: number): number {
    if (this.moonLight >= 0.5) return 1;
    const X = homePosition(s);
    const moon = bodies.find((b) => b.id === "moon");
    if (!X || !moon) return 1;
    const v: Vec3 = [moon.pos[0] - X[0], moon.pos[1] - X[1], moon.pos[2] - X[2]];
    const l = Math.hypot(...v);
    const f = lookOf(s, cam, [v[0] / l, v[1] / l, v[2] / l]);
    const half = Math.atan(Math.tan((s.fov * Math.PI) / 360) * Math.hypot(1, aspect));
    const c = f[0] * cam.fwd[0] + f[1] * cam.fwd[1] + f[2] * cam.fwd[2];
    return c > Math.cos(half) ? Math.max(this.moonLight, 2e-4) : 1;
  }

  /** The sky's brightness factor: the (artistic) sky kept as it looks on screen at the exposure — the meter's, or the one set by
   *  hand (an exposure the same image whichever set it: a daylight exposure set by hand, 15–17 EV, drew the stars 2¹⁵–2¹⁷ times
   *  too bright — white sparkles through a storm's clouds, their (1 − α)³ ≈ 10⁻⁶ not enough; the scenes set by hand at 0 EV,
   *  unchanged) */
  private skyScale(s: Settings) {
    return 2 ** -(s.autoExposure ? this.autoEVDrawn : s.exposure);
  }
  /** (a measure's lever, 15 Dec 2026 — sky-photometry.ts) the sky kept on screen in our universe too, as before: the stars at any
   *  exposure as at the night's, the planets' points at their bare flux, the stars' veil, the regolith's old surge, no earthshine */
  skyPhotometryOff = false;
  /** the sky drawn at its absolute scale this frame (ours, the lever on) */
  skyPhysicalNow = false;
  /** the exposure the sky's absolute scale draws the stars at as they were [EV] (the eye adapted to a dark night) */
  skyAnchorEV = 0;
  /** (a measure's lever) the auto exposure's old pace: opening up as fast as closing, at once past 6 EV */
  skyPaceOff = false;
  /** the meter's light at the night's floor, in its units (sky-photometry.ts SKY_EYE_INCIDENT): the eye's darkest */
  private meterDarkIncident = 0;
  /** metres per M (the home frame's unit), the camera's place at the last reading, a cut (a new scene, a jump) */
  private meterMPerM = 0;
  private meterLastHome: Vec3 | null = null;
  private meterCut = true;

  /**
   * The light falling where the camera is (the disk's units: luminance of a white surface over π,
   * albedo 0.3): the accretion disk seen from here (its face and lensed images, a first estimate —
   * scene-bodies.ts: planetLight) and the stars at their distance.
   */
  private incidentLight(
    s: Settings,
    cam: CameraFrame,
    bodies: GpuBody[],
    origin: Vec3,
    logYRef: number,
    near: ReturnType<typeof localPatch> = null,
    earthSurface: ReturnType<typeof patchGeodetic> | null = null,
  ) {
    const ours = s.wormhole && cam.region === "throat" && cam.ell < 0;
    let E = 0;
    let X: Vec3 | null = null;
    if (!ours) {
      X =
        cam.region === "hole"
          ? [cam.r * Math.sin(cam.theta) * Math.cos(cam.phi), cam.r * Math.sin(cam.theta) * Math.sin(cam.phi), cam.r * Math.cos(cam.theta)]
          : (mouth(s).C as Vec3);
      const r = Math.max(Math.hypot(...X), 2);
      // (near a world the disk lights — Miller, Mann —: the light its probe measured there, the disk as
      // its ground sees it, part of it hidden, not the disk's whole face)
      const nb = near ? bodies[near.index] : undefined;
      if (nb && nb.kind === BODY_PLANET && nb.light < 0 && nb.illum > 0) E += nb.illum;
      else if (s.disk) E += Math.min((0.75 * (Math.max(s.diskOuter, 2) ** 2 - 4)) / (r * r), 1);
    }
    const start = ourStart(bodies);
    bodies.slice(0, MAX_BODIES).forEach((b, k) => {
      if (b.kind !== BODY_STAR) return;
      let d: number;
      if (k >= start) {
        if (!ours) return;
        d = Math.hypot(b.pos[0] - origin[0], b.pos[1] - origin[1], b.pos[2] - origin[2]);
      } else {
        if (ours || !X) return;
        const P = bodyPlace(bodies, k);
        d = Math.hypot(P[0] - X[0], P[1] - X[1], P[2] - X[2]);
      }
      const T = Math.round(b.temperature / 50) * 50;
      E +=
        10 ** (this.logYOf(T) - logYRef) *
        b.brightness *
        (b.radius / Math.max(d, b.radius)) ** 2 *
        this.earthSunlight(bodies, near, earthSurface);
    });
    return 0.3 * E;
  }

  /**
   * Near the Earth (its local patch), the share of the sunlight reaching the camera: through its air,
   * reddened and dimmed low, none in its shadow — a quarter at least (twilight, night: 2
   * stops more; the cities show already, more and the stars fade, the ship's own lights blind).
   */
  /** (NU1, a comparison) the streets' lights left out: the street levels keep VIIRS's light as it is */
  nightRoadsOff = false;
  private earthSunlight(bodies: GpuBody[], near: ReturnType<typeof localPatch>, surface: ReturnType<typeof patchGeodetic> | null) {
    this.spaceDark = 1;
    this.meterHeightM = 0;
    // (Mars in a dust storm — W6 —: the day a third as bright under it; the eye opens to it)
    if (near && bodies[near.index]?.id === "mars") {
      // (in its shadow — its night side, from orbit or on the ground —: the eye adapts to the dark, as at the giants — AM6, its
      // auroras —; by day the dust storm's dimming as before)
      const c = near.centre,
        L = near.light;
      const along = -(c[0] * L[0] + c[1] * L[1] + c[2] * L[2]);
      const perp = Math.hypot(-c[0] - along * L[0], -c[1] - along * L[1], -c[2] - along * L[2]);
      if (along < 0 && perp < 0.99) {
        this.eyeIncident = NIGHT_ILLUMINANCE;
        this.eyeSkyLight = NIGHT_ILLUMINANCE;
        return NIGHT_ILLUMINANCE + EYE_ADAPTATION;
      }
      this.eyeIncident = 1;
      this.eyeSkyLight = 1;
      return 1 - 0.55 * this.marsDustNow;
    }
    // (Venus under its cloud deck — 47 to 70 km, trace.wgsl AIR_SLAB —: ~3.5 % of the sunlight below it, all of it above, its
    // share through the slab between — the eye opens to the Veneras' day)
    if (near && bodies[near.index]?.id === "venus") {
      const h = (near.distance / near.radius - 1) * 6051.8e3;
      return h >= 70e3 ? 1 : 0.035 ** Math.min((70e3 - h) / 23e3, 1);
    }
    // (the giants — AM3–AM4 —: the camera in its shadow, the eye adapts to the dark — its night side, its auroras, its lightning —;
    // the light falling there the night's floor, over the sunlight at Jupiter; the shadow's edge over 2 % of its radius)
    const gid = near ? bodies[near.index]?.id : undefined;
    // (Saturn too since 13 Nov 2026: adapted to its shadow, the tracer's faint wrong light showed there — blocky crescents all over,
    // holes in the disc, 6 Nov —; looked at again after the giants' level sign and the probe's half floats were fixed: PROBLEMES)
    if (near && (gid === "jupiter" || gid === "saturn" || gid === "uranus" || gid === "neptune")) {
      const c = near.centre,
        L = near.light;
      const along = -(c[0] * L[0] + c[1] * L[1] + c[2] * L[2]);
      const perp = Math.hypot(-c[0] - along * L[0], -c[1] - along * L[1], -c[2] - along * L[2]);
      const lit = along >= 0 ? 1 : Math.min(Math.max((perp - 0.99) / 0.02, 0), 1);
      const I = lit + NIGHT_ILLUMINANCE;
      this.eyeIncident = I;
      this.eyeSkyLight = I;
      return lit >= 1 ? 1 : I + EYE_ADAPTATION;
    }
    if (!near || bodies[near.index]?.id !== "earth") {
      this.eyeIncident = 1;
      this.eyeSkyLight = 1;
      return 1;
    }
    const place = surface ?? patchGeodetic(near, WGS84_F);
    const mu = place.up.reduce((v, n, i) => v + n * near.light[i]!, 0);
    // (NU1: at dusk and at night round the camera — the Sun under 6° there —, the street levels' imagery with their streets'
    // lights: OpenFreeMap's vector tiles asked then only)
    this.earthTiles.setNightRoads(mu < 0.1045 && !this.nightRoadsOff);
    // (and an eclipse: the Sun's disk the Moon leaves — the totality's twilight, ten stops down)
    const home = this.meterHome;
    const ecl = home ? sunShare(home, this.meterTime) : 1;
    // (the calibrated night — Q2: the light falling here over the full sunlight's — the Sun through the air, the twilight's
    // sky, the Moon by its phase and height, the night sky's floor —, and the eye's adaptation to it: I/(I + I_eye), its
    // exposure 1/(I + I_eye) — a day's as before; a full Moon's ground ~4 stops under a day's grey, silvery; a moonless night's
    // ~8, black, the cities bright over it; the same at every height: from orbit's night side as from below)
    const sun = sunThroughY(Math.max(place.h * EARTH_RM, 0), mu) * Math.max(ecl, 0.002);
    const sky = twilightIlluminance((Math.asin(Math.max(-1, Math.min(1, mu))) * 180) / Math.PI) * Math.max(ecl, 0.002);
    const md = this.moonDirEarth;
    const mz = md ? md[0] * place.normal[0] + md[1] * place.normal[1] + md[2] * place.normal[2] : -1;
    const moonI = MOON_ILLUMINANCE * this.moonLitShare ** 1.5 * Math.max(mz, 0);
    // (NU5: a town's own light — its lamps, its lit windows — round the camera, out to twice its height: what an eye, a camera
    // in a lit city adapts to — the stars drowned, the facades not burnt white. The towers of Manhattan stood blown white under
    // the eye's gain for a moonless countryside — Sam, 6 Nov 2026)
    const hM = Math.max(place.h * EARTH_RM, 0);
    const city = CITY_ADAPTATION * this.earthTiles.cityLampAt(place.lat, place.lon, Math.min(Math.max(2 * hM, 3000), 30000));
    this.cityLight = city;

    const I = (Math.max(sun, sky) + moonI + NIGHT_ILLUMINANCE) * this.wxLight + city;
    this.eyeIncident = I;
    this.eyeSkyLight = (Math.max(sun, sky) + NIGHT_ILLUMINANCE) * this.wxLight;
    // (15 Dec 2026: above the air, out of the Earth's shadow — its sunlight on the camera, the ground under it at night —, how far
    // the meter may open towards the shadow's exposure if the image is dark: space-eye.ts; the night side's cities were black
    // from ~1 000 km over a ground with the Sun 30° under its horizon)
    this.spaceDark = spaceDarkRatio(hM, I + EYE_ADAPTATION, (moonI + NIGHT_ILLUMINANCE) * this.wxLight + city + EYE_ADAPTATION);
    this.meterHeightM = hM;
    // (a launch in view: its flames' light, over the full sunlight's — src/launch/fx.ts flameExposure)
    return I + this.launchFire / 1e5 + EYE_ADAPTATION;
  }
  /** the light falling at the camera over the full sunlight's (earthSunlight; 1 away from the Earth): the eye's Purkinje shift */
  private eyeIncident = 1;
  /** (NU5) of it, the town's own light round the camera (0 away from a lit town) */
  cityLight = 0;
  /** (space-eye.ts) how far the meter may open over the incident exposure, the image dark: the light at the camera over the
   *  shadow's there — above the air, sunlit —; 1 elsewhere */
  private spaceDark = 1;
  /** (space-eye.ts rimCap) the camera's height over the Earth the meter reads at [m] (0: not near the Earth) */
  private meterHeightM = 0;
  /** (__bh) the last meter reading's space raise [×] (1: none) — what spaceRaise gave over the incident meter */
  spaceRaiseNow = 1;
  /** (__bh) the last meter reading's rim cap weight (space-eye.ts rimWeight; 0: none) */
  rimWeightNow = 0;
  /** (a measure's lever — the A/B of night-lights-space.e2e) the space eye left out — its raise and its rim's cap (space-eye.ts):
   *  the meter as before 15 Dec 2026 */
  spaceEyeOff = false;
  /** the same without the Moon: the light the sky is drawn by (its twilight, the night's floor — the moonlit sky stays dark), what
   *  the eye looking at the auroras adapts to (AM2) */
  private eyeSkyLight = 1;
  /** the Moon on the Earth's axes and its lit share (the shader's earth3), for the meter's night */
  private moonDirEarth: [number, number, number] | null = null;
  private moonLitShare = 0;
  /** the share of the daylight the weather's decks and fog let down to the camera (weatherParams; 1: none) */
  private wxLight = 1;
  /** where the meter reads the light (home frame) and when */
  private meterHome: Vec3 | null = null;
  private meterTime = 0;

  /**
   * The meter's reading: exposure for the light falling here (a white surface in it well exposed),
   * held back when the scene's brightest 0.5 % (brighter than any sky) would burn out; eased.
   */
  private readMeter(h: Uint32Array) {
    let total = 0;
    for (const c of h) total += c;
    if (!total) return;
    const Lof = (b: number) => 2 ** ((b + 0.5) / 1.5 - 48) / this.meterPre;
    // (a quantile within its bin — its share of the bin's count, the bin's top down: the bins are 0.67 EV
    // wide, a quantile falling now in one, now in the next, jumped the exposure by that much, to and fro)
    const within = (b: number, before: number, need: number) =>
      2 ** ((b + 1 - (need - before) / Math.max(h[b]!, 1)) / 1.5 - 48) / this.meterPre;
    let acc = 0,
      Lhi = 0;
    // (the sky's brightest, as the exposure the light falling here asks for would draw it — not the
    // exposure in use: the sky's scale follows it, and a haze at that threshold made the meter swing
    // 0.3 EV from one reading to the next, the image pumping)
    const evRef = this.meterIncident > 0 ? Math.min(Math.max(Math.log2(0.4 / this.meterIncident), -6), 32) : this.meterEVUsed;
    // (the sky at its absolute scale — ours —: its threshold the same at any exposure)
    const skyRef = this.meterSkyPhysicalUsed ? this.meterSkyUsed : this.meterSkyUsed * 2 ** (this.meterEVUsed - evRef);
    for (let b = 127; b >= 1; b--) {
      if (Lof(b) < skyRef) break;
      const before = acc;
      acc += h[b]!;
      if (acc >= 0.005 * total) {
        Lhi = within(b, before, 0.005 * total);
        break;
      }
    }
    let m = this.meterIncident > 0 ? 0.4 / this.meterIncident : 2 ** this.autoEV;
    // (15 Dec 2026 — space-eye.ts: above the air and sunlit over the night side, the eye adapts to what it sees — the meter opens
    // to the shadow's exposure when nothing sunlit fills the image's brightest 2 % (under SPACE_DARK_LO as the incident meter draws
    // it): the night side alone shows its cities as from inside the shadow, the day side in view holds the exposure as before; the
    // night's rules below then as in the shadow)
    const mInc = m;
    if (this.meterInAir && !this.meterSpotUsed && this.meterIncident > 0 && this.spaceDark > 1 && !this.spaceEyeOff) {
      let a = 0,
        lit2 = 0;
      for (let b = 127; b >= 1; b--) {
        const before = a;
        a += h[b]!;
        if (a >= 0.02 * total) {
          lit2 = within(b, before, 0.02 * total);
          break;
        }
      }
      m = spaceRaise(mInc, this.spaceDark, lit2 * this.meterGain);
    } else if (!this.meterInAir && this.skyPhysicalNow && !this.meterSpotUsed && this.meterIncident > 0 && !this.spaceEyeOff) {
      // (15 Dec 2026 — sky-photometry.ts: anywhere else in our universe, away from the Earth's air — the Moon's orbit and ground, the
      // planets' space — the same eye: nothing sunlit in the image's brightest SPACE_LIT_SHARE — a sunlit body a few of the meter's
      // cells, the Earth seen from the Moon; the Sun's disc —, the exposure opens to the night's: the stars, the Moon's earthlit
      // night. A sunlit ground in view holds the incident meter's, as the Apollo photographs: no stars)
      const ratio = this.meterIncident / Math.max(this.meterDarkIncident, 1e-30);
      if (ratio > 1) {
        const quantile = (q: number) => {
          let a = 0;
          for (let b = 127; b >= 1; b--) {
            const before = a;
            a += h[b]!;
            if (a >= q * total) return within(b, before, q * total);
          }
          return 0;
        };
        m = spaceRaise(mInc, ratio, quantile(SPACE_LIT_SHARE) * this.meterGain);
        // (opened: the earthlit ground — its brightest 5 % — under 0.6, as the night's rule in the air; never under the incident's)
        const l5 = m > mInc ? quantile(0.05) : 0;
        if (l5 > 0) m = Math.max(mInc, Math.min(m, 0.6 / (this.meterGain * l5)));
      }
    }
    // (a craft in the Sun, seen from outside: exposed for it, the stars left out — space-eye.ts craftHold; `mInc` the incident meter's)
    if (m > mInc) m = craftHold(m, mInc, craftShare(this.ship.outsideR));
    this.spaceRaiseNow = m / mInc;
    const darkEye = this.eyeIncident < 3e-5 || this.spaceRaiseNow > 8;
    // (the Camera profile — Q6 I6, decision 32 (2): the exposure breathing, the incident meter still its base —: a camera's
    // own meter mixed in by a third — the image's median to a mid grey —, at most 1.5 EV away: ±0.5 EV, the view towards the
    // bright sky a little darker, towards the ground a little brighter; by day in the Earth's air only, never the spot's)
    if (this.lookCamera && this.meterInAir && !this.meterSpotUsed && this.meterIncident > 0 && this.eyeIncident > 3e-5 && !darkEye) {
      let a = 0;
      for (let b = 127; b >= 1; b--) {
        const before = a;
        a += h[b]!;
        if (a >= 0.5 * total) {
          const med = within(b, before, 0.5 * total);
          if (med > 0) {
            const k = Math.min(Math.max(Math.log2(0.18 / (this.meterGain * med) / m), -1.5), 1.5);
            m *= 2 ** (k / 3);
          }
          break;
        }
      }
    }
    // (a launch in view: its flame is let burn, as on any film of one — the exposure stays the scene's, its light in it already: by day held
    // to two thirds of a stop under it, by night to five: the pad's own lamps are in it — launch/fx.ts flameGive)
    const flameFloor = this.launchFire > 0 && !this.meterSpotUsed ? m / flameGive(darkEye ? 0 : this.eyeIncident) : 0;
    if (Lhi > 0) m = Math.min(m, 6 / Lhi);
    // (the telescope's spot: the target's disc alone — its brightest part put just under white, the sky behind it
    // kept dark: a faint galaxy, the wormhole's mouth and the other universe in it drawn bright, the Moon not burnt.
    // Its brightest three per mille: the object's core however little of the disc it fills — at two per cent the
    // night's glow round a small object was read, and the whole field went grey)
    if (!this.meterSpotUsed) this.spotSky = 0;
    if (this.meterSpotUsed) {
      const quantile = (q: number) => {
        let a = 0;
        for (let b = 127; b >= 1; b--) {
          const before = a;
          a += h[b]!;
          if (a >= q * total) return within(b, before, q * total);
        }
        return 0;
      };
      const core = quantile(0.015),
        sky = quantile(0.5);
      // (a frame burnt flat — the image's own buffer full at an exposure pushed too far: every cell in a bin or two,
      // no contrast left to read — stepped down until it shows again; the spot never more than 6 EV over what the
      // image's own meter asks: a cloud's veil read as the object pushed it 10 EV and locked it there)
      // (burnt: that bin over white at the exposure now — a frame dark throughout, the Moon's night side over the telescope's
      // whole field at totality, is no burnt frame: read as one it stepped the exposure down to its floor and kept it there,
      // the corona and the beads after it black)
      let fb = 0;
      for (let b = 1; b < 128; b++) if (h[b]! > h[fb]!) fb = b;
      const flat = h[fb]! > 0.9 * total && fb > 0 && Lof(fb) * this.meterGain * 2 ** this.autoEV > 0.5;
      const base = m;
      if (flat) m = 2 ** (this.autoEV - 4);
      else if (core > 0) m = 0.85 / (this.meterGain * core);
      m = Math.min(m, base * 2 ** 6);
      // (the sky behind it — the night's own glow in front of a faint object, a few times dimmer than its core —:
      // its median taken as the black point, as an astrophotographer stretches a frame; the object then bright on
      // black, not on a grey veil. Not past half the way to white: a disc with no object in it stays a sky)
      if (sky > 0) m = Math.min(m, 0.5 / (this.meterGain * sky));
      // (an object over its sky, however thin a haze or a cloud's veil it shows through: stretched on black — not a solid
      // body's disc: the spot's median there is its own ground, the Moon's maria put to black, its highlands burnt orange)
      this.spotSky = !flat && !this.meterSpot?.solid && sky > 0 && core > 1.15 * sky ? sky : 0;
      this.spotRead = { core, sky, total, m, gain: this.meterGain, hist: Array.from(h) };
    }
    // (in the Earth's air, its sky is the scene, not a backdrop: a camera's meter besides — no more than a
    // fiftieth of the image over white once the tone map's own gain is in (a sunset's glow round the sun;
    // the disk itself is fewer pixels). Only ever less exposure: night and space as the light sets them)
    // (the calibrated night — Q2 —: the eye adapts to what it sees too — a lit city under the craft, a quarter of the image or
    // less (the sky, the cockpit the rest, black: its median no guide) —: at night the image's brightest 5 % — the lit streets — kept bright, under white (their colour seen: the cones')
    // at most; a dark countryside, space, the night side from orbit — black there too, the cities a few per cent — leave the
    // exposure to the light falling here)
    // (the night only — under ~3 lux, the civil twilight's end —: at dusk the sky's glow is the image's brightest, and the
    // ground under it was put to black)
    // (at night, the image's rules — these and the 2 % one below — at most 3 stops under the light's own exposure: a city's
    // wash took ~2; a dusk sky's glow, the image's brightest after the Sun has set, had put the lit town under it to black)
    const nightFloor = this.meterInAir && !this.meterSpotUsed && darkEye ? m / 8 : 0;
    if (this.meterInAir && !this.meterSpotUsed && darkEye) {
      // (and its brightest 15 % — a lit town's wide glow, its 500 m map seen from high or before its streets are in — a dim
      // grey: the eye adapted to a sea of light sees it dim)
      for (const [share, level] of [
        [0.05, 0.6],
        [0.15, 0.15],
      ] as const) {
        let a = 0;
        for (let b = 127; b >= 1; b--) {
          const before = a;
          a += h[b]!;
          if (a >= share * total) {
            const lit = within(b, before, share * total);
            if (lit > 0) m = Math.min(m, level / (this.meterGain * lit));
            break;
          }
        }
      }
    }
    if (this.meterInAir && !this.meterSpotUsed) {
      let acc2 = 0;
      for (let b = 127; b >= 1; b--) {
        const before = acc2;
        acc2 += h[b]!;
        if (acc2 >= 0.02 * total) {
          m = Math.min(m, 1 / (this.meterGain * within(b, before, 0.02 * total)));
          break;
        }
      }
    }
    if (nightFloor > 0) m = Math.max(m, nightFloor);
    m = Math.max(m, flameFloor);
    // (15 Dec 2026 — space-eye.ts rimCap: above the air, the eye adapted to the night, a thin bright rim — the air's ring round the
    // Earth before the Sun, a sunlit crescent — held under white, past the night's floor: the image's brightest RIM_SHARE (more
    // than the stars' few pixels, the Sun's disc, the Moon's — the ring under the sky's reference the 0.5 % rule reads above), as a
    // camera exposing it shows it)
    // (only with the camera in the Earth's shadow — the eye adapted to the night for its own sake —: sunlit over the night side,
    // the exposure raised for the cities, a limb's sliver in a wider frame pulled it 12 EV down with them — rimWeight)
    this.rimWeightNow = 0;
    if (this.meterInAir && !this.meterSpotUsed && darkEye && this.meterHeightM > 0 && !this.spaceEyeOff) {
      this.rimWeightNow = rimWeight(this.meterHeightM, this.eyeIncident < 3e-5);
      let a = 0;
      for (let b = 127; b >= 1 && this.rimWeightNow > 0; b--) {
        const before = a;
        a += h[b]!;
        if (a >= RIM_SHARE * total) {
          m = rimCap(m, within(b, before, RIM_SHARE * total) * this.meterGain, this.rimWeightNow);
          break;
        }
      }
    }
    // (a day's landscape over that grey, past the highlights' caps: they hold white under the curve's shoulder, where it still has two
    // stops — space-eye.ts dayRaise; the telescope's spot its own; no incident light read: m is the exposure in use, the raise in it)
    if (this.meterInAir && !this.meterSpotUsed && this.meterIncident > 0) m *= 2 ** this.dayRaiseNow;
    const target = Math.min(Math.max(Math.log2(m), -6), 32);
    this.meterTarget = target;
    const now = performance.now();
    const dt = Math.min((now - this.meterAt) / 1000, 1);
    this.meterAt = now;
    // (the scene still a quarter of a second — paused, the camera at rest —: the image refines, and its own noise
    // going moves the meter; the exposure held, a new image only for a real change, at once — before, each
    // drift of a twentieth of a stop restarted the refining, over and over)
    if (this.autoEVSet && now - this.sceneAt > 250) {
      this.meterAt = now;
      if (Math.abs(target - this.autoEVDrawn) > 1) {
        this.autoEV = this.autoEVDrawn = target;
        this.evRedraw = true;
        this.onAssets?.();
      }
      return;
    }
    // (eased over ~1 s, a third of the gap at most a reading — the eye's pace; the brightest pixels the
    // exposure itself clips made a bolder easing swing from one reading to the next; a jump of more than
    // 6 EV — a new scene — at once)
    // (15 Dec 2026 — sky-photometry.ts: the eye's two paces. Closing down — a brighter view — over ~1 s, at once past 6 EV (a dazzle);
    // opening up — a darker one — over ~2.5 s whatever the gap: turned from the sunlit Moon to the black sky, the stars come out in
    // a few seconds, no longer at once. A new place — a scene, a jump of the camera: meterCut — at once either way)
    const home = this.meterHome;
    const lastHome = this.meterLastHome;
    if (home && lastHome && this.meterMPerM > 0) {
      const moved = Math.hypot(home[0] - lastHome[0], home[1] - lastHome[1], home[2] - lastHome[2]) * this.meterMPerM;
      if (moved > 1e5 + 5e4 * Math.max(dt, 0.05)) this.meterCut = true;
    }
    this.meterLastHome = home ? [home[0], home[1], home[2]] : null;
    const gap = target - this.autoEV;
    if (!this.autoEVSet || this.meterCut || gap < -6 || (this.skyPaceOff && gap > 6)) {
      this.autoEV = target;
      this.autoEVSet = true;
    } else this.autoEV += gap * Math.min(0.3, dt / (gap > 0 && !this.skyPaceOff ? 2.5 : 1.0));
    this.meterCut = false;
    // (the scene moving — time running, the camera turning —: each frame is new anyway, the exposure
    // follows it smoothly; in steps of a twentieth of a stop it flickered, the ground's brightness 6 % up
    // and down from one frame to the next)
    if (now - this.sceneAt < 250) {
      this.autoEVDrawn = this.autoEV;
      return;
    }
    // (a new image only when it shows: the sky's scale is part of the scene)
    if (Math.abs(this.autoEV - this.autoEVDrawn) > 0.05) {
      this.autoEVDrawn = this.autoEV;
      this.evRedraw = true;
      this.onAssets?.();
    }
  }

  private encodeDisplay(enc: GPUCommandEncoder, t: Target, pipeline: GPURenderPipeline, view: GPUTextureView) {
    const rp = enc.beginRenderPass(
      this.prof.pass("display", {
        colorAttachments: [{ view, loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 1] }],
      }),
    );
    rp.setPipeline(pipeline);
    // (the temporal upsampling's image where it was drawn this frame — at the canvas's size —, else the render's)
    const up = t.taau?.on ? this.taauDisplayBind(t, pipeline) : null;
    rp.setBindGroup(0, up ?? t.displayBinds.get(pipeline)!);
    rp.draw(3);
    rp.end();
  }

  /** The sky's discs' rectangles in the image's pixels [x0, y0, w, h | body << 16 | rays4 << 17] (skyDiscs, a margin of 3 px —
   *  the jitter, the edge's antialiasing —, clipped to the image; none off it). However wide — the telescope's Moon over the
   *  whole image, one ray a pixel (the sky's 16 × 16 blocks blurred it to a smear) —; four rays a pixel only for a small one
   *  (96 × 96 px at most: its limb far past white, a single jittered ray flickering white or sky — trace.wgsl main) */
  private discRects(t: Target, small = false): [number, number, number, number][] {
    const out: [number, number, number, number][] = [];
    for (const d of this.skyDiscs) {
      if (out.length >= SKY_DISCS_MAX) break;
      // (R6a-ciel: the Sun under a mirage — its images where the forced air sends them, above and below the plain air's
      // place —: left to the sky's rays, not cut to the plain air's rectangle)
      if ((this.mirageNow || this.prefrNow) && !d.moon) continue;
      const cx = (0.5 + 0.5 * d.x) * t.width,
        cy = (0.5 - 0.5 * d.y) * t.height,
        r = 0.5 * d.r * t.height + 3;
      const x0 = Math.max(0, Math.floor(cx - r)),
        y0 = Math.max(0, Math.floor(cy - r)),
        x1 = Math.min(t.width, Math.ceil(cx + r)),
        y1 = Math.min(t.height, Math.ceil(cy + r));
      if (x1 <= x0 || y1 <= y0) continue;
      // (the body in the height's word's high bits: 1 the Moon — trace.wgsl DISC_KIND —, then the four rays' bit)
      const area = (x1 - x0) * (y1 - y0);
      if (small && 2 * r > 96) continue;
      // (a wide one held still in the view — discsStill: the stabilised telescope —: a 2 × 2 block's pixel a frame, in turn)
      // (the Sun and the Moon still to each other — half an arcsecond a second —: either held, both)
      const il = (this.discsStill === "moon" || this.discsStill === "sun") && area > 160 * 160;
      // (the widest — over 256² px, the telescope's Sun or Moon over the field —: a 4 × 4 block's pixel a frame, four rays
      // each — a quarter of a ray a pixel —, its full resolution in sixteen frames — the disc held to 0.05 px a frame)
      const il4 = il && area > 256 * 256;
      out.push([
        x0,
        y0,
        x1 - x0,
        (y1 - y0) | ((d.moon ? 1 : 0) << 16) | ((area <= 96 * 96 ? 1 : 0) << 17) | ((il ? 1 : 0) << 18) | ((il4 ? 1 : 0) << 19),
      ]);
    }
    return out;
  }
  /** the sea's probe (seaSeenStamp): its copy encoded every SEA_PROBE_FRAMES frames while the raster draws the water */
  private seaProbeFor(enc: GPUCommandEncoder): GPUBuffer | null {
    const t = this.live;
    if (!t || !this.rasterWaterNow || this.seaProbeBusy || this.frameStamp - this.seaProbeAt < SEA_PROBE_FRAMES) return null;
    this.seaProbe ??= this.device.createBuffer({ size: 8, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    // (the last two words: the frame some open sea was last seen — shadeWater —, the frame some sea was)
    enc.copyBufferToBuffer(t.stamps, t.stamps.size - 8, this.seaProbe, 0, 8);
    this.seaProbeAt = this.frameStamp;
    return this.seaProbe;
  }
  private seaProbe: GPUBuffer | null = null;
  private seaProbeBusy = false;

  /** The overlay's marks to test against the scene (ui/overlay.ts — the traffic's, the ships', the carriers' labels and lights): each its
   *  id, its anchor in the camera's axes from the eye [m] (x right, y up, z ahead) and its object's radius [m]; the image's vertical
   *  field [°] and the scene's metres a unit (the occlusion depth's — renderer.mPerM). Asked each frame by the overlay. */
  /** (PLAN-PHARES-AAA PH3) the lighthouses' lamps this frame (world/lighthouses/lamps.ts, set by sim.ts): on the view's axes [m], their
   *  illuminance at the eye [lux], their colour (luminance 1), the depth's margin [m] (their lantern's radius when its tower is drawn) */
  lighthouseLamps: { at: readonly number[]; lux: number; rgb: readonly number[]; margin?: number }[] = [];
  /** a lux in the scene's irradiance units (set each frame from the Sun's radiance) */
  luxUnit = 0;
  private lighthouseLampRenderer: TrafficLightRenderer | null = null;
  /** (PLAN-PHARES-AAA PH5) the beams in the air (sim.ts ← controller/lighthouses.ts ← world/lighthouses/beams.ts) and the haze's
   *  extinction they scatter in [1/m] */
  lighthouseBeams: import("./world/lighthouses/beams").Beam[] = [];
  lighthouseHaze = 3.912 / 20_000;
  private lighthouseBeamRenderer: LighthouseBeamRenderer | null = null;
  /** (Sam, 19 Dec 2026) the lamps' glitter on the sea (sim.ts ← controller/lighthouses.ts ← world/lighthouses/glints.ts) and the sea
   *  under the eye; null: none */
  lighthouseGlints: { glints: import("./world/lighthouses/glints").Glint[]; sea: import("./world/lighthouses/glints").GlintSea } | null =
    null;
  /** a measure's lever (tests/e2e/probes/phares-cost): false leaves the glints' pass out — not a setting, the glints follow the
   *  lighthouses' own */
  lighthouseGlintsOn = true;
  private lighthouseGlintRenderer: LighthouseGlintRenderer | null = null;
  /** The sea about the eye for the shore's lights mirrored on it by night (sim.ts ← controller/lighthouses.ts shoreLightsFrame); null: none */
  shoreLights: { sea: import("./world/shore-lights/lights").ShoreSea; haze: number } | null = null;
  /** the ships' lamps the sea mirrors with them (main.ts, from the overlay's) */
  shipLamps: import("./world/shore-lights/lights").ShipLamp[] = [];
  /** a measure's lever: false leaves the shore's lights out of the water — not a setting */
  shoreLightsOn = true;
  /** the craft on the near sea mirrored by its own water, not by their flat image (a comparison: false) */
  nearImages = true;
  /** the craft's shadows on the near sea (a comparison: false) */
  nearShadows = true;
  shoreLightRenderer: ShoreLightRenderer | null = null;
  /** Physical traffic lamps on the view axes, rendered against the current scene's complete depth. */
  trafficLamps: TrafficLamp[] = [];
  /**
   * The GIS drape (gis/drape-pass.ts — PLAN-GIS-VIEWER-AAA G2): the player's layers laid on the ground over the output, after the
   * display (every temporal pass done). Made at the page's first ask (`gisDrape()`), encoded only while `gisDrapeShown`.
   */
  private gisDrapeP: GisDrapePass | null = null;
  gisDrapeShown = false;
  /** (LM2) metres per unit of `sceneDepth` from the last live frame, for `surfaceAt` on traced worlds (Moon/Mars) */
  private lastMPerM = 1476.625;
  gisDrape(): GisDrapePass {
    this.gisDrapeP ??= new GisDrapePass(this.device);
    return this.gisDrapeP;
  }
  /**
   * The GIS lines at their height (gis/lines-pass.ts — PLAN-DRONE-AAA D1): the timed tracks' lines and curtains over the output after
   * the drape. Made at the page's first ask (`gisLines()`), encoded only while `gisLinesShown`.
   */
  private gisLinesP: GisLinesPass | null = null;
  gisLinesShown = false;
  gisLines(): GisLinesPass {
    this.gisLinesP ??= new GisLinesPass(this.device);
    return this.gisLinesP;
  }
  /** an overlay drawn over a still image changed (the GIS drape's picture): the next frame draws it again */
  overlayChanged() {
    this.chartDirty = true;
  }
  private trafficLampRenderer: TrafficLightRenderer | null = null;
  labelAsk: { marks: { id: string; at: readonly number[]; r: number }[]; fov: number; mPerM: number } | null = null;
  /** Each mark seen (true) or hidden behind what the scene holds nearer at its object (false) — the occlusion depth (`occlusion depth`,
   *  the image's nearest surface at each pixel: the ground, the buildings, the clouds over half the pixel, the craft) read at five
   *  points over the object, a frame or two late; a mark not asked yet: absent. */
  readonly labelSeen = new Map<string, boolean>();
  private labelBuf: GPUBuffer | null = null;
  private labelBusy = false;
  /** the texels whose cockpit's mask was copied with their depth */
  private labelOwn: boolean[] = [];
  private labelAt = 0;
  /** at most this many marks a read */
  static readonly LABEL_MAX = 48;
  /** The marks' texels copied after the frame (5 a mark, 4 bytes each: no pass, a few copies) — every other frame, one read in flight;
   *  null: none this frame. */
  private labelProbeFor(enc: GPUCommandEncoder): { marks: { id: string; d: number[]; r: number; D: number }[]; mPerM: number } | null {
    const t = this.live,
      ask = this.labelAsk;
    if (!t || !ask || !ask.marks.length || this.labelBusy || this.frameStamp - this.labelAt < 2) return null;
    const W = t.width,
      H = t.height;
    const tanY = Math.tan((ask.fov * Math.PI) / 360),
      tanX = tanY * (W / H);
    const n = Math.min(ask.marks.length, Renderer.LABEL_MAX);
    this.labelBuf ??= this.device.createBuffer({
      size: Renderer.LABEL_MAX * 5 * 4 * 2,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });
    const out: { id: string; d: number[]; r: number; D: number }[] = [];
    let k = 0;
    // (N22: inside, the cockpit's own mask — its walls hide a mark as a hill does: Renderer.labelRead)
    const own = this.ship.ownMaskOf(t.hdr);
    this.labelOwn = [];
    for (let i = 0; i < n; i++) {
      const m = ask.marks[i]!;
      const [x, y, z] = m.at as [number, number, number];
      if (!(z > 1)) continue;
      // (five points over the object as the camera sees it: its centre, half its radius either side and above and below)
      const d: number[] = [];
      for (const [ox, oy] of [
        [0, 0],
        [-0.5, 0],
        [0.5, 0],
        [0, 0.3],
        [0, -0.3],
      ] as const) {
        const px = Math.floor(((x + ox * m.r) / z / tanX + 1) * 0.5 * W),
          py = Math.floor((1 - (y + oy * m.r) / z / tanY) * 0.5 * H);
        if (px < 0 || py < 0 || px >= W || py >= H) {
          d.push(-1);
          continue;
        }
        enc.copyBufferToBuffer(t.sceneDepth, (py * W + px) * 4, this.labelBuf, k * 4, 4);
        if (own) {
          const [qx, qy] = [px - own.rect[0]!, py - own.rect[1]!];
          if (qx >= 0 && qy >= 0 && qx < own.w && qy < own.h) {
            enc.copyTextureToBuffer(
              { texture: own.tex, origin: [qx, qy] },
              { buffer: this.labelBuf, offset: (Renderer.LABEL_MAX * 5 + k) * 4 },
              [1, 1],
            );
            this.labelOwn[k] = true;
          }
        }
        d.push(k++);
      }
      out.push({ id: m.id, d, r: m.r, D: Math.hypot(x, y, z) });
    }
    if (!k) return null;
    this.labelAt = this.frameStamp;
    return { marks: out, mPerM: ask.mPerM };
  }
  /** The marks' texels read back: a mark seen where one of its five points shows nothing nearer than its object's front less a margin
   *  (its radius, and 2 % of its distance — the depth's own spread) — the sky, beyond, or the object itself. */
  private labelRead(q: { marks: { id: string; d: number[]; r: number; D: number }[]; mPerM: number }) {
    const buf = this.labelBuf!;
    const own = this.labelOwn;
    this.labelBusy = true;
    buf
      .mapAsync(GPUMapMode.READ)
      .then(() => {
        const raw = buf.getMappedRange().slice(0);
        const f = new Float32Array(raw),
          wall = new Uint8Array(raw, Renderer.LABEL_MAX * 5 * 4);
        buf.unmap();
        for (const m of q.marks) {
          const front = m.D - m.r - 0.02 * m.D;
          let seen = false,
            any = false;
          for (const j of m.d) {
            if (j < 0) continue;
            any = true;
            if (own[j] && wall[4 * j]! > 127) continue;
            const z = f[j]! * q.mPerM;
            if (!(z > 0) || !Number.isFinite(z) || z > 1e12 || z >= front) seen = true;
          }
          this.labelSeen.set(m.id, seen || !any);
        }
      })
      .catch(() => {})
      .finally(() => (this.labelBusy = false));
  }
  private seaProbeAt = 0;
  /** the frame the raster last drew some sea (shadeWater's stamp, read back) */
  private seaSeenStamp = 0;
  /** the frame the raster last saw some open sea (shadeWater's stamp, read back): the open kernel only while some is seen */
  private seaOpenSeenStamp = 0;

  /** `traced`: the frame traced the scene (the first image: the first such frame completed) */
  private submit(enc: GPUCommandEncoder, done: (ms: number) => void, traced = true) {
    const t0 = performance.now();
    const dense = this.motionDenseOn;
    this.prof.end(enc);
    // (the frame the raster's sea was last drawn — the stamps' last word, trace.wgsl shadeWater —: read back now and then,
    // the FFT's waves computed only while some sea is in view — seaFftParams)
    const probe = this.seaProbeFor(enc);
    const labels = this.labelProbeFor(enc);
    this.device.queue.submit([enc.finish()]);
    this.sharp?.flush();
    if (labels) this.labelRead(labels);
    if (probe) {
      this.seaProbeBusy = true;
      probe
        .mapAsync(GPUMapMode.READ)
        .then(() => {
          const w = new Uint32Array(probe.getMappedRange());
          const open = w[0]!,
            v = w[1]!;
          probe.unmap();
          if (v > 0) this.seaSeenStamp = Math.max(this.seaSeenStamp, v);
          if (open > 0) this.seaOpenSeenStamp = Math.max(this.seaOpenSeenStamp, open);
        })
        .catch(() => {})
        .finally(() => (this.seaProbeBusy = false));
    }
    this.inFlight++;
    void this.device.queue.onSubmittedWorkDone().then(
      () => {
        this.inFlight--;
        const now = performance.now();
        const ms = now - Math.max(t0, this.lastDoneAt);
        this.lastDoneAt = now;
        this.lastGpuMs = ms;
        this.lastFrameDense = dense;
        this.completedFrames++;
        if (traced && !this.firstFrameDoneAt) {
          this.firstFrameDoneAt = now;
          this.resolveFirstImage();
          this.prefetchEarthSoon();
        }
        this.completedDurations.push(ms);
        if (this.completedDurations.length > 512) this.completedDurations.shift();
        this.onSubmitDone?.(t0, now);
        // Optional LUT work starts only after the first image has completed on the GPU — and the
        // general kernel, a heavier compile, has landed (its LUT is that kernel's companion).
        if (this.lutWanted && this.firstFrameDoneAt && this.generalCompile.state === "ready") void this.lutCompile.start();
        if (this.lutWanted && this.qualityCompile.state === "ready") void this.lutQCompile.start();
        done(ms);
      },
      (error: unknown) => {
        this.inFlight--;
        const message = error instanceof Error ? error.message : String(error);
        this.lost = message;
        if (this.offline) this.offline.error = message;
        this.onLost?.(message);
      },
    );
  }

  // ------------------------------------------------------------------------------------ live view
  /**
   * One frame of the live view.
   *  - A scene change (camera, parameters) starts a new epoch: earlier samples become stale.
   *  - Realtime (scene or time changing): one ray per block at a rotating offset. With a still
   *    camera the image fills in at full resolution over block² frames, temporally accumulated
   *    while time runs; stale pixels are reconstructed from the current frame's samples.
   *  - Still: progressive full-resolution refinement (error-controlled RK4, Gaussian-filtered
   *    jittered samples, adaptive sampling) in bands sized to ~28 ms of GPU time.
   */
  /** the hardware's tier (its pixel budget for the realtime image) */
  tier: Tier = { level: 2, capMpx: 2.2, label: "" };

  /** the adapter: what it is, its features and key limits (set at create) */
  adapter: {
    vendor: string;
    architecture: string;
    device: string;
    description: string;
    fallback: boolean;
    features: string[];
    limits: Record<string, number>;
  } | null = null;
  /** Completed GPU submissions, independent of browser animation callbacks. */
  completedFrames = 0;
  /** each submission's time and its GPU end [performance.now() ms] (the jitter probe's — src/jitter/probe.ts) */
  onSubmitDone: ((submittedAt: number, doneAt: number) => void) | null = null;
  firstFrameDoneAt = 0;
  private completedDurations: number[] = [];
  /** what the ground's heights are made of now (the Earth's terrain tiles, a world's finer relief): it changes
   *  when finer heights come in — what stood on the coarser ground is set on them (main.ts) */
  get groundStamp() {
    return `${this.earthTiles.stamp}:${this.moonTiles.stamp}:${this.hdMap.name ?? ""}:${this.hdMap.dem ? 1 : 0}`;
  }
  get frameTelemetry() {
    return { completedFrames: this.completedFrames, firstFrameDoneAt: this.firstFrameDoneAt, durationsMs: [...this.completedDurations] };
  }
  /** The effective live quality used by both the renderer and diagnostics. */
  effectiveQuality(s: Settings) {
    return effectiveQuality(s, this.tier, this.profile);
  }
  /** PLAN-REGLAGES-MACHINES D4: the recognised machine's profile in the environment now (main.ts, from quality/profiles.ts) — read in
   *  Game's automatic mode for the values the player left as the Game quality set them; null: none (an unknown machine, an
   *  environment not measured) */
  profile: ProfileValues | null = null;
  /** the recognised machine class's frame rate cap, taken when the player's is « Auto » (main.ts, quality-policy effectiveFpsCap) */
  classFpsCap = 0;
  /** a hot machine drawing at 30 (quality/cadence.ts, set by main.ts): the tier neither raised nor lowered on what is measured then */
  eased = false;
  private clockSeen = -1;
  /** The pass whose work is the same at every image (post.wgsl taau, over the canvas), timed since the last call, with the sizes that
   *  work depends on — the chip's clock, read by quality/cadence.ts; null: none (the profiler off, no timestamps, the pass not run). */
  takeClock(): { key: string; ms: number } | null {
    const p = this.prof.seen("taau");
    const t = this.live;
    if (!p || p.at === this.clockSeen || !t?.taau) return null;
    this.clockSeen = p.at;
    return { key: `${t.taau.w}x${t.taau.h}:${t.width}x${t.height}`, ms: p.last };
  }
  /**
   * Whether the image is the scene's own (the tests wait for it before they look): the first frame out, the scene's
   * specialised kernel there (or given up — the general one drawing), none still compiling ahead (the surface's,
   * the scenery's), the "compiling the ray tracer" pill gone.
   */
  get tracerSettled(): boolean {
    // (a kernel compiling ahead — the surface's, the scenery's, asked: its data may wait longer than its compile)
    if (!this.firstFrameDoneAt || this.sceneTracerShown || (this.aheadKey >= 0 && !this.kernelReady(this.aheadKey))) return false;
    // (the pills the player sees: "Compiling the ray tracer…" — the first image's, the scene's)
    if (loading.isActive("pipelines") || loading.isActive("scene-tracer")) return false;
    if (this.featureKey === FEATURES_ALL) return !!this.tracePipeline;
    const v = this.variants.get(this.featureKey);
    return !!v?.rt || !!v?.failed || !!v?.rtGivenUp;
  }

  /** Optional pipeline states are observable without starting a compilation. */
  get pipelineStatus() {
    return {
      general: this.generalCompile.state,
      quality: this.qualityCompile.state,
      qualityError: this.qualityCompile.error,
      lut: this.lutCompile.state,
      lutQuality: this.lutQCompile.state,
    };
  }
  /** Calibration excludes resource transitions and optional compilation load (a compile hung past
   * the queue's stall limit, or failed, no longer counts: the kernel drawing is then for good). */
  get calibrationReady() {
    return (
      !this.terrainRasterDiagnostic &&
      (this.variantReady || !!this.variants.get(this.featureKey)?.rtGivenUp) &&
      this.earthSettled &&
      this.variantQueue.pending === 0 &&
      ![this.generalCompile, this.qualityCompile, this.lutCompile, this.lutQCompile].some((r) => r.state === "pending")
    );
  }
  private timingGeneration = 0;
  /**
   * Forget the frames' timing (the blocks' measured times, the recent frames, frames still in flight)
   * when what they measured changed — a specialised kernel landing, a compile or a stream starting or
   * ending (calibrationReady), the tier. The image is left alone: none of those changes a pixel (a
   * specialised kernel draws what the general one does, faster; the Earth's tiles and the quality
   * kernel invalidate on their own as they land) — invalidating here restarted a converged still
   * view, and its temporal history, at every tile stream (audit M1).
   */
  resetQualityTiming() {
    this.timingGeneration++;
    this.blockMs.clear();
    this.rasterRateMs.clear();
    this.recentMs.length = 0;
    this.slowMs = this.fastMs = 0;
    this.rateSlowMs = this.rateFastMs = 0;
    this.lastGpuMs = 0;
  }
  /** A new hardware tier: its precision caps (effectiveQuality) change the image — drawn anew. */
  setTier(tier: Tier) {
    // (the automatic raster rate after a new tier: a demotion at least the new tier's start, coarser; a promotion — room
    // measured — at most it, finer than a coarse measure had left it)
    const start = RASTER_RATE_START[tier.level];
    if (tier.level < this.tier.level || !this.autoRasterRate) this.autoRasterRate = Math.max(this.autoRasterRate, start);
    else this.autoRasterRate = Math.min(this.autoRasterRate, start);
    this.tier = tier;
    this.resetQualityTiming();
    this.invalidate();
  }
  /** when the GPU last finished a frame [performance.now() ms] */
  get lastFrameDoneAt() {
    return this.lastDoneAt;
  }
  /** the scene's specialised tracer compiled (or none needed): the realtime image at full speed */
  /** the mountains' warp read from its grids round the camera (trace.wgsl earthWarp; false: worked out by each ray —
   *  a switch for comparisons) */
  get warpGrid() {
    return this.warpGridOn;
  }
  set warpGrid(v: boolean) {
    if (v === this.warpGridOn) return;
    this.warpGridOn = v;
    this.invalidate();
  }
  private warpGridOn = true;
  private warpOut: WarpGrid;
  private terrainSurfaceCache: TerrainCache | null = null;
  private terrainCacheWanted = false;
  private terrainRaster: TerrainRaster | null = null;
  /** another world's ground drawn by the raster (system/body-raster.ts — PLAN-PLANETES-AAA P1) and its switch (off: the
   *  tracer's march, as before) */
  private bodyRaster: BodyRaster | null = null;
  bodyRasterOn = true;
  /** the body raster draws the near ground this frame (writeParams: eligible, the raster's frame) */
  bodyRasterNow = false;
  /** the body raster drew the last frame (its reach handed to the tracer only then — trace.wgsl MARCH_T0) */
  private bodyRasterDrew = false;
  private terrainRasterRequested = false;
  /** a terrain diagnostic adds its own GPU work this frame (the inspector, the cache, the hints without the raster
   *  pipeline): the automatic quality held — main.ts reads it as terrainRasterInspecting */
  private terrainRasterDiagnostic = false;
  private terrainRasterLevel = 0;
  /** the last camera frame shades the raster patch's pixels one a pixel (earthPipeline "raster", trace.wgsl shade) */
  private rasterPrimaryOn = false;
  /** a still view keeps the raster's realtime frames (main.ts: the raster pipeline, not the photo mode) — else it refines,
   *  traced */
  rasterHold = true;
  /** the sky's bodies' discs this frame (main.ts: the Moon's, the Sun's — bodyDisc): their centre in the image [ndc] and their
   *  radius [ndc of the height]; drawn at one ray a pixel over the raster's sky (trace.wgsl main, z ≥ 1) */
  skyDiscs: { x: number; y: number; r: number; moon: boolean }[] = [];
  /** a probe's lever (tests/e2e/probes/shuttle-sun): false leaves the discs off the Earth's raster to the sky's sparse rays */
  sparseDiscs = true;
  /** the worlds looked at this frame (main.ts lookedBodiesNow — the view's pose): each its finer maps' name, its distance in
   *  its radii, its disc in the image or within half a field of it — H1b: the relief alone of the one looked at */
  looked: { map: MapName; dN: number; inView: boolean; nearView: boolean }[] = [];
  /** H1b: when the relief looked at was last wanted (performance.now) — freed 3 s after (the temporal hysteresis) */
  private reliefWantedAt = 0;
  /** the catalogue's ICRS directions to the camera's axes (main.ts starMatrixNow: three columns of four), or none — the
   *  stars over the raster's sky drawn one a thread at their own pixel (trace.wgsl shadeStars) */
  starMatrix: Float32Array<ArrayBuffer> | null = null;
  /** the stars drawn so this frame (tests) */
  starsRasterNow = false;
  /** the discs drawn in the last frame (tests) */
  discsDrawn = 0;
  /** their rectangles [x0, y0, x1, y1], two at most (skyDiscs: the Sun, the Moon) */
  private readonly discBoxes = new Uint32Array(8);
  /** the body held still in the view (main.ts: the telescope locked on it, stabilised; null: none): its disc, wide, drawn a
   *  2 × 2 block's pixel a frame (discRects) */
  discsStill: string | null = null;
  /** the sky's coarser block while the raster draws all the ground (quality-policy.ts skyBlockFloor; a switch for comparisons) */
  rasterSkyBlock = true;
  /** … this frame's: the finest block the trace may take (1: any) */
  private skyBlock = 1;

  /** the camera among Saturn's rings' blocks: their frame anchored (writeParams; trace.wgsl ringBlocks — P9 G5) */
  ringBlocksOn = false;
  /** the live view's height over the Earth's figure [km] (writeParams) */
  private liveAltKm = 1e4;
  /** the live view's pixel's angle [rad] (its last image's: the field of view over its height) — the landing zone's tiles asked ahead
   *  as the windows will choose them (main.ts, system/arrival-prefetch.ts) */
  livePixelAngle = 1e-3;
  /** the landing zone asked ahead (main.ts sets it: system/arrival-prefetch.ts) — read by the tests and the flight's log */
  arrival: import("./system/arrival-prefetch").ArrivalPrefetch | null = null;
  /** Mars's season as last read (writeParams: Params.mars), and when (the clock in half-Ms) */
  private marsSeason = [Math.PI / 2, -Math.PI / 2, 0, 0];
  private marsSeasonAt = Number.NaN;
  /** parts of the raster's material cut at run time (trace.wgsl liteSkip: TUNE_LITE's bits — 16384 the contact shadows (T6), 1 water, 2 scenery shadows, 4
   *  relief shadow, 8 surfaces, 16 mesh normal, 32 cloud shadows, 64 trees, 128 imagery, 256 the moons' own ground, 512 the airless
   *  worlds' rocks — trace.wgsl airlessRocks, the body raster's heights and the shading both —, 1024 shadeLite's pass alone, 2048
   *  the giants' convective towers — giantTowers —, 4096 Mars's dust devils — marsDevils —, 8192 the bodies'
   *  relief shadow map — nearShadow, the march whole), 32768 Q2's sky by the frame's harmonics on a slope and the bounce by the
   *  ground's mean albedo (the flat sky × ½(1 + n·up), 0.18 instead), 65536 the imagery's footprint on the slope (the flat
   *  plane's instead), 524288 the near body's horizon map in its shadows (H3 — nearShadow: the march alone, as before), 1048576 the Earth's
   *  horizons (H5 — liteSun, earthGround: the cascades alone, as before), 2097152 the craft's shadow on the raster's ground (Q6 I3), 4194304 the valleys' sky (Q4 L2b — earthSkyOpen), 16777216 the ground's occlusion (Q4 L2a), 67108864 the known materials'
   *  specular (Q4 L4): a
   *  measure, the image then wrong */
  liteSkip = 0;
  /** Q4 L2b — the valleys' sky hidden by the relief (trace.wgsl earthSkyOpen, H5's horizons — compiled in only with
   *  earth-horizons.ts EARTH_SKY_OPEN): off by default — measured, ~0.1 % of the
   *  image's light in the Valais for +0.15–0.6 ms of the raster's material (the horizons' nodes see the great valleys only; the
   *  near occlusion is L2a's); liteSkip 8388608 draws its share */
  skyOpen = false;
  /** Q4 L4 — the known materials' specular (shadeLite: GGX, a runway's paving, the regional surface's classes): off by default
   *  until judged — facing a low Sun it brightened Roissy 63 %, a wet-looking sheen on dry paving (Q4.md L4) */
  groundSpecular = false;
  /** T7 — the shore's wash (shadeWater: the distance to the nearest land baked on the relief cache's levels 3 and 4 —
   *  system/earth-shore.ts —, one read a near sea pixel; the waves' white within ~12 m of it): on — measured on kerr-mini,
   *  +0.2–0.8 ms of the water's pass over coastal views (T7.md); false: neither the bake nor the wash */
  shoreWash = true;
  /** the live view's raster wanted and eligible at the last frame (writeParams): what rasterHold holds */
  private rasterEligibleNow = false;
  /** (D16) the live view's Earth ground was the raster's at the last frame — the 100 km band's side (terrain-cache-layout rasterCeiling) */
  private terrainRasterWas = false;
  /** the clouds' transmittance map seen from the Sun (trace.wgsl cloudShadow — docs/PLAN-NUAGES-AAA.md N3; read by
   *  cloudShadowAt): the device binds it; a switch for comparisons (off: the old shadows, the 2D covers) */
  private cloudShadow = false;
  cloudShadowOn = true;
  private csmTex: GPUTexture | null = null;
  private csmHead: GPUTexture | null = null;
  private csmDummy: GPUTexture | null = null;
  private csmPipe: GPUComputePipeline | null = null;
  private csmWanted = false;
  private csmWrite: GPUBindGroup | null = null;
  private csmTableOn = false;
  private csmBind0?: { t: Target; bind: GPUBindGroup };
  /** (Q5 P8) the clouds' shadow map's rows refreshed one in csmEvery a frame, in turn — all of them when its frame moves
   *  (trace.wgsl CSM_EVERY) —; 1: every row every frame, as before (an A/B: the pipeline made again) */
  csmEvery = 8;
  private csmPipeEvery = 0;
  private encodeCloudShadow(enc: GPUCommandEncoder, t: Target) {
    const d = this.device;
    if (this.csmPipe && this.csmPipeEvery !== this.csmEvery) {
      this.csmPipe = null;
      this.csmWanted = false;
    }
    if (!this.cloudShadow || !this.cloudShadowOn || !this.lastNear || !this.nearEarthNow) {
      if (this.csmTableOn) d.queue.writeBuffer(this.bodyBuf, TABLE_CSM * 16, new Float32Array(CSM_VEC4S * 4));
      this.csmTableOn = false;
      return;
    }
    if (!this.csmPipe) {
      if (!this.csmWanted) {
        this.csmWanted = true;
        const st = { access: "write-only", format: "rgba32float" } as const;
        const layout = d.createBindGroupLayout({
          label: "clouds' shadow map write",
          entries: [
            { binding: 14, visibility: GPUShaderStage.COMPUTE, storageTexture: st },
            { binding: 15, visibility: GPUShaderStage.COMPUTE, storageTexture: st },
          ],
        });
        this.csmWrite = d.createBindGroup({
          layout,
          entries: [
            { binding: 14, resource: this.csmTex!.createView() },
            { binding: 15, resource: this.csmHead!.createView() },
          ],
        });
        // (the features the clouds need alone: the bodies, the weather — the rest compiled out, as the sky's ambient)
        const off = ["RADIO", "POL", "JET", "SPOT", "VOL", "WH", "THICK", "RWY", "KERR", "SHADE", "SURFACE", "SCENERY", "AURORA"];
        const t0 = performance.now();
        void d
          .createComputePipelineAsync({
            label: "cloudShadow",
            layout: d.createPipelineLayout({ bindGroupLayouts: [this.traceLayout, layout] }),
            compute: {
              module: this.traceModule,
              entryPoint: "cloudShadow",
              constants: {
                ...Object.fromEntries(off.map((f) => [`HAS_${f}`, 0])),
                HAS_BODIES: 1,
                HAS_WX: 1,
                QUALITY_PIPELINE: 0,
                CSM_HALF_M,
                CSM_EVERY: this.csmEvery,
              },
            },
          })
          .then(
            (p) => {
              this.csmPipe = p;
              this.csmPipeEvery = this.csmEvery;
              gpuDiagnostics.record("pipeline-compiled", `clouds' shadow map: ${((performance.now() - t0) / 1000).toFixed(1)} s`);
            },
            (e) => console.warn("Clouds' shadow map unavailable:", e),
          );
      }
      return;
    }
    // (its own group 0: the stand-in where the map is written)
    if (this.csmBind0?.t !== t)
      this.csmBind0 = {
        t,
        bind: d.createBindGroup({ layout: this.traceLayout, entries: this.traceEntries(t, this.ship.envBuf, undefined, false, false) }),
      };
    const p = enc.beginComputePass(this.prof.pass("clouds' shadow map"));
    p.setPipeline(this.csmPipe);
    p.setBindGroup(0, this.csmBind0.bind);
    p.setBindGroup(1, this.csmWrite!);
    p.dispatchWorkgroups(CSM_N / 8, CSM_N / 8);
    p.end();
    enc.copyTextureToBuffer({ texture: this.csmHead! }, { buffer: this.bodyBuf, offset: TABLE_CSM * 16 }, [CSM_VEC4S, 1]);
    this.csmTableOn = true;
  }
  /** (Q5) the clouds' light volume about the camera (trace.wgsl cloudLightVolume, clvTau — system/cloud-light-layout.ts): the
   *  cloud pass's samples read the sunlight's optical depth past their first 180 m from it rather than marching it; false: the
   *  march, as before (an A/B) */
  cloudLightVolumeOn = true;
  private clvTex: GPUTexture | null = null;
  private clvPipe: GPUComputePipeline | null = null;
  private clvWanted = false;
  private clvWrite: GPUBindGroup | null = null;
  private clvTableOn = false;
  private clvBind0?: { t: Target; bind: GPUBindGroup };
  /** (Q5 P8) the light volume's bands of 8 rows refreshed one in clvEvery a frame, in turn — all of them when its frame moves
   *  (trace.wgsl CLV_EVERY) —; 1: every row every frame (an A/B: the pipeline made again) */
  clvEvery = 4;
  private clvPipeEvery = 0;
  private encodeCloudLightVolume(enc: GPUCommandEncoder, t: Target) {
    const d = this.device;
    if (this.clvPipe && this.clvPipeEvery !== this.clvEvery) {
      this.clvPipe = null;
      this.clvWanted = false;
    }
    // (the weather's layers near the camera — the volume spans them —, the cloud pass drawing them)
    const want = this.cloudLightVolumeOn && this.cloudShadow && this.cloudPass && this.cloudPassOn && !!this.lastNear && this.nearEarthNow;
    if (!want || !this.clvPipe) {
      if (this.clvTableOn) d.queue.writeBuffer(this.bodyBuf, TABLE_CLV * 16, new Float32Array(4));
      this.clvTableOn = false;
      if (want && !this.clvWanted) {
        this.clvWanted = true;
        this.clvTex ??= d.createTexture({
          label: "clouds' light volume",
          size: [CLV_TEX_W, CLV_TEX_H],
          format: "r32float",
          usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC,
        });
        const layout = d.createBindGroupLayout({
          label: "clouds' light volume write",
          entries: [{ binding: 16, visibility: GPUShaderStage.COMPUTE, storageTexture: { access: "write-only", format: "r32float" } }],
        });
        this.clvWrite = d.createBindGroup({ layout, entries: [{ binding: 16, resource: this.clvTex.createView() }] });
        const off = ["RADIO", "POL", "JET", "SPOT", "VOL", "WH", "THICK", "RWY", "KERR", "SHADE", "SURFACE", "SCENERY", "AURORA"];
        const t0 = performance.now();
        void d
          .createComputePipelineAsync({
            label: "cloudLightVolume",
            layout: d.createPipelineLayout({ bindGroupLayouts: [this.traceLayout, layout] }),
            compute: {
              module: this.traceModule,
              entryPoint: "cloudLightVolume",
              constants: {
                ...Object.fromEntries(off.map((f) => [`HAS_${f}`, 0])),
                HAS_BODIES: 1,
                HAS_WX: 1,
                QUALITY_PIPELINE: 0,
                CLV_EVERY: this.clvEvery,
              },
            },
          })
          .then(
            (p) => {
              this.clvPipe = p;
              this.clvPipeEvery = this.clvEvery;
              gpuDiagnostics.record("pipeline-compiled", `clouds' light volume: ${((performance.now() - t0) / 1000).toFixed(1)} s`);
            },
            (e) => console.warn("Clouds' light volume unavailable:", e),
          );
      }
      return;
    }
    // (its group 0 with the clouds' shadow map — it reads the far field there)
    if (this.clvBind0?.t !== t)
      this.clvBind0 = {
        t,
        bind: d.createBindGroup({ layout: this.traceLayout, entries: this.traceEntries(t, this.ship.envBuf, undefined, false, true) }),
      };
    const p = enc.beginComputePass(this.prof.pass("clouds' light volume"));
    p.setPipeline(this.clvPipe);
    p.setBindGroup(0, this.clvBind0.bind);
    p.setBindGroup(1, this.clvWrite!);
    p.dispatchWorkgroups(CLV_TEX_W / 8, CLV_TEX_H / 8);
    p.end();
    enc.copyTextureToBuffer({ texture: this.clvTex! }, { buffer: this.bodyBuf, offset: (TABLE_CLV + 1) * 16, bytesPerRow: CLV_TEX_W * 4 }, [
      CLV_TEX_W,
      CLV_TEX_H,
    ]);
    if (!this.clvTableOn) d.queue.writeBuffer(this.bodyBuf, TABLE_CLV * 16, new Float32Array([1, 0, 0, 0]));
    this.clvTableOn = true;
  }
  /** the clear sky's light, physical and shared (trace.wgsl skyAmbient → skyIrradiance — docs/PLAN-NUAGES-AAA.md N2b): a
   *  switch for comparisons (off: the old constant bluish tenth of the sun's) */
  skyAmbientOn = true;
  private skyPipe: GPUComputePipeline | null = null;
  private skyWanted = false;
  private skyOut: GPUTexture | null = null;
  private skyBind: GPUBindGroup | null = null;
  private skyTableOn = false;
  /** the sky ambient's air samples a ray (0: the kernels' default, 32) — a measure's: set it, then skyPipe null and skyWanted
   *  false to compile it again */
  skyAirN = 0;
  private encodeSkyAmbient(enc: GPUCommandEncoder, t: Target) {
    const d = this.device;
    if (!this.skyAmbientOn || !this.lastNear || !this.nearEarthNow) {
      if (this.skyTableOn) d.queue.writeBuffer(this.bodyBuf, TABLE_SKY * 16, new Float32Array(4));
      this.skyTableOn = false;
      return;
    }
    if (!this.skyPipe) {
      if (!this.skyWanted) {
        this.skyWanted = true;
        const layout = d.createBindGroupLayout({
          label: "sky ambient write",
          entries: [{ binding: 13, visibility: GPUShaderStage.COMPUTE, storageTexture: { access: "write-only", format: "rgba32float" } }],
        });
        // (a texture, not a buffer: the tracer's layout already takes the storage buffers a stage may have)
        this.skyOut = d.createTexture({
          label: "sky ambient",
          size: [SKY_AMBIENT_VEC4S, 1],
          format: "rgba32float",
          usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC,
        });
        this.skyBind = d.createBindGroup({ layout, entries: [{ binding: 13, resource: this.skyOut.createView() }] });
        // (every feature the air does not need compiled out — the overrides' defaults are all on: the black hole's, the
        // disk's, the Kerr metric's code with it, a compile that never ended)
        const off = ["RADIO", "POL", "JET", "SPOT", "VOL", "WH", "THICK", "RWY", "KERR", "SHADE", "SURFACE", "SCENERY", "AURORA"];
        const t0 = performance.now();
        void d
          .createComputePipelineAsync({
            label: "skyAmbient",
            layout: d.createPipelineLayout({ bindGroupLayouts: [this.traceLayout, layout] }),
            compute: {
              module: this.traceModule,
              entryPoint: "skyAmbient",
              constants: {
                ...Object.fromEntries(off.map((f) => [`HAS_${f}`, 0])),
                HAS_BODIES: 1,
                // (the weather's haze and fog in the air's light — compiled in once and for all: a session begun in fair
                // weather or in space would keep them out for good; the decks themselves are left out by the kernel)
                HAS_WX: 1,
                QUALITY_PIPELINE: 0,
                // (a measure's: the air's samples along each ray — 32 by default)
                ...(this.skyAirN > 0 ? { TUNE_AIR_N: this.skyAirN } : {}),
              },
            },
          })
          .then(
            (p) => {
              this.skyPipe = p;
              gpuDiagnostics.record("pipeline-compiled", `sky ambient: ${((performance.now() - t0) / 1000).toFixed(1)} s`);
            },
            (e) => console.warn("Sky ambient unavailable:", e),
          );
      }
      return;
    }
    // (the clear sky's light changes as slowly as the Sun and the height: worked out every SKY_EVERY frames, the table kept
    // between — ~0.5 ms a run on an M1, TERRE-UNREAL U6)
    if (this.skyTableOn && ++this.skyTick < SKY_EVERY) return;
    this.skyTick = 0;
    const p = enc.beginComputePass(this.prof.pass("sky ambient"));
    p.setPipeline(this.skyPipe);
    p.setBindGroup(0, t.traceBind);
    p.setBindGroup(1, this.skyBind!);
    p.dispatchWorkgroups(5);
    p.end();
    enc.copyTextureToBuffer({ texture: this.skyOut! }, { buffer: this.bodyBuf, offset: TABLE_SKY * 16 }, [SKY_AMBIENT_VEC4S, 1]);
    this.skyTableOn = true;
  }
  private skyTick = 0;
  /** the cloud pass (trace.wgsl clouds — docs/PLAN-NUAGES-AAA.md N1): the device binds its buffers; a switch */
  private cloudPass = false;
  cloudPassOn = true;
  /** the cloud pass's own history (post.wgsl cloudTemporal; a switch for comparisons: off, each frame's march as it is) */
  cloudHistoryOn = true;
  private cloudDummies: GPUTexture[] = [];
  private cloudWriteLayout: GPUBindGroupLayout | null = null;
  private cloudPassDrawn = false;
  /** the cloud pass this frame: drawn, its history kept (tests, TARS) */
  get cloudPassStats() {
    return { drawn: this.cloudPassDrawn, history: !!this.live?.cloudHistValid, supported: this.cloudPass, on: this.cloudPassOn };
  }
  private cloudsLayout: GPUPipelineLayout | null = null;
  /** the relief's shadow map (terrain-raster.ts encodeSunShadow, trace.wgsl sunShadowFar): the device binds it; a switch */
  private sunShadow = false;
  private sunDummy: GPUTexture | null = null;
  /** the tracer reads the orthophotos' filtered texture (T9a: the device takes it), its sampler */
  private orthoRead = false;
  private orthoSampler: GPUSampler | null = null;
  /** the tracer reads the horizon maps (the device takes their two textures), their stand-in, their table row as written */
  private horizonRead = false;
  private horizonDummy: GPUTexture | null = null;
  private horizonRow = new Float32Array(8);
  /** how far the maps' row has faded in, 0 … 1, and when that was (−1: off) */
  private horizonShare = 0;
  private horizonAt = -1;
  sunShadowOn = true;
  private sunTableOn = false;
  private sunOut = new Float32Array(12);
  private sunTable = new Float32Array(20);
  /** the raster's shading rate (earthRasterShading): pixels a shaded one stands for, 1, 2 or 4 */
  private rasterRate = 1;
  /** the live image's height [px] (its render scale's) */
  get liveHeight() {
    return this.live?.height ?? 0;
  }
  /** the raster's shading rate this frame (1 every pixel … 16; the jitter probe's) */
  get rasterRateNow() {
    return this.rasterRate;
  }
  /** the near sea (src/sea/near-sea.ts, PLAN-MER-PROCHE-AAA): breakers, foam, the wash, the view under water, near the Earth's sea */
  nearSea: NearSeaLayer | null = null;
  /** the setting: its water's quality, "off" none */
  /** a measure's own quality of the near sea; null: the setting's */
  nearSeaQuality: NearSeaQuality | null = null;
  private frameSplit: (() => void) | null = null;
  /** the ground the game lands on, at a geodetic normal [m over the ellipsoid] */
  private earthGroundOf: ((g: Vec3, foot?: number) => number) | null = null;

  /** the scale the light probe is stored at, and the Sun's light on a face turned to it, the probe's own (ship.shBuf, read back) [radiance] */
  private probeScale = 0;
  private keyLight: { rgb: Vec3; at: number } | null = null;
  private keyBusy = false;
  private readKeyLight() {
    const now = this.frameMs();
    // (under the water the probe stands in the dark: the Sun as it was above)
    if (this.keyBusy || (this.keyLight && (now - this.keyLight.at < 250 || (this.seaSurf?.hc ?? 1) < 0.6))) return;
    this.keyBusy = true;
    const stage = this.device.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const e = this.device.createCommandEncoder();
    e.copyBufferToBuffer(this.ship.shBuf, 44 * 4, stage, 0, 16);
    this.device.queue.submit([e.finish()]);
    stage
      .mapAsync(GPUMapMode.READ)
      .then(() => {
        const k = new Float32Array(stage.getMappedRange());
        this.keyLight = { rgb: k[3]! > 0.5 ? [k[0]!, k[1]!, k[2]!] : [0, 0, 0], at: now };
        stage.unmap();
        stage.destroy();
      })
      .catch(() => {})
      .finally(() => (this.keyBusy = false));
  }
  /** The camera, the light and the sea on the near sea's axes (x east, y up, z south); null: no Earth's sea by the camera. */
  /** on foot by the sea: the walk drawn by the raster, which the near sea lies in — traced, as elsewhere, it would stop at a flat sheet */
  private get walkRasterNow() {
    return this.walkRasterOn || !!this.nearSea?.near;
  }
  /** the walker may stand there, in the water: over a bed known, no deeper than his waist (main.ts: character.surface) */
  wadeAt(q: Vec3, body = "earth"): boolean {
    if (this.nearSea?.world.id !== body) return false;
    const g = cartToGeodetic(this.nearSea.world.a, this.nearSea.world.f, q),
      h = this.nearSea?.groundAt(g.lat, g.lon);
    return h !== null && h !== undefined && h > -1.05;
  }
  /** how far the strand and the bed lie under the ground the game draws there [m] (character.ts rawHeight), and their stamp */
  strandSink(q: Vec3, body = "earth"): number {
    const n = this.nearSea;
    if (!n?.drawn || n.world.id !== body) return 0;
    const g = cartToGeodetic(n.world.a, n.world.f, q);
    return n.sinkAt(g.lat, g.lon);
  }
  /** the stamp of the ground he walks on: the relief's, and the near sea's strand and bed */
  get walkedStamp() {
    return this.earthTiles.stamp + (this.nearSea?.drawn ? this.nearSea.bedStamp + 1 : 0) * 1e7;
  }
  /** What moves in the near sea: the ships under way and the walker, by their boxes; the flown craft's jets or rotor over it. */
  private nearSeaMovers(
    axes: readonly (readonly number[])[],
    ahead: { cam: { right: Vec3; up: Vec3; fwd: Vec3 }; local: (v: readonly number[]) => Vec3 },
  ) {
    const bodies: NearSeaView["bodies"] = [],
      east = axes[0]!,
      south = axes[2]!;
    let press: NearSeaView["press"] = null;
    for (const w of this.seaWakes) {
      const yaw = Math.atan2(dot3(w.fwd, south as Vec3), dot3(w.fwd, east as Vec3));
      if (w.len >= 0) {
        const g = cartToGeodetic(WGS84_A, WGS84_F, w.p);
        bodies.push({ lat: g.lat, lon: g.lon, h: -0.045 * w.len, yaw, size: [w.len, 0.045 * w.len + 6, w.beam], feet: false, speed: w.U });
        continue;
      }
      // (−1 less its jets' share of its weight, −3 less a rotor's: seatraffic.ts ourWake; its place where it is drawn)
      const rotor = w.len < -2.5,
        share = -w.len - (rotor ? 3 : 1);
      const c = this.ship.ready && this.shipPose ? shipToCamera(this.shipPose, this.lastShipLook[0], this.lastShipLook[1]).t : null;
      if (!c || share < 0.05) continue;
      const at = ahead.local([0, 1, 2].map((k) => c[0]! * ahead.cam.right[k]! + c[1]! * ahead.cam.up[k]! + c[2]! * ahead.cam.fwd[k]!));
      press = { from: at, span: w.beam, share, rotor, go: [w.U * Math.cos(yaw), w.U * Math.sin(yaw)] };
    }
    // (the flown craft set down on this world's water: a hull in it — controller/afloat.ts)
    const F = this.hullAfloat;
    if (F && F.world === this.nearSea?.world.id && !this.debugSkipShip)
      bodies.push({
        lat: F.lat,
        lon: F.lon,
        h: F.h,
        yaw: F.heading - Math.PI / 2,
        size: F.size,
        feet: false,
        speed: F.speed,
        glides: true,
      });
    const walker = this.character;
    const edm = this.nearSea?.world.id === "edmunds" ? this.nearSea.world : null;
    // (the spacecraft over Edmunds's sea: what their jets push down — the belly's, the main ones too when it hangs from them —, by the push
    // asked of them; carriers, planes and helicopters are the Earth's, above)
    const th = this.shipThrust;
    if (edm && th && this.ship.ready && this.shipPose && !this.debugSkipShip) {
      const { S, t } = shipToCamera(this.shipPose, this.lastShipLook[0], this.lastShipLook[1]);
      const world = (c: readonly number[]) =>
        ahead.local([0, 1, 2].map((k) => c[0]! * ahead.cam.right[k]! + c[1]! * ahead.cam.up[k]! + c[2]! * ahead.cam.fwd[k]!));
      const share = Math.min(world(shipAxis(S, [th.force[0], th.force[1], th.force[2] + th.throttle]))[1], 1);
      if (share > 0.03) press = { from: world(t), span: SPACE_SPAN_M, share, rotor: false };
    }
    if (walker?.active && walker.body === (edm ? "edmunds" : "earth")) {
      const g = cartToGeodetic(edm?.a ?? WGS84_A, edm?.f ?? WGS84_F, walker.q);
      bodies.push({ lat: g.lat, lon: g.lon, h: g.h - (edm ? 0 : geoidN(g.lat, g.lon)), yaw: 0, size: [0.5, 1.8, 0.4], feet: true });
    }
    return { bodies, press };
  }
  /** What there is to hear of the sea from the view — the Earth's, Edmunds's — (audio/sea-voice.ts): the near sea's own breakers, or the open sea's chop alone. */
  seaHeard(): SeaHeard | null {
    const H = this.seaHere,
      S = this.seaSurf;
    if (H?.world === "edmunds" && this.lastNear) {
      const up = patchGeodetic(this.lastNear, 0).h * (this.edmundsSea?.a ?? 6.371e6),
        near = up < 400 && this.nearSea?.world.id === "edmunds" ? this.nearSea.heard() : null,
        w = this.seaState;
      return near && w ? { ...near, up, hs: Math.hypot(w.wind.hs, w.swell.hs), wind: H.U } : null;
    }
    if (!H || H.world || !S || !(H.weight > 0) || S.hc > 400 || !this.earthGroundOf) return null;
    const st = this.seaState,
      rest = { up: S.hc, hs: st ? Math.hypot(st.wind.hs, st.swell.hs) : 0.2 * (H.U / 5) ** 2, wind: H.U };
    const near = this.nearSea?.heard();
    if (near) return { ...near, ...rest };
    // (no coast read here: over the water or not, asked twice a second at most)
    const now = performance.now(),
      W = this.seaUnder;
    if (now - W.at > 500) {
      const la = (H.lat * Math.PI) / 180,
        lo = (H.lon * Math.PI) / 180;
      W.at = now;
      W.sea =
        this.earthGroundOf([Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)], 2) - geoidN(la, lo) < seaTide() + 0.1;
      if (this.earthTiles.dryAt(la, lo)) W.sea = false;
    }
    return W.sea ? { breakers: [], edge: null, shore: null, under: S.hc < -0.3, ...rest } : null;
  }
  private seaUnder = { at: -1e9, sea: false };
  private nearSeaView(t: Target, s: Settings): NearSeaView | null {
    const near = this.lastNear,
      cam = this.lastCam,
      H = this.seaHere,
      S = this.seaSurf;
    const id = near && this.lastBodies[near.index]?.id;
    if (!near || !cam || !H) return null;
    const mPerM = 1476.625 * (s.massSolar || 1);
    let world: SeaWorld;
    if (id === "earth" && !H.world && S && !this.bodyRasterNow) world = this.earthSea;
    else if (id === "edmunds" && H.world === "edmunds" && this.bodyRasterNow) {
      const a = near.radius * mPerM;
      if (Math.abs((this.edmundsSea?.a ?? 0) - a) > 1) this.edmundsSea = edmundsWorld(a);
      world = this.edmundsSea!;
    } else return null;
    const earth = world.id === "earth";
    const quality = this.nearSeaQuality ?? s.nearSea;
    // (its materials read twenty-odd textures and nine buffers in a stage: a device made with less keeps the game's own sea)
    const L = this.device.limits;
    if (quality === "off" || (earth && !this.earthGroundOf)) return null;
    if (L.maxSampledTexturesPerShaderStage < 32 || L.maxStorageBuffersPerShaderStage < 9) return null;
    const g = patchGeodetic(near, world.f);
    // (over the sea now [m])
    const hc = earth ? S!.hc : g.h * near.radius * mPerM;
    const n = g.normal,
      e: Vec3 = [-Math.sin(g.lon), Math.cos(g.lon), 0],
      south: Vec3 = [Math.sin(g.lat) * Math.cos(g.lon), Math.sin(g.lat) * Math.sin(g.lon), -Math.cos(g.lat)];
    // (a direction of the camera's rest frame on the local axes)
    const local = (v: readonly number[]): Vec3 => {
      const b = near.axes.map((a) => a[0] * v[0]! + a[1] * v[1]! + a[2] * v[2]!) as Vec3;
      return [dot3(b, e), dot3(b, n), dot3(b, south)];
    };
    this.readKeyLight();
    const pre = preExposure(this.ev(s));
    // (under the temporal upsampling the water's point in the pixel is the one post.wgsl taau takes it at — craftOff, the same index, the
    // same way —: drawn at the pixels' centres and laid half a pixel off, it was blurred, 30 Dec 2026)
    const j = this.taauWanted(t) ? this.haltonNdc(t).map((x) => -x) : this.rasterHaltonNow ? this.haltonNdc(t) : [0, 0];
    const st = this.seaState,
      goes = (to: number): [number, number] => [Math.sin(to), -Math.cos(to)];
    const wind = goes(H.to).map((x) => x * H.U) as [number, number];
    const swell =
      st && st.swell.hs > 0.12
        ? [{ height: Math.min(st.swell.hs, 4.5), period: Math.min(Math.max(st.swell.tp, 4), 16), towards: goes(st.swell.to), spread: 12 }]
        : [];
    this.lastShipLook = [s.shipLookYaw, s.shipLookPitch];
    // (Edmunds's ground is white-balanced to its star part of the way: its sea too — trace.wgsl bodyLite)
    const key = this.keyLight?.rgb ?? [0, 0, 0],
      ll = 0.2126 * key[0]! + 0.7152 * key[1]! + 0.0722 * key[2]!,
      wb = key.map((x) => (earth || !(ll > 0) ? 1 : ll / Math.max(ll + (x - ll) * EDMUNDS_WB, 1e-30)));
    return {
      world,
      ...this.nearSeaMovers([e, n, south], { cam, local }),
      drawable: this.rasterLiteNow,
      lat: g.lat,
      lon: g.lon,
      h: hc + world.tide(),
      tide: world.tide(),
      camera: {
        right: local(cam.right),
        up: local(cam.up),
        ahead: local(cam.fwd),
        fov: (s.fov * Math.PI) / 180,
        jitter: [(-j[0]! * t.width) / 2, (j[1]! * t.height) / 2],
      },
      time: this.seaFftT,
      now: this.frameMs(),
      sun: local(near.light),
      sunlight: key.map((x, i) => x * wb[i]! * pre) as Vec3,
      sea: {
        wind,
        swell,
        look: this.seaLook ?? (earth ? coastWater(coastKd(g.lat, g.lon)) : EDMUNDS_WATER),
        meadow: earth && inMediterranean(g.lat, g.lon) ? 1 : 0,
      },
      // (Edmunds's clouds are in the sky it mirrors, as they stand: no share of an overcast one to guess)
      weather: earth ? this.nearSeaWeather(hc) : { ...this.nearSeaWeather(hc), cover: 0 },
      clouds: earth ? null : this.edmundsClouds.sky,
      quality,
      scale: s.nearSeaRes,
      mPerM,
      probe:
        // (its image lies on the rest frame's own axes: trace.wgsl env, envX to envZ)
        this.probeScale > 0 && this.keyLight
          ? {
              texture: this.ship.envSpecTexture,
              axes: [local([1, 0, 0]), local([0, 1, 0]), local([0, 0, 1])],
              scale: this.probeScale,
              at: this.envAt,
            }
          : null,
      pre,
    };
  }
  /** the weather over the near sea, from the shaders' own figures (trace.wgsl wx; weather.ts weatherGpu) */
  private nearSeaWeather(h: number) {
    const f = this.paramsF,
      w = PARAMS.wx,
      weight = f[w]!;
    if (!(weight > 0)) return { cover: 0, veil: 0, rain: 0 };
    const cover = Math.max(f[w + 6]!, f[w + 10]!, f[w + 14]!) * weight,
      // (the fog lies on the sea: from over it, its own sheet hides the water already)
      fog = f[w + 2]! > 0 && h < f[w + 3]! - f[w + 16]! ? f[w + 2]! : 0;
    return { cover, veil: (f[w + 1]! + fog) * weight, rain: Math.min(f[w + 21]!, 1) * weight };
  }
  private lastShipLook: [number, number] = [0, 0];
  /** a measure's own water for the near sea; null: its world's */
  seaLook: NearSeaView["sea"]["look"] | null = null;
  private edmundsSea: SeaWorld | null = null;
  /** the Earth's sea, for the near sea (sea/world.ts) */
  private readonly earthSea: SeaWorld = {
    id: "earth",
    a: WGS84_A,
    f: WGS84_F,
    tide: seaTide,
    flat: false,
    source: {
      land: (lat, lon) => {
        const c = Math.cos(lat),
          q: Vec3 = [c * Math.cos(lon), c * Math.sin(lon), Math.sin(lat)];
        const own = this.tideMost > TIDAL_M ? this.earthTiles.heightAt(q, 2) : null;
        const h = own && own.rem < 1e-3 ? own.h : this.earthGroundOf!(q, 2) - geoidN(lat, lon);
        // (as low as the sea and the map has it dry — a polder, a quay awash —: land)
        return h <= LAND_M + seaTide() && this.earthTiles.dryAt(lat, lon) ? LAND_M + 0.05 + Math.max(seaTide(), 0) : h;
      },
      inland: (lat, lon) => this.earthTiles.lakeAt(lat, lon) === true,
      tidal: () => this.tideMost > TIDAL_M,
      // (the surveys' — shore-relief.ts —; their grid's land over the sea, 100 to 450 m a cell, tells nothing)
      depth: (lat, lon) => {
        const d = this.earthTiles.measuredDepth(lat, lon) ?? 0;
        return { depth: d, sure: d > 0.3 || (d !== 0 && seaTide() > 0.3 - d) ? 1 : 0 };
      },
    },
  };
  private encodeNearSea(enc: GPUCommandEncoder, t: Target, s: Settings, motion: () => GPUTexture) {
    const view = this.nearSeaView(t, s);
    if (!this.nearSea) {
      if (!view || view.h > 400) return;
      this.nearSea = new NearSeaLayer(this.device, view.world);
      setSeaBed((id, lat, lon) => (this.nearSea?.world.id === id ? this.nearSea.bedAt(lat, lon) : null));
      setSeaDepth((lat, lon) => this.earthTiles.measuredDepth(lat, lon));
      setSeaWave((id, lat, lon) => {
        // (Edmunds's: as far as its window goes — near-sea.ts waveAt)
        if (id !== "earth") return this.nearSea?.world.id === id ? this.nearSea.waveAt(lat, lon) : null;
        const S = this.seaHere?.world || this.nearSea?.world.id !== id ? null : this.seaHere;
        // (as far as its image goes: past it the waves are another sea's)
        return S && Math.hypot((lat * 180) / Math.PI - S.lat, ((lon * 180) / Math.PI - S.lon) * Math.cos(lat)) * 111_200 < 650
          ? (this.nearSea?.waveAt(lat, lon) ?? null)
          : null;
      });
    }
    if (view?.world.id === "earth") {
      // (its window's half, and a step more)
      this.earthTiles.holdDepths(view.lat, view.lon, 1200);
      this.nearSea.groundStamp(this.earthTiles.stamp, view.now);
    }
    if (!this.nearSea.update(view) || !view || !this.frameSplit) return;
    this.craftMotionOn = true;
    // (the walker's and the grass's distance with the scene's: they stand in the water, not under it — the craft's is there already)
    const stands = this.characterRenderer.occluder;
    if (stands) this.layerDepth.mergeBox(enc, 3, t.sceneDepth, t.width, t.height, stands.depth, 0, 0, view.mPerM);
    // (the craft's shadows on it: none under a Sun at the horizon, none of craft that were not drawn this frame)
    const shadows =
      this.nearShadows && view.sun[1] > 0.03 && (s.ship || this.craftsShown)
        ? this.ship.encodeSeaShadow(enc, t.width, t.height, 1500)
        : null;
    this.nearSea.encode(
      enc,
      this.frameSplit,
      { width: t.width, height: t.height, hdr: t.hdr, moments: t.moments, sceneDepth: t.sceneDepth, motion, shadows },
      view,
      (label) => this.prof.pass(label),
      (f) => this.prof.guest(f),
    );
  }
  /** the raster's sub-pixel jitter: "gauss" — each ray its own, the raster unjittered —, or "halton" — one offset a frame
   *  for the raster's projection and its rays (trace.wgsl rasterJitter). Measured in motion (tests/e2e/raster-motion): the
   *  whole image moved half a pixel a frame and the history, reprojecting the pixels' centres, blurred it — 32.2 → 27.1 dB
   *  in the Alps, 38.5 → 37.4 at Tarifa —; kept as a switch for comparisons */
  rasterJitter: "halton" | "gauss" = "gauss";
  /** the raster's shading rays jittered by the Halton sequence this frame (post.wgsl taau: where they went) */
  private rasterHaltonNow = false;
  /**
   * The ground's detail at every pixel (RASTER_DETAIL — a switch for comparisons): the raster's shading is sparse (one pixel
   * in 4 to 64 a frame), its colour rebuilt between and carried by the temporal history; the orthophoto's albedo, cheap, is
   * read at every pixel each frame (trace.wgsl rasterAlbedo) and swapped in for the albedo of the pixels the colour came from
   * (post.wgsl resolve, temporal) — the light stays sparse, the texture sharp, as a converged view's.
   * Off by default (2026-10-25): in motion its swaps grained the ground and blotched it frame to frame, and the raster's way
   * forward is every pixel shaded each frame (docs/progress/raster-aaa/TERRE-UNREAL.md), where it brings nothing.
   */
  rasterDetail = false;

  /** the live view's eye over the Earth's ground [m] (0: not over it) */
  private liveEyeHM = 0;
  /** shadeLite this frame */
  private rasterLiteNow = false;
  /** shadeWater this frame (its water split from shadeLite) */
  private rasterWaterNow = false;
  /** the tracer's compiles queued or running (the specialised kernels, the general and quality ones, the LUTs' — main.ts's
   *  compile meter) */
  /** the shaders compiling now, as the player reads them (main.ts: the compile meter) — the kernel, and the scene's features
   *  that made its variant */
  /** the compiles running, by label, how many each — two of one label at once (the camera's tracer and a key compiled ahead,
   *  "the tracer" both): a set lost the label when the first ended, the loading said nothing while the second ran (13 Nov 2026,
   *  e2e voyage-prewarm: 35 s of Jupiter's tracer shown as no compile) */
  private compiling = new Map<string, number>();
  /** every tracer compile of the session, in order (compileReport) */
  private compileLog: { pipeline: string; key: number; startedAt: number; seconds: number; ok: boolean; beforeFirstImage: boolean }[] = [];
  /** each specialised pipeline's source size [KB] ("key:entry:quality") — the measure of its compile's work */
  private codeKB = new Map<string, number>();
  /** the cold compiles of the large kernels this session (main, env): their seconds and their source's KB — the pace */
  private pace = { s: 0, kb: 0 };
  /** when each key's realtime tracer started compiling [performance.now ms] */
  private mainStartedAt = new Map<number, number>();
  /** the mean specialised size of the realtime tracers made so far [KB] (null: none yet) */
  private meanMainKB(): number | null {
    let n = 0,
      sum = 0;
    for (const [id, kb] of this.codeKB)
      if (id.endsWith(":main:0")) {
        n++;
        sum += kb;
      }
    return n ? sum / n : null;
  }
  /**
   * The seconds left before the scene's own tracer is in (the "Compiling the ray tracer for this scene" stage), from the
   * pace of the large compiles this session — seconds per KB of specialised source, which is what DXC and Metal chew on —
   * and the size of this key's: null when nothing has been learnt yet (the first compile of a session: its stage tells how
   * long it has run instead) — docs/PLAN-LEAN-TRACER-KERNELS.md P2.
   */
  sceneCompileEta(): number | null {
    return this.keyCompileEta(this.featureKey, true);
  }
  /** a key's seconds left before its realtime kernel is in, by the session's pace (sceneCompileEta's): null with no pace yet;
   *  `covered`: a covering kernel counts as in (the scene's image is), not for a key compiled ahead (B4's calibration) */
  private keyCompileEta(key: number, covered = false): number | null {
    if (this.pace.kb <= 0 || !this.sourceSpecialise) return null;
    if (this.variants.get(key)?.rt || (covered && this.coveringVariant(key, "rt"))) return 0;
    // (its specialised size: known once its compile has started — the specialiser's worker made the source —, until then the mean
    // of the sizes seen. Was the source specialised here, on the main thread, for the estimate alone: 137 ms of kerr-mini's cold
    // launch, the parser and the pruning — PLAN-REGLAGES-MACHINES « Fin de B »)
    const kb = this.codeKB.get(`${key}:main:0`) ?? this.meanMainKB();
    if (kb === null) return null;
    const started = this.mainStartedAt.get(key);
    const ran = started !== undefined ? (performance.now() - started) / 1000 : 0;
    return Math.max(3, (kb * this.pace.s) / this.pace.kb - ran);
  }
  private noteCompile(pipeline: string, key: number, t0: number, ok: boolean) {
    this.compileLog.push({
      pipeline,
      key,
      startedAt: t0,
      seconds: (performance.now() - t0) / 1000,
      ok,
      beforeFirstImage: !this.firstFrameDoneAt,
    });
    if (this.compileLog.length > 400) this.compileLog.shift();
  }
  /** B4 — the calibration's keys ready now marked (as each live frame marks them), the next one started */
  private calibrationTick() {
    this.anticipation.frame(performance.now(), this.featureKey, (k) => !!this.variants.get(k)?.rt);
    this.pumpCalibration();
    if (this.menuTodo.length) this.pumpMenu();
  }
  /** The tracer's compiles so far (docs/PLAN-LEAN-TRACER-KERNELS.md P0): each pipeline (its entry, "(quality)" for the
   *  refining one, "general …" for the every-feature ones), its features key, when it started [performance.now ms], how
   *  long it took [s] — under ~5 s: out of the browser's shader cache —, whether it compiled, whether before the first
   *  image; and the totals. */
  compileReport() {
    const log = this.compileLog.map((c) => ({ ...c, cached: c.ok && c.seconds < 5 }));
    return {
      compiles: log,
      count: log.length,
      cold: log.filter((c) => !c.cached).length,
      seconds: log.reduce((a, c) => a + c.seconds, 0),
      pending: this.compilesPending,
      firstFrameDoneAt: this.firstFrameDoneAt,
    };
  }
  /** (PLAN-RENDU-VIDEO-AAA RV1) the parts the last frame drew with a nearer key's kernel or not at all, while their own compiles */
  private standInsNow = new Set<string>();
  /**
   * PLAN-RENDU-VIDEO-AAA RV1 — whether the last frame is the scene's whole image as far as the GPU's code goes: no pipeline compiling
   * anywhere on the device (the tracer's cascade, the scenery's raster, the craft, the far layer, the water, the clouds — gpu-pipelines.ts),
   * none queued (the tracer's variants' queue), and the parts drawn by a stand-in. `complete`: nothing compiling and none queued — a
   * stand-in drawn with nothing compiling stays (no compile will replace it: said in `standIns`, not waited for). The data's side is the
   * world's (studio/readiness.ts). Read after the frame (its completion).
   */
  frameCompleteness(): { complete: boolean; compiling: string[]; standIns: string[]; failed: string[] } {
    const compiling = [...new Set([...this.compilingNow, ...pipelinesPending(this.device)])];
    const queued = this.variantQueue.pending;
    if (queued > 0) compiling.push(`${queued} queued`);
    return { complete: compiling.length === 0, compiling, standIns: [...this.standInsNow], failed: pipelinesFailed(this.device) };
  }
  /**
   * PLAN-REGLAGES-MACHINES M2 (9 Dec 2026) — every pipeline and shader module the device made since its creation (gpu-pipelines.ts):
   * counts, WGSL size, time, and the last 1 500 with when [ms, the page's clock] and their label; `since`: the log from then on. Read
   * against Safari's GPU process on the iPad, which grows when the scenery appears.
   */
  pipelineCensus(since = 0): PipelineCensus | null {
    return pipelineCensus(this.device, since);
  }
  get compilingNow(): string[] {
    const out = [...this.compiling.keys()];
    if (this.generalCompile.state === "pending") out.push(t("the general tracer"));
    if (this.qualityCompile.state === "pending") out.push(t("the refining tracer"));
    if (this.lutCompile.state === "pending" || this.lutQCompile.state === "pending") out.push(t("the far field"));
    return out;
  }
  private compileLabel(key: number, entry: string, quality: boolean): string {
    const names: Record<string, string> = {
      main: quality ? t("the refining tracer") : t("the tracer"),
      env: t("the light probe"),
      lut: t("the far field"),
      aerial: t("the aerial perspective"),

      shadeMark: t("the ground's rays"),
      shadeLite: t("the ground's material"),
      shadeLiteBare: t("the ground's material"),
      shadeLiteUnder: t("the ground's material"),
      shadeLiteFinish: t("the ground's material"),
      shadeLiteLight: t("the ground's material"),
      shadeLiteLightBare: t("the ground's material"),
      shadeWater: t("the water"),
      shadeStars: t("the stars"),
      discs: t("the sky's discs"),
      clouds: t("the clouds"),
    };
    const f = [
      [8192, t("scenery")],
      [4096, t("surfaces")],
      [1024, t("weather")],
      [256, t("runways")],
      [2048, t("eclipses")],
      [16384, t("auroras")],
    ]
      .filter(([b]) => (key & (b as number)) !== 0)
      .map(([, n]) => n as string);
    return f.length ? `${names[entry] ?? entry} (${f.join(", ")})` : (names[entry] ?? entry);
  }
  get compilesPending() {
    const busy = [this.generalCompile, this.qualityCompile, this.lutCompile, this.lutQCompile].filter((r) => r.state === "pending").length;
    return this.variantQueue.pending + busy;
  }
  /** the raster's ground drawn by shadeLite this frame (main.ts: its scale held, not the governor's) */
  get rasterLiteActive() {
    return this.rasterLiteNow;
  }
  /** RASTER_DETAIL this frame */
  private rasterDetailNow = false;
  /** the world's trees as raster instances (system/scenery-raster.ts), made the first time the raster pipeline has them */
  private sceneryRaster: SceneryRaster | null = null;
  /** PLAN-J8 J8-4: the far buildings' layer (building-far.ts) — made with the scenery's raster; `farBuildingsOn` false: not drawn.
   *  On by default since Sam's decision of 16 Nov 2026 (~16:10 UTC, on the second lot's captures: quads under 8 px) */
  private buildingFar: BuildingFar | null = null;
  /** a node of the drawn ground as its bake has it (terrain-cache.ts terrainCacheShader: the height over HALF the grid's step —
   *  terrainWindowParams — and, over a survey, the finest held there), less the far levels' overground (I6: a city's roofs, a wood's crowns
   *  — a building on them would stand twice as high): latitude, longitude [rad], step [m] → over the ellipsoid [m] */
  private readonly drawnNode: NodeHeight = (lat, lon, step) => {
    const c = Math.cos(lat);
    const q: Vec3 = [c * Math.cos(lon), c * Math.sin(lon), Math.sin(lat)];
    const foot = step / 2;
    const h = this.earthGroundOf!(q, foot);
    const fine = this.earthTiles.heightAt(q, 1);
    if (!(fine.rem < 1e-4 && fine.res < SURVEY_RES)) return h;
    // (never under the sea's level, as the bake's seaClamp: a polder is drawn at it)
    return Math.max(h + fine.h - Math.max(this.earthTiles.heightAt(q, foot).h, 0), Math.min(h, geoidN(lat, lon) + seaTide()));
  };
  /** the grids that draw the ground now, the finest first — the zoom's among them —, for what stands on it far off (BuildingFar.ground) */
  private farGroundNow(fovDeg: number): BuildingFar["ground"] {
    const C = this.terrainSurfaceCache,
      first = this.terrainRasterLevel;
    if (!C || !this.earthGroundOf || first < 0) return null;
    const grids: DrawnGrid[] = [];
    const zoom = this.terrainZoom?.place;
    for (let level = first; level <= TERRAIN_CACHE_RING_LAST; level++) {
      const window = C.levelWindow(level);
      if (window) grids.push({ level, window });
      if (level === ZOOM_LEVEL && zoom?.window && zoom.gone === 0) grids.push({ level, window: zoom.window, rim: ZOOM_RIM });
    }
    return {
      grids,
      node: this.drawnNode,
      changes: this.earthTiles.changes,
      pixel: (2 * Math.tan((fovDeg * Math.PI) / 360)) / Math.max(1, (this.context.canvas as HTMLCanvasElement).height),
      whole: !!this.film || !!this.offline,
    };
  }
  /** the trees on the ground as it is drawn (tree-feet.ts), made with the trees' raster */
  private treeFeet: TreeFeet | null = null;
  /** (a lever — the A/B's) the trees past the 9.5 m grid on the ground drawn; false: on the survey, as before 2 Jan 2027 */
  treeFeetOn = true;
  /** whether this frame set them (else the ground is traced: the survey's again) */
  private treeFeetNow = false;
  private treeGroundNow(): TreeGround | null {
    const C = this.terrainSurfaceCache,
      first = this.terrainRasterLevel;
    if (!C || first < 0) return null;
    const grids: DrawnGrid[] = [];
    for (let level = first; level <= TERRAIN_CACHE_RING_LAST; level++) {
      const window = C.levelWindow(level);
      if (window) grids.push({ level, window });
    }
    const zoom = this.terrainZoom?.shown() ?? null;
    if (zoom) grids.push({ level: ZOOM_LEVEL, window: zoom.window, rim: ZOOM_RIM });
    return { grids, baked: C.baked, fading: C.fadingNow(), zoom, sea: (lat, lon) => geoidN(lat, lon) + seaTide() };
  }
  farBuildingsOn = true;
  private farEye: EyeState | null = null;
  /** the live view's place on the Earth [° WGS84] (the far layer's eye), null off it — a recording's route (PLAN-RENDU-VIDEO-AAA RV8) */
  get viewGeo(): { lat: number; lon: number } | null {
    return this.farEye ? { lat: this.farEye.lat, lon: this.farEye.lon } : null;
  }
  /** (the far layer's) under this projected size [px] a building one quad (8, Sam's decision; 0 boxes all) */
  set farQuadPx(px: number) {
    if (this.buildingFar) this.buildingFar.quadPx = px;
    this.farQuadPxWant = px;
  }
  get farQuadPx() {
    return this.buildingFar?.quadPx ?? this.farQuadPxWant;
  }
  private farQuadPxWant = 8;
  /** (the far layer's) its buildings drawn with their own materials (PLAN-J8 J8-A: their roof's and walls' from the record, the near
   *  mesh's colours; on by default again ~18:28 UTC: the night's white squares are a transient after a jump to night, the generic look's
   *  too — PROBLEMES); false: generic, a near building's without a leaf */
  set farMaterials(on: boolean) {
    if (this.buildingFar) this.buildingFar.materials = on;
    this.farMaterialsWant = on;
  }
  get farMaterials() {
    return this.buildingFar?.materials ?? this.farMaterialsWant;
  }
  private farMaterialsWant = true;
  /** (the far layer's) its GPU pool's budget [MiB] (72 by default — FAR_BUDGET_BYTES, Sam's « ok 72 »; PLAN-J8 J8-A's measure 2 at ~96, all
   *  Paris resident, once): set, the layer made again — its cells asked again from the preparation pool's cache */
  set farBudgetMiB(mib: number) {
    const b = Math.max(1, Math.round(mib)) * 1024 * 1024;
    if (b === this.farBudgetBytes) return;
    this.farBudgetBytes = b;
    this.buildingFar?.dispose();
    this.buildingFar = null;
    this.streetFar?.dispose();
    this.streetSceneUnlisten?.();
    this.streetSceneUnlisten = null;
    this.streetFar = null;
  }
  get farBudgetMiB() {
    return this.farBudgetBytes / (1024 * 1024);
  }
  private farBudgetBytes = FAR_BUDGET_BYTES;
  /** PLAN-REGLAGES-MACHINES M2 (settings.lightScenery "on" — the player's yes, D23): the far layers' reach and budget a small machine's */
  private lightScenery = false;
  private lightSceneryWas = false;
  /** PLAN-J8 J8-L: the far street lamps (street-far.ts) — the street cells within 12 km, their heads drawn at night as the near ones' (on
   *  with the far layer; false: none) */
  farLampsOn = true;
  private streetFar: StreetFar | null = null;
  private streetWarmKey = "";
  /** (review A3) the near scene's listener on the streets' pool */
  private streetSceneUnlisten: (() => void) | null = null;
  /** (the far lamps') what is resident: cells, lamps, the pool's blocks; the cells wanted, those missing */
  farLamps() {
    return this.streetFar?.stats() ?? null;
  }
  /** PLAN-J8 J8-8 lot (2): the near buildings drawn from their mesh cells (near-meshes.ts — kerr-mesh-v1, within ~2 km of the eye; the
   *  far layer leaves those cells to them). Off by default until the lot is whole (their exact material — lot 2b —, contacts and
   *  shadows — lot 3 —, the near scene without buildings — lot 4): a lever to see and measure them. Off: their reserve let go */
  set nearCellsOn(on: boolean) {
    this.nearCellsWant = on;
    if (!on) {
      this.nearMeshes?.dispose();
      this.nearMeshes = null;
      setNearBuildingsContact(null);
      setNearBuildingsSolids(null);
      this.buildingFar?.setHidden(new Set(), performance.now());
    }
    // (lot 2b: their records' region in the scenery buffer — asked while on, let go off)
    this.earthScenery.setRegion(on ? NEAR_REGION_BYTES : 0);
  }
  get nearCellsOn() {
    return this.nearCellsWant;
  }
  /** PLAN-GIS-VIEWER-AAA G4-3D: the game's buildings under the GIS viewer's objects (system/building-masks.ts) — the masks changed,
   *  the cells they touch (`keys`) put again, near and far, with them */
  remaskBuildings(keys: ReadonlySet<string>) {
    this.nearMeshes?.remask(keys);
    this.buildingFar?.remask(keys);
    this.streetFar?.remask(keys);
    // (and the far levels' overground — the IGN's surface model on the relief, a tower's own silhouette in it —: cut there too)
    this.overgroundRemasked += this.earthTiles.remaskOverground();
  }
  /** the relief tiles put again for the masks (their overground cut or restored) since the start — state().gis.models */
  overgroundRemasked = 0;
  /** the buildings left out under the GIS objects now: near (mesh cells), far (records) */
  maskedBuildings() {
    return {
      near: this.nearMeshes?.maskedCount() ?? 0,
      far: this.buildingFar?.maskedCount() ?? 0,
      farLamps: this.streetFar?.maskedCount() ?? 0,
      nearLamps: this.earthScenery.stats().lampsMasked,
      turbines: this.earthScenery.stats().turbinesMasked,
      trees: this.earthScenery.stats().treesMasked,
    };
  }
  /** on by default since Sam's decision of 17 Nov 2026 (J8-A flown strict with them); the page's hash `nearCells=0`: off from the start
   *  (the e2e that check the near scene's own buildings) */
  private nearCellsWant = new URLSearchParams(globalThis.location?.hash.slice(1) ?? "").get("nearCells") !== "0";
  private nearMeshes: NearMeshes | null = null;
  /** PLAN-J8 J8-8b lot (2): the near scene's forest assembled from its prepared cells (kerr-forest-v1 — forest-assembly.ts) where they are
   *  in the cache (an offline zone's; the forest pool's — asked round the eye with forestPoolOn), the rest decided as before. On by default
   *  since 17 Nov 2026 (J8-A green on kerr-mini with it: Paris, Toulon-Hyères, the low tracks, day and night, strict); the page's hash
   *  `forestCells=0`: off from the start */
  forestCellsOn = new URLSearchParams(globalThis.location?.hash.slice(1) ?? "").get("forestCells") !== "0";
  private forestWantAt: { lat: number; lon: number; t: number } | null = null;
  /** (with forestCellsOn) the forest pool asked for the cells round the eye — off: the cells an offline zone prepared alone (17 Nov
   *  2026: the pool's cells, made outside a zone, have no canopy — left out by a scene that has the IGN's, its work wasted, two workers
   *  at ~0.45 s a cell beside the scene's on the M1 Max) */
  forestPoolOn = false;
  /** PLAN-J8 J8-VB VB4: the parked cars — the street cells' places (kerr-street-v3, the approaches' data) within 900 m of the near
   *  scene's centre, each a car at rest of car-shapes.ts's (no bus, its lamps dark). On by default (Sam: all of J8-VB before the big
   *  e2e — not measured); the page's hash `parkedCars=0`: off from the start */
  /** PLAN-J8 J8-VB VB7: the junctions' furniture of the street cells (kerr-street-v3, the approaches' inferred data) within 900 m of
   *  the near scene's centre — stop and yield lines and crossings painted on the road, signals and guardrails as solids. On by default
   *  (not measured); the page's hash `furniture=0`: off from the start */
  /** PLAN-J8 J8-RP RP2: the near scene's roads within 2.5 km drawn from the street cells (kerr-street-v4 — the BD TOPO's axis and measured
   *  width, their markings the cells') in place of OpenMapTiles' where a cell is cached (France: the far lamps' pool and the zones fill
   *  them). On by default (not measured); the page's hash `cellRoads=0`: off from the start */
  cellRoadsOn = new URLSearchParams(globalThis.location?.hash.slice(1) ?? "").get("cellRoads") !== "0";
  furnitureOn = new URLSearchParams(globalThis.location?.hash.slice(1) ?? "").get("furniture") !== "0";
  parkedCarsOn = new URLSearchParams(globalThis.location?.hash.slice(1) ?? "").get("parkedCars") !== "0";
  /** PLAN-CLOTURES-PISCINES-AAA CP3 (a lever — the A/B's): the walls, fences, hedges and pools of Overture's base theme within 900 m
   *  (1 300 m in the high mode) × the detail's reach of the near scene's centre. On by default; the page's hash `barriers=0`: off */
  barriersOn = new URLSearchParams(globalThis.location?.hash.slice(1) ?? "").get("barriers") !== "0";
  /** CP6 (a lever — the A/B's): over France, the walls, fences and hedges made plausible from the cadastre's built plots where OSM maps
   *  none (plausible-barriers.ts). On by default; the page's hash `barriers=osm`: OSM's alone */
  barriersPlausibleOn = new URLSearchParams(globalThis.location?.hash.slice(1) ?? "").get("barriers") !== "osm";
  /** (3 Dec 2026, a lever — the A/B's) the famous bridges a survey publishes drawn from its mesh — the Luxembourg viaducts from the
   *  ACT's LOD3 (notable-mesh.ts) — in place of their parametric parts. On by default; the page's hash `surveyedBridges=0`: off */
  surveyedBridgesOn = new URLSearchParams(globalThis.location?.hash.slice(1) ?? "").get("surveyedBridges") !== "0";
  /** (the near mesh cells') what is resident: cells, buildings, triangles, the pools' blocks; the cells wanted, those missing */
  /** PLAN-J8 §0 criterion 1, the drawn side: the building cells drawn now — the far layer's (not left to the near meshes) and the
   *  near meshes' — ([] for a layer not made) */
  drawnBuildingCells(): { x: number; y: number }[] {
    return [...(this.buildingFar?.drawnCells() ?? []), ...(this.nearMeshes?.drawnCells() ?? [])];
  }
  /** (25 Nov 2026 — a lever, the ABBA's) the water's mirror of the near cells' buildings (near-meshes.ts mirrorOn, trace.wgsl nearMirror) */
  get nearMirrorOn() {
    return this.nearMeshes?.mirrorOn ?? false;
  }
  set nearMirrorOn(on: boolean) {
    if (this.nearMeshes) this.nearMeshes.mirrorOn = on;
  }
  nearCells() {
    return this.nearMeshes?.stats() ?? null;
  }
  /** (the far layer's) what is resident and what the last cull drew (boxes, quads — read back) */
  async farBuildings() {
    return {
      layer: this.buildingFar?.stats() ?? null,
      inView: this.sceneryRaster ? await this.sceneryRaster.farInView() : { boxes: 0, quads: 0 },
      pool: cellPool().stats(),
    };
  }
  /**
   * PLAN-J8 J8-0 (c), a measuring tool: `n` synthetic buildings' envelopes injected round a place [°] — evenly over the ring rMin …
   * rMax [m], on the bare ground (groundBare), half-sides 4–16 m, heights 6–30 m, any heading (a seeded draw: the same for the same
   * arguments) — drawn as the far layer of J8-4 will be (SceneryRaster.setBench: culled by the GPU, a pixel at least, solid in the
   * visibility with a real building's material, all into the buildings' shadow map); n 0: off. Their frame the drawn scene's: set
   * again after the scene moves. Returns why not, or null.
   */
  async envelopeBench(o: {
    lat: number;
    lon: number;
    n: number;
    rMin?: number;
    rMax?: number;
    seed?: number;
    /** under this projected size [px] an envelope one quad facing the camera, not a box (0: boxes all) */
    lodPx?: number;
  }): Promise<string | null> {
    const R = this.sceneryRaster,
      sc = this.earthScenery;
    if (!R) return "no scenery raster";
    if (!o.n) {
      await R.setBench(null);
      return null;
    }
    const box = sc.drawnBox();
    if (!box || sc.buildingLeaf < 0) return "no scene with a building drawn";
    const frame = sceneryFrame(box.lat, box.lon);
    const rMin = o.rMin ?? 2000,
      rMax = o.rMax ?? 15000;
    let seed = (o.seed ?? 1) >>> 0 || 1;
    const rnd = () => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return (seed >>> 0) / 4294967296;
    };
    const env = new Float32Array(o.n * 8);
    const cosL = Math.cos((o.lat * Math.PI) / 180);
    for (let i = 0; i < o.n; i++) {
      const r = Math.sqrt(rMin * rMin + rnd() * (rMax * rMax - rMin * rMin)),
        a = rnd() * 2 * Math.PI;
      const lat = o.lat + (r * Math.cos(a)) / 111320,
        lon = o.lon + (r * Math.sin(a)) / (111320 * cosL);
      const g = groundBare("earth", bodyFixedOf("earth", lat, lon, 0));
      const p = localPoint(frame, lat, lon, g);
      env.set([p[0], p[1], p[2], rnd() * Math.PI, 4 + 12 * rnd(), 4 + 12 * rnd(), 6 + 24 * rnd(), sc.buildingLeaf], i * 8);
    }
    await R.setBench(env, o.lodPx ?? 0);
    return null;
  }
  /** (the bench's) its envelopes in view at the last cull; its parts left out (1 culling, 2 visibility, 4 shadow) */
  benchInView() {
    return this.sceneryRaster?.benchInView() ?? Promise.resolve(0);
  }
  /** (the bench's) of those in view at the last read, the quads */
  get benchQuads() {
    return this.sceneryRaster?.benchQuads ?? 0;
  }
  set benchSkip(v: number) {
    if (this.sceneryRaster) this.sceneryRaster.benchSkip = v;
  }
  get benchSkip() {
    return this.sceneryRaster?.benchSkip ?? 0;
  }
  /** the trees' and buildings' shadow map (system/tree-shadow.ts, drawn by the scenery raster): the device binds it; a switch
   *  for comparisons (off: the rays towards the Sun, as before) */
  private treeShadow = false;
  treeShadowOn = true;
  /** the trees' shadow map's redraws since the page started (a measure: their rate in flight) */
  tsmDraws = 0;
  /** Q4 L2a — the ground's ambient occlusion (system/gtao.ts): bound on this device, its pass, its stand-in; gtaoOn the switch */
  private gtaoBound = false;
  /** (Q7 L8) the ground's detail scans: bound, their texture */
  private detailBound = false;
  detail: DetailScans | null = null;
  gtao: Gtao | null = null;
  private gtaoDummy: GPUTexture | null = null;
  /** off by default (measured, docs/progress/refraction-horizons/Q4.md L2a: invisible in the image, halos at the silhouettes,
   *  0.6–1.3 ms) */
  gtaoOn = false;
  private gtaoWasOn = false;
  gtaoStrength = 1;
  /** the least projected radius [px] of a tree the raster draws (system/scenery-raster.ts: smaller ones left to the ground's
   *  imagery — micro-triangles); 0 every one */
  get treeMinPx() {
    return this.sceneryRaster?.minPx ?? 2.5;
  }
  set treeMinPx(px: number) {
    if (this.sceneryRaster) this.sceneryRaster.minPx = px;
  }
  private tsmTex: GPUTexture | null = null;
  /** the map's frame as drawn (its content's), the next one asked, the scenery's revision it was drawn from */
  private tsmFrame = new Float32Array(16);
  private tsmNext = new Float32Array(16);
  private tsmOff = new Float32Array(16);
  private tsmAsk = new Float32Array(16);
  private tsmValid = false;
  private tsmRedraw = false;
  private tsmRevision = -1;
  private tsmRevisionNext = -1;
  private tsmNearKey = "";
  private tsmNearKeyNext = "";
  /** (J9) the camera at the near trees' last shadow drawing (scenery frame), its count, the fade's settling time [ms] */
  private tsmNearCam: number[] | null = null;
  private tsmNearBase = "";
  private tsmNearEpoch = 0;
  private tsmNearSettleAt = 0;
  private tsmTableOn = false;
  private tsmDrawn = false;
  /** the relief's shadow map drawn this frame (encodeSunShadow): its frame cleared otherwise — not the last one's read */
  private sunDrawn = false;
  /** Cached body-from-the-Sun bake on Edmunds when camera position & sun direction are unchanged (0 ms steady-state). */
  private bodySunCache: { id: string; e: Vec3; L: Vec3; H: number } | null = null;
  /** The Sun's view for the trees' shadow map in the scenery's frame (its axes and the camera in it: `scp`, P.scenery): right,
   *  up, towards the Sun — each with its half-extent —, the centre (the camera, snapped to the map's texels: no shimmer as it
   *  moves), drawn or not (the Sun up). */
  private treeShadowFrame(scp: Float32Array): Float32Array {
    const near = this.lastNear;
    const f = this.tsmAsk;
    f.fill(0);
    if (!near || !this.treeShadow || !this.treeShadowOn) return f;
    // (towards the incident Sun — R3: the shadows the ground's light casts, the disc's own refraction lifted in)
    const Le = this.incidentNow ?? near.axes.map((a) => a[0]! * near.light[0]! + a[1]! * near.light[1]! + a[2]! * near.light[2]!);
    const dot = (o: number) => Le[0]! * scp[o]! + Le[1]! * scp[o + 1]! + Le[2]! * scp[o + 2]!;
    let L = [dot(0), dot(4), dot(8)];
    const ll = Math.hypot(...L) || 1;
    L = L.map((x) => x / ll);
    // (T6: kept down to 0.3° — under 1.7° the trees' and buildings' shadows were cut, the low Sun's longest; the map's depth
    // ±3 km along the Sun holds a 15 m tree's 2.9 km shadow at 0.3°)
    if (L[2]! < 0.005) return f;
    let r = [L[1]!, -L[0]!, 0];
    const rl = Math.hypot(...r);
    r = rl < 1e-6 ? [1, 0, 0] : r.map((x) => x / rl);
    const u = [r[1]! * L[2]! - r[2]! * L[1]!, r[2]! * L[0]! - r[0]! * L[2]!, r[0]! * L[1]! - r[1]! * L[0]!];
    const H = TREE_SHADOW_HALF_M;
    // (the centre on a grid of 128 m in the Sun's plane: the frame steady while the camera moves within it — drawn again
    // when it jumps, kept between)
    // (a whole number of the map's texels: after a jump its texels on the same lattice — no shadow's edge moving)
    const texel = Math.round(128 / ((2 * H) / TREE_SHADOW_N)) * ((2 * H) / TREE_SHADOW_N);
    const cam = [scp[12]!, scp[13]!, scp[14]!];
    const cr = cam[0]! * r[0]! + cam[1]! * r[1]! + cam[2]! * r[2]!;
    const cu = cam[0]! * u[0]! + cam[1]! * u[1]! + cam[2]! * u[2]!;
    const sr = Math.round(cr / texel) * texel - cr,
      su = Math.round(cu / texel) * texel - cu;
    // (and along the Sun too, by 128 m within its ±3 km of depth — PLAN-J4 J4-5, 15 Nov 2026: left unsnapped, the centre's part along
    // the Sun followed the camera, a metre's change redrew the map — every frame in flight, +2.8 ms over the Maures on kerr-mini; its
    // A/B lever retired with that path, J4-R)
    const cl = cam[0]! * L[0]! + cam[1]! * L[1]! + cam[2]! * L[2]!;
    const sl = Math.round(cl / 128) * 128 - cl;
    const c = cam.map((x, i) => x + r[i]! * sr + u[i]! * su + L[i]! * sl);
    // (its depth ±3 km about the camera along the Sun: the ground below a mesa's rim, a low Sun's long reach — depth32float
    // keeps a millimetre over it)
    f.set([...r, H, ...u, H, ...L, TREE_SHADOW_DEPTH_M, ...c, 1]);
    return f;
  }
  /** the trees drawn as raster instances under earthPipeline "raster" (a switch for comparisons: off, the grid walked) */
  sceneryRasterOn = true;
  /** a measure lever (9 Dec 2026, the iPad's GPU loss): false keeps the scenery's code in the tracer's kernels but skips its
   *  walks at run time (P.scenery's on words at 0) — the image then wrong */
  sceneryTraceOn = true;

  /** a measure lever (9 Dec 2026, the iPad's GPU loss): false never asks for the scenery's kernel bit (8192) — its data still
   *  loaded and sent, its code out of every kernel, the scenery not drawn by the tracer */
  sceneryKernelOn = true;

  /** the trees' proxies' detail (system/scenery-raster.ts SceneryRasterLod; a switch for comparisons) */
  get sceneryRasterLod(): SceneryRasterLod {
    return this.sceneryRaster?.getLod() ?? { ...SCENERY_RASTER_LOD };
  }
  set sceneryRasterLod(lod: SceneryRasterLod) {
    this.pendingSceneryLod = { ...this.sceneryRasterLod, ...lod };
    this.sceneryRaster?.setLod(this.pendingSceneryLod);
  }
  private pendingSceneryLod: SceneryRasterLod | null = null;
  /** Freeze automatic quality policy while a diagnostic adds its own GPU work (not the raster pipeline: the image itself). */
  get terrainRasterInspecting() {
    return this.terrainRasterDiagnostic;
  }
  /** the raster wanted and eligible for the last camera frame — the near Earth, a near body with relief —: its image is the raster's,
   *  which has no offline path (the Studio's converged frames, RV3, leave such a frame live) */
  get rasterInView() {
    return this.rasterEligibleNow;
  }
  /** the near Earth drawn by the raster pipeline in the last camera frame (main.ts: its render scale in motion) */
  get rasterPrimaryNow() {
    return this.rasterPrimaryOn;
  }
  /** Geometry inspector only; its metric depth does not yet replace the scene's occlusion depth. */
  get terrainRasterStats() {
    return {
      requested: this.terrainRasterRequested,
      primary: this.rasterPrimaryOn,
      rate: this.rasterRate,
      scenery: this.sceneryRaster?.stats() ?? null,
      ...this.terrainRaster?.stats(),
      zoom: this.terrainZoomStats,
    };
  }
  /** the ground's zoom grid (terrain-zoom.ts), null: no zoom yet — nothing of it exists */
  private terrainZoom: TerrainZoom | null = null;
  /** (a measure's lever) the grid allowed: off, the ground under a narrow field as before it */
  terrainZoomOn = true;
  /** (a measure's lever) the fine photographs where a zoom looks: off, round the camera alone */
  photoZoomOn = true;
  private zoomCalled = false;
  private zoomDrawn: ZoomDraw | null = null;
  /** the finer grid inside it, 9.6 m (terrain-zoom-fine.ts) */
  private terrainFine: TerrainZoomFine | null = null;
  /** (a measure's lever) the finer grid allowed */
  terrainFineOn = true;
  private fineAim: SeenGround | null = null;
  get terrainFineStats() {
    const z = this.terrainFine;
    return z
      ? {
          ready: z.ready,
          drawn: !!this.zoomDrawn?.finer,
          window: z.place.window && { ...z.place.window },
          aim: this.fineAim && { ...this.fineAim },
          share: z.place.share,
          gone: z.place.gone,
          moves: z.place.moves,
          bakes: z.bakes,
          frames: z.frames,
          indices: z.indexCount,
          bytes: z.bytes,
          tiles: { place: z.tiles.place, in: z.tiles.tiles.filter(Boolean).length, asked: z.tiles.asked, ended: z.tiles.ended },
        }
      : null;
  }
  get terrainZoomStats() {
    const z = this.terrainZoom;
    return z
      ? {
          ready: z.ready,
          drawn: !!this.zoomDrawn,
          window: z.place.window && { ...z.place.window },
          aim: z.aim && { ...z.aim },
          share: z.place.share,
          gone: z.place.gone,
          moves: z.place.moves,
          bakes: z.bakes,
          frames: z.frames,
          indices: z.indexCount,
          bytes: z.bytes,
        }
      : null;
  }
  private sightView(target: Target, s: Settings): SightView {
    const near = this.lastNear!,
      cam = this.lastCam!;
    const body = (v: readonly number[]) => near.axes.map((a) => a[0]! * v[0]! + a[1]! * v[1]! + a[2]! * v[2]!) as Vec3;
    const tanY = Math.tan((s.fov * Math.PI) / 360);
    return {
      eye: terrainRasterEye(near),
      right: body(cam.right),
      up: body(cam.up),
      fwd: body(cam.fwd),
      tanX: (tanY * target.width) / target.height,
      tanY,
    };
  }
  /**
   * The zoom grid of this frame (terrain-zoom.ts): under a narrow field, 38 m nodes where the view looks past the 38 m level's own ground.
   * Null — no zoom, near ground alone in sight, its pipelines compiling —: the ground as it always was, not a buffer made for it.
   */
  private zoomGrid(
    enc: GPUCommandEncoder,
    frame: Float32Array<ArrayBuffer>,
    level: number,
    window: TerrainWindow,
    rings: readonly TerrainRing[],
    target: Target,
    s: Settings,
  ): ZoomDraw | null {
    const near = this.lastNear,
      cam = this.lastCam,
      cache = this.terrainSurfaceCache;
    this.zoomCalled = this.terrainZoomOn && this.farGround && zoomField(this.zoomCalled, s.fov);
    // (and the fine photographs there, by the same readings — photo-aim.ts —: a new one at each)
    const sight = this.terrainZoom?.sight;
    if (!this.zoomCalled || !this.photoZoomOn || !sight?.reads) this.earthTiles.photoAim = null;
    else if (this.earthTiles.photoAim?.seen !== sight.seen) this.earthTiles.photoAim = { seen: sight.seen, all: sight.all };
    if (!near || !cam || !cache || (!this.zoomCalled && !this.terrainZoom)) return null;
    const at = (lv: number) => (lv === level ? window : (rings.find((r) => r.level === lv)?.window ?? null));
    const within = at(ZOOM_LEVEL);
    const over = ZOOM_OVER.map(at);
    const now = this.frameMs();
    const Z = (this.terrainZoom ??= new TerrainZoom(this.device, () => zoomRasterShader(terrainRasterShader(this.traceSource)), [
      { format: TERRAIN_RASTER_FORMAT },
      NO_MOTION,
      { format: TERRAIN_RASTER_ID_FORMAT },
    ]));
    const [o4, o5] = over;
    const can = this.zoomCalled && level <= ZOOM_LEVEL && !!o4 && !!o5;
    if (!can) Z.aim = null;
    else {
      // (the ground the last reading saw, but what is drawn as finely already, and what the two coarser levels do not hold all round)
      const S = Z.sight;
      const seen = S.seen.filter(
        (q) => !(within && windowHas(within, ZOOM_LEVEL, q.lon, q.lat, 16)) && windowHas(o5, ZOOM_OVER[1], q.lon, q.lat, 27),
      );
      if (S.reads) Z.aim = gridFor(seen, S.all, Z.place.window, ZOOM_LEVEL, (TERRAIN_CACHE_N - 1) / 2 - ZOOM_RIM[1]);
    }
    const ref =
      this.paramsF[69 * 4 + 3]! > 0.5 ? ([this.paramsF[69 * 4]!, this.paramsF[69 * 4 + 1]!, this.paramsF[69 * 4 + 2]!] as const) : null;
    const draws =
      !!o4 &&
      !!o5 &&
      level <= ZOOM_LEVEL &&
      Z.update(
        enc,
        now,
        Z.aim,
        [o4, o5],
        cache,
        ref,
        this.earthTiles.changes,
        `${this.earthMaps.tier}|${seaTide()}`,
        (lv) => TABLE_TERRAIN + TERRAIN_CACHE_HEADER + lv * TERRAIN_CACHE_NODE_VEC4S,
        () => this.prof.pass("terrain zoom grid"),
        this.filmOpening,
      );
    if (!draws) return null;
    const cv = this.context.canvas as HTMLCanvasElement;
    const w = Z.place.window!;
    const f = terrainRasterFrame(near, cam, w, ZOOM_LEVEL, target, { width: cv.width, height: cv.height }, "depth", s.fov, 1);
    // (the frame's jitter; its depth the 38 m level's own, before the coarser ones' — terrainRings)
    f[30] = frame[30]!;
    f[31] = frame[31]!;
    f[23] = f[23]! * (1 - 1e-5 * (ZOOM_LEVEL - level));
    return { grid: Z, window: w, frame: f, within, finer: this.fineGrid(enc, frame, f[23]!, w, within, cache, now, target, s) };
  }
  /** The finer grid inside the zoom's, where the view looks most, once its own tiles are in (terrain-zoom-fine.ts). */
  private fineGrid(
    enc: GPUCommandEncoder,
    frame: Float32Array<ArrayBuffer>,
    depth: number,
    parent: TerrainWindow,
    within: TerrainWindow | null,
    cache: TerrainCache,
    now: number,
    target: Target,
    s: Settings,
  ): ZoomDraw | null {
    const Z = this.terrainZoom!,
      S = Z.sight;
    const called = this.terrainFineOn && this.zoomCalled && this.earthTiles.filtered;
    if (!called && !this.terrainFine) return null;
    const F = (this.terrainFine ??= new TerrainZoomFine(
      this.device,
      () => fineRasterShader(zoomRasterShader(terrainRasterShader(this.traceSource))),
      [{ format: TERRAIN_RASTER_FORMAT }, NO_MOTION, { format: TERRAIN_RASTER_ID_FORMAT }],
      Z,
      new FineTiles(this.earthTiles.zoomSource),
    ));
    const want = called && Z.aim && S.reads ? fineFor(S.seen, S.all, F.place.window, parent, within) : null;
    F.tiles.step(now, want);
    // (its tiles not in yet: where it stood, or nowhere)
    if (!want || F.tiles.ended) this.fineAim = null;
    else if (F.tiles.has(want.lon, want.lat)) this.fineAim = want;
    F.frameParams = { all: this.paramsF as Float32Array<ArrayBuffer>, tiles: 69 * 4, z0: TILE_Z0, vec4s: TILE_PARAM_VEC4S };
    const drawn = F.update(
      enc,
      now,
      this.fineAim,
      [],
      cache,
      null,
      [],
      `${this.earthMaps.tier}|${seaTide()}`,
      () => 0,
      () => this.prof.pass("terrain zoom fine"),
      this.filmOpening,
    );
    const w = F.place.window;
    // (off the zoom grid's settled part, or over the camera's own 38 m ground: nothing for its edge to stand on)
    if (!drawn || !w || !fineHolds(w, parent) || fineMeets(w, within)) return null;
    const cv = this.context.canvas as HTMLCanvasElement;
    const f = terrainRasterFrame(
      this.lastNear!,
      this.lastCam!,
      w,
      FINE_LEVEL,
      target,
      { width: cv.width, height: cv.height },
      "depth",
      s.fov,
      1,
    );
    f[30] = frame[30]!;
    f[31] = frame[31]!;
    f[23] = depth * (1 + 1e-5);
    return { grid: F, window: w, frame: f, within: null };
  }

  /**
   * The main trace pass's bind group with the patch's distance texture drawn this frame. The other passes keep the
   * group with the empty one: a texture retired by a resize is never in a group they use.
   */
  private hintBindFor(t: Target, tex: GPUTexture): GPUBindGroup {
    if (t.hintBind?.tex !== tex)
      t.hintBind = {
        tex,
        bind: this.device.createBindGroup({ layout: this.traceLayout, entries: this.traceEntries(t, this.ship.envBuf, tex) }),
      };
    return t.hintBind.bind;
  }

  /** the incident Sun this frame (R3 — incidentSun), on the Earth's axes; null: the geometric one */
  private incidentNow: Vec3 | null = null;
  private incidentRow = new Float32Array(4);
  private incidentWritten = false;
  /** the incident Sun's lift (R3: a switch for comparisons — off, the geometric Sun lights the ground, as before) */
  incidentSunOn = true;
  /**
   * The incident Sun (R3, contract C0-5): the geometric direction (near.light, on the body's axes) lifted towards the zenith by
   * the refraction at the ground under the camera — the disc seen where the air bends it, the ground lit from there —, whole
   * at the horizon and below, faded out by 10° up (5′ there); null where there is no air drawn (refraction off, 120 km up).
   * One direction for the scene: 10 km off, the lift differs by less than the disc's pixel.
   */
  private incidentSun(near: ReturnType<typeof localPatch>, s: Settings): Vec3 | null {
    if (!near || !this.incidentSunOn || !s.refraction) return null;
    const g = patchGeodetic(near, WGS84_F);
    const h = g.h * WGS84_A;
    if (!(h < 120e3)) return null;
    const L = near.axes.map((a) => a[0]! * near.light[0]! + a[1]! * near.light[1]! + a[2]! * near.light[2]!) as Vec3;
    const up = g.normal;
    const sinE = L[0] * up[0] + L[1] * up[1] + L[2] * up[2];
    const e = Math.asin(Math.max(-1, Math.min(1, sinE)));
    const lift = incidentAltitude(e, Math.max(h, 0), this.refractivity(s)) - e;
    if (lift === 0) return L;
    let t = [up[0] - sinE * L[0], up[1] - sinE * L[1], up[2] - sinE * L[2]];
    const tl = Math.hypot(...t);
    if (tl < 1e-9) return L;
    t = t.map((v) => v / tl);
    const c = Math.cos(lift),
      sn = Math.sin(lift);
    return [L[0] * c + t[0]! * sn, L[1] * c + t[1]! * sn, L[2] * c + t[2]! * sn];
  }
  /** half the relief's shadow map's width [m], the depth's half-range [m], the near march's reach [m] */
  static readonly SUN_HALF_M = 10_000;
  /** the relief's shadow cascades' half-widths [m] (T6): 1.5 m and 9.8 m a texel */
  static readonly SUN_CASCADES_M = [1_500, 10_000];
  private sunOuts = Renderer.SUN_CASCADES_M.map(() => new Float32Array(16));
  private sunCascadeRows = new Float32Array(8);
  /** (T6) the cascades' key: the Sun's kept direction and their grid-snapped centres, the meshes' windows (Q6 I3 — the patch's
   *  and each ring's level and window: a window moved changes the ground drawn — its geomorphose by the window's edge, which level
   *  covers a place —; kept, the map's relief stood up to metres above the image's in the hollows: shadows in combs where nothing
   *  stands, in flight), and the heights' bakes — each one (Q6 I3: taken at most every half second before, the map half a second
   *  late on a bake in flight shaded the same combs, 2 series in 5; ~3 bakes a second at 140 m/s, 40 m up, over a loaded world:
   *  no more redraws than the windows' — a redraw at most a frame; `sunBakesEvery` [ms] the least time between two) */
  /** Q4 S1 — the scenery's buildings in the relief's cascades (encodeSunShadow; scenery-raster.ts encodeCascade): the switch, the
   *  scenery's params of this frame (set where its raster ran), the cascade's Sun's view in the scenery's frame */
  sceneryInCascades = true;
  private sunScp: Float32Array | null = null;
  private sunSceneryFrame = new Float32Array(16);
  private sunRevision(L: number[], centres: number[][]): string {
    const builds = this.terrainSurfaceCache?.stats().builds ?? 0;
    const now = this.frameMs();
    if (builds !== this.sunBuilds && now - this.sunBuildsAt >= this.sunBakesEvery) {
      this.sunBuilds = builds;
      this.sunBuildsAt = now;
    }
    return `${this.sunBuilds}|${this.sunMeshKey}|${this.sceneryInCascades && this.sunScp ? this.earthScenery.revision : -1}|${L.join(",")}|${centres.flat().join(",")}${this.sunEveryFrame ? `|${++this.sunEveryTick}` : ""}`;
  }
  /** (Q6m, a measure) the relief's cascades drawn again every frame — their key holding the frame's number */
  sunEveryFrame = false;
  private sunEveryTick = 0;
  /** the meshes' windows the cascades are drawn from this frame (encodeTerrainRasterVisibility); "": none kept (a measure — the
   *  windows left out of the key, as before Q6 I3: `sunWindowsInKey` false) */
  private sunMeshKey = "";
  sunWindowsInKey = true;
  /** the least time between two of the cascades' redraws for the heights' bakes [ms] (0: each bake; 500 before Q6 I3) */
  sunBakesEvery = 0;
  private sunBuilds = -1;
  private sunBuildsAt = 0;
  /** the Sun's direction the cascades were last drawn along (T6), and the camera's place then (the body's axes [m]) */
  private sunLKept: Vec3 | null = null;
  /** the cascades' axes (right, up in the Sun's plane) made with that kept direction: kept with it */
  private sunAxesKept: { r: number[]; u: number[] } | null = null;
  private sunCamDraw: number[] | null = null;
  static readonly SUN_DEPTH_M = 20_000;
  static readonly SUN_NEAR_M = 300;
  /**
   * The relief seen from the Sun (its shadow map), after this frame's patch: an orthographic view centred on the camera,
   * the Earth's axes — the Sun's direction near.light (camera rest frame) on the body's axes — and its table entries
   * (TABLE_SUN); off where it is not drawn.
   */
  private encodeSunShadow(enc: GPUCommandEncoder, drawn: boolean) {
    const near = this.lastNear;
    const tr = this.terrainRaster;
    let on = false;
    // (the incident Sun — R3 —, its row written every frame: shadeLite's light whether the map is drawn or not)
    const Li = this.incidentNow;
    this.incidentRow.set(Li ? [...Li, 1] : [0, 0, 0, 0]);
    this.device.queue.writeBuffer(this.bodyBuf, (TABLE_SUN + 5) * 16, this.incidentRow);
    this.incidentWritten = true;
    if (drawn && this.sunShadow && this.sunShadowOn && this.rasterPrimaryOn && near && tr) {
      let L = Li ?? (near.axes.map((a) => a[0]! * near.light[0]! + a[1]! * near.light[1]! + a[2]! * near.light[2]!) as Vec3);
      // (T6: the Sun's direction kept until it has turned 5e-5 rad — 0.003°, 0.7 s of its course; 2 m of shadow 20 km off —: the
      // cascades drawn again then, not every frame — drawn and read with the same one)
      const K = this.sunLKept;
      if (K && K[0] * L[0] + K[1] * L[1] + K[2] * L[2] > Math.cos(5e-5)) L = K;
      else {
        this.sunLKept = L;
        this.sunAxesKept = null;
      }
      const up = patchGeodetic(near, WGS84_F).normal;
      // (Q6m: the cascades' axes kept with the Sun's kept direction — made from the vertical at the camera, they turned with it as
      // the craft flew, 7e-7 rad a frame at 140 m/s: the camera's place along them — 6.4e6 m from the Earth's centre — moved some
      // metres a frame where it had not, the maps read metres off where they were drawn: the relief's own shadows in combs, three
      // frames after each redraw — the e2e ghost GH_COMBS's count, frame by frame)
      this.sunAxesKept ??= sunAxes(L, up);
      const { r, u } = this.sunAxesKept;
      const D = Renderer.SUN_DEPTH_M;
      // (T6: the cascades — ±1.5 km (1.5 m a texel), ±10 km —, each centred on the camera snapped to its texels' grid in the
      // Sun's plane: the camera's place on the body's axes in float64, the shadows' edges still while it moves)
      const g = patchGeodetic(near, WGS84_F);
      const cam = g.body.map((x) => x * WGS84_A);
      const cr = cam[0]! * r[0]! + cam[1]! * r[1]! + cam[2]! * r[2]!;
      const cu = cam[0]! * u[0]! + cam[1]! * u[1]! + cam[2]! * u[2]!;
      // (each centre on a grid of a tenth of its half-width, a whole number of texels: the cascade kept while the camera moves
      // within it — drawn again when it steps)
      // (the cascades' absolute centres along r and u, and the Sun's kept direction: their key — drawn again when one changes)
      const centres = Renderer.SUN_CASCADES_M.map((H) => {
        const texel = (2 * H) / TERRAIN_SUN_N;
        const grid = Math.max(1, Math.round((0.1 * H) / texel)) * texel;
        return [Math.round(cr / grid) * grid, Math.round(cu / grid) * grid];
      });
      Renderer.SUN_CASCADES_M.forEach((H, k) =>
        this.sunOuts[k]!.set([...r, H, ...u, H, ...L, D, centres[k]![0]! - cr, centres[k]![1]! - cu, 0, 0]),
      );
      on = tr.encodeSunShadow(
        enc,
        {
          params: this.paramBuf,
          table: this.bodyBuf,
          elevation: this.earthMaps.elev,
          tiles: this.earthTiles.texture,
          sampler: this.sampler,
        },
        this.sunOuts,
        (label, descriptor) => this.prof.pass(label, descriptor),
        // (the heights' bakes: a level baked again — new tiles —, the cascades drawn again)
        this.sunRevision(L, centres),
        // (Q4 S1: the buildings cast into the cascades — the city's shadows past the scenery's own map's ±900 m)
        this.sceneryInCascades && this.sunScp && this.sceneryRaster
          ? (pass, k) => {
              const sc = this.sunScp!,
                o = this.sunOuts[k]!;
              // (a vector of the Earth's axes on the scenery's: east, north, up)
              const toSc = (x: number, y: number, z: number) => [
                x * sc[0]! + y * sc[1]! + z * sc[2]!,
                x * sc[4]! + y * sc[5]! + z * sc[6]!,
                x * sc[8]! + y * sc[9]! + z * sc[10]!,
              ];
              const rs = toSc(o[0]!, o[1]!, o[2]!),
                us = toSc(o[4]!, o[5]!, o[6]!),
                ls = toSc(o[8]!, o[9]!, o[10]!);
              // (the cascade's centre: the camera moved along right and up — its depth's origin the camera, as the relief's)
              const c = [0, 1, 2].map((i) => sc[12 + i]! + rs[i]! * o[12]! + us[i]! * o[13]!);
              this.sunSceneryFrame.set([...rs, o[3]!, ...us, o[7]!, ...ls, o[11]!, ...c, 1]);
              this.sceneryRaster!.encodeCascade(pass, k, this.sunSceneryFrame);
            }
          : undefined,
      );
      if (on && tr.sunDrewNow) this.sunCamDraw = cam;
      // (read where they were drawn: each centre from the camera now, and the camera's step towards the Sun since — the maps'
      // depths are from the camera then)
      const cd = this.sunCamDraw ?? cam;
      const dzOff = (cam[0]! - cd[0]!) * L[0] + (cam[1]! - cd[1]!) * L[1] + (cam[2]! - cd[2]!) * L[2];
      const cascades = Renderer.SUN_CASCADES_M.map((H, k) => [centres[k]![0]! - cr, centres[k]![1]! - cu, H, dzOff]);
      if (on) {
        const H0 = Renderer.SUN_CASCADES_M[0]!,
          H1 = Renderer.SUN_CASCADES_M[Renderer.SUN_CASCADES_M.length - 1]!;
        this.sunTable.set([...r, H0, ...u, H0, ...L, D, 1, Renderer.SUN_NEAR_M, H1 * 0.98, 0, ...up, 0]);
        this.device.queue.writeBuffer(this.bodyBuf, TABLE_SUN * 16, this.sunTable);
        this.sunCascadeRows.set(cascades.flat());
        this.device.queue.writeBuffer(this.bodyBuf, (TABLE_SUN + 6) * 16, this.sunCascadeRows);
        this.sunFrame = this.frameStamp;
      }
    }
    if (!on && this.sunTableOn) this.device.queue.writeBuffer(this.bodyBuf, (TABLE_SUN + 3) * 16, new Float32Array(4));
    this.sunTableOn = on;
    this.sunDrawn = on;
  }

  /**
   * The cloud pass's history (post.wgsl cloudTemporal): this frame's march reprojected against the last frame's result with
   * the clouds' own depth, into the buffers the kernels read, then kept as the next frame's history. No temporal pass yet
   * (its camera uniform is the image's history's): this frame's march copied as it is.
   */
  private encodeCloudHistory(enc: GPUCommandEncoder, t: Target) {
    const size = { width: Math.ceil(t.width / 2), height: Math.ceil(t.height / 2) };
    const ta = t.temporal;
    if (!this.postCloudTemporal || !ta || !this.cloudHistoryOn) {
      enc.copyTextureToTexture({ texture: t.cloudCurA! }, { texture: t.cloudA! }, size);
      enc.copyTextureToTexture({ texture: t.cloudCurB! }, { texture: t.cloudB! }, size);
      t.cloudHistValid = false;
      this.cloudHistOk = false;
      return;
    }
    this.cloudCT ??= this.device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    if (t.cloudTemporalBind?.buf !== ta.buf)
      t.cloudTemporalBind = {
        buf: ta.buf,
        bind: this.device.createBindGroup({
          layout: this.postCloudTemporal.getBindGroupLayout(0),
          entries: [
            { binding: 21, resource: { buffer: ta.buf } },
            { binding: 40, resource: t.cloudCurA!.createView() },
            { binding: 41, resource: t.cloudCurB!.createView() },
            { binding: 42, resource: t.cloudHistA!.createView() },
            { binding: 43, resource: t.cloudHistB!.createView() },
            { binding: 44, resource: t.cloudA!.createView() },
            { binding: 45, resource: t.cloudB!.createView() },
            { binding: 46, resource: { buffer: this.cloudCT } },
          ],
        }),
      };
    this.device.queue.writeBuffer(
      this.cloudCT,
      0,
      new Float32Array([
        t.cloudHistValid && ta.valid ? 1 : 0,
        this.cloudDiagonalNow ? 2 : this.cloudAmortizedNow ? 1 : 0,
        this.frameStamp & 3,
        this.cloudAmortizeWeight,
      ]),
    );
    const p = enc.beginComputePass(this.prof.pass("clouds' history"));
    p.setPipeline(this.postCloudTemporal);
    p.setBindGroup(0, t.cloudTemporalBind.bind);
    p.dispatchWorkgroups(Math.ceil(size.width / 8), Math.ceil(size.height / 8));
    p.end();
    enc.copyTextureToTexture({ texture: t.cloudA! }, { texture: t.cloudHistA! }, size);
    enc.copyTextureToTexture({ texture: t.cloudB! }, { texture: t.cloudHistB! }, size);
    t.cloudHistValid = true;
    // (the next frame's march may be amortised: this one's history and the image's both held)
    this.cloudHistOk = ta.valid;
  }
  /** (Q5 VIPER C2) the clouds' march amortised — a texel in four a frame, the history rebuilding the others — and its switch:
   *  off by default; "still": amortised only while the image barely moves (under half a pixel a frame, frameMotionPx).
   *  −0.8 ms; against a reference not amortised (ghost, clouds, 40° turn) the turning image loses ≤ 0.2 dB, but the still
   *  image converges slower — 2–4 dB under its reference (a texel marched a frame in four: a quarter of the draws) — a frame
   *  rate not bought with a blurred image; "moving": amortised only while the image moves (the still image whole) — on
   *  kerr-mini −4.1 ms (52 → 47.9) but the turning image 0.97 dB worse, its ghost pixels +44 %: not adopted either;
   *  true: always (a measure's), false: use only the Performance profile’s motion and history gates */
  cloudAmortize: boolean | "still" | "moving" = false;
  /** (Q5 C10) the clouds' volume faded into the flat layer between 25 and 35 km up (false: the old step at 30 km — an A/B) */
  cloudVolumeFade = true;
  /** (Q5 VIPER C2) an amortised march's weight in the clouds' history (post.wgsl cloudTemporal: the march not amortised 0.15) */
  cloudAmortizeWeight = 0.2;
  /** (Q5 VIPER C2) the image's motion last frame [px]: the turn since the frame before and the nearest ground's parallax */
  frameMotionPx = Number.POSITIVE_INFINITY;
  cloudAmortizedNow = false;
  cloudDiagonalNow = false;
  /** (Q5 VIPER C2) a weather layer's samples along the ray while amortised — the budget freed could be taken back here: 32 cost
   *  +0.22 ms over 16 with no difference seen at rest (cloud-amortize); 16 until a measure in motion says otherwise */
  cloudSamples = 16;
  private readonly manualClouds = new Float64Array(WEATHER_DIAL_KEYS.length);
  private lastWeather?: Settings["weather"];
  private lastCloudForm?: Settings["cloudForm"];
  private lastCloudDetail?: Settings["cloudDetail"];
  private cloudHistOk = false;

  /** the far raster rings about the patch (the relief's cache two levels coarser, each about the next finer): their ground
   *  drawn too, its hint the tracer's instead of a march from the camera (off: those pixels marched as before) */
  rasterRingsOn = true;
  /**
   * A diagnostic (docs/progress/HORIZON-FLICKER.md): one column of the raster's visibility target, at a fraction of the width —
   * each row's ground distance [m] (0: no triangle, the tracer's), its level step (0 the patch, 1 its first far ring …; −1
   * none) —, and the target's size.
   */
  /** A diagnostic (PLAN-EDMUNDS-AAA E1): the live image's `sceneDepth` — the occlusion depth the raster layers, the astronaut and
   *  the grass test against, with the layers' own depths merged into it (layer-depth.ts) — at the centres of an nx × ny grid, row
   *  by row from the top left, in metres (0: nothing there). One copy of 4 bytes a point after the last frame; [] without it. */
  async sceneDepthGrid(nx: number, ny: number): Promise<number[]> {
    const t = this.live;
    if (!t?.sceneDepth || !t.width || !t.height || nx < 1 || ny < 1) return [];
    const n = nx * ny;
    const buf = this.device.createBuffer({ size: n * 4, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder();
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const x = Math.min(Math.floor(((i + 0.5) / nx) * t.width), t.width - 1);
        const y = Math.min(Math.floor(((j + 0.5) / ny) * t.height), t.height - 1);
        enc.copyBufferToBuffer(t.sceneDepth, (y * t.width + x) * 4, buf, (j * nx + i) * 4, 4);
      }
    this.device.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const raw = new Float32Array(buf.getMappedRange().slice(0));
    buf.unmap();
    buf.destroy();
    return [...raw].map((v) => (v > 0 && Number.isFinite(v) && v < 1e30 ? v * this.lastMPerM : 0));
  }

  /** The surface's identity at a point of the image (PLAN-J1 J1-2, system/surface-id.ts): what the visibility pass drew there —
   *  ground (its level), tree, building, box, bridge, turbine, pylon, cloud, none —, its distances and the contract's word (object 20
   *  bits | the scenery's publication 12 bits). Read back from the visibility target as drawn (`xFrac`, `yFrac` ∈ [0, 1], from the
   *  top left); null without the raster's target. A diagnostic and the selection's reader: nothing drawn changes. */
  async surfaceAt(
    xFrac: number,
    yFrac: number,
    withDepth = false,
  ): Promise<
    | (SurfaceAt & {
        x: number;
        y: number;
        generation: number;
        decodedId: number;
        vis: number[];
        depth: number | null;
        motion: number[] | null;
        craft: number | null;
      })
    | null
  > {
    const tex = this.rasterPrimaryOn ? (this.terrainRaster?.distanceTexture() ?? null) : null;
    if (!tex) {
      // (LM2) traced world / far orbit (Moon, Mars, or Earth without raster): read 1 float from the tracer's `sceneDepth`
      const t = this.live;
      if (!t?.sceneDepth || !t.width || !t.height) return null;
      const x = Math.min(Math.max(Math.round(xFrac * t.width), 0), t.width - 1);
      const y = Math.min(Math.max(Math.round(yFrac * t.height), 0), t.height - 1);
      const buf = this.device.createBuffer({ size: 4, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      const enc = this.device.createCommandEncoder();
      enc.copyBufferToBuffer(t.sceneDepth, (y * t.width + x) * 4, buf, 0, 4);
      this.device.queue.submit([enc.finish()]);
      await buf.mapAsync(GPUMapMode.READ);
      const rawDist = new Float32Array(buf.getMappedRange())[0] ?? 0;
      buf.unmap();
      buf.destroy();
      const ground = rawDist > 0 && Number.isFinite(rawDist) ? rawDist * this.lastMPerM : 0;
      return {
        kind: ground > 0 ? "ground" : "none",
        ground,
        nearest: ground,
        id: 0,
        object: 0,
        level: 0,
        x,
        y,
        generation: 0,
        decodedId: 0,
        vis: [ground, 0, ground, 0],
        depth: null,
        motion: null,
        craft: null,
      };
    }
    const x = Math.min(Math.max(Math.round(xFrac * tex.width), 0), tex.width - 1);
    const y = Math.min(Math.max(Math.round(yFrac * tex.height), 0), tex.height - 1);
    // (the visibility's texel, and — the Earth's pass — its identity word, written by the pass itself; with `withDepth` its kept
    // depth too — a depth copy covers the whole texture (WebGPU), so only when asked)
    const own = this.terrainRaster?.surfaceTextures() ?? null;
    const buf = this.device.createBuffer({ size: 768, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: tex, origin: [x, y] }, { buffer: buf, bytesPerRow: 256 }, [1, 1]);
    if (own) {
      enc.copyTextureToBuffer({ texture: own.identity, origin: [x, y] }, { buffer: buf, offset: 256, bytesPerRow: 256 }, [1, 1]);
      enc.copyTextureToBuffer({ texture: own.motion, origin: [x, y] }, { buffer: buf, offset: 512, bytesPerRow: 256 }, [1, 1]);
    }
    const dw = own ? own.depth.width : 0,
      dh = own ? own.depth.height : 0,
      row = Math.ceil((dw * 4) / 256) * 256;
    const dbuf =
      own && withDepth ? this.device.createBuffer({ size: row * dh, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }) : null;
    if (own && dbuf) enc.copyTextureToBuffer({ texture: own.depth, aspect: "depth-only" }, { buffer: dbuf, bytesPerRow: row }, [dw, dh]);
    this.device.queue.submit([enc.finish()]);
    await Promise.all([buf.mapAsync(GPUMapMode.READ), dbuf?.mapAsync(GPUMapMode.READ)]);
    const raw = buf.getMappedRange().slice(0);
    buf.unmap();
    buf.destroy();
    let depth: number | null = null;
    if (dbuf) {
      depth = new Float32Array(dbuf.getMappedRange())[(y * row) / 4 + x]!;
      dbuf.unmap();
      dbuf.destroy();
    }
    const generation = this.earthScenery.revision;
    const decoded = decodeSurface(new Float32Array(raw, 0, 4), generation);
    return {
      ...decoded,
      // (the pass's own word where it has one; the adapter's otherwise)
      id: own ? new Uint32Array(raw, 256, 1)[0]! : decoded.id,
      decodedId: decoded.id,
      // (the visibility's texel as it is — r the patch's distance, g a leaf / a tree's cell / a far building's materials, b the nearest,
      // a the code × 2¹⁸ — a measure, PLAN-J8)
      vis: Array.from(new Float32Array(raw, 0, 4)),
      depth,
      // (the motion target's texel — rgba16float: xy [px] to the frame before, z 1 a moving mesh’s / 2 no history / −1 the rigid’s
      // analytic motion, unread by the history)
      motion: own ? halfs(new Uint16Array(raw, 512, 4)) : null,
      // (PLAN-J1 J1-5: the craft's instance where its word is the craft's — drawn into the scene; null otherwise)
      craft: own ? craftInstanceOf(new Uint32Array(raw, 256, 1)[0]!) : null,
      x,
      y,
      generation,
    };
  }
  /** (PLAN-GIS-VIEWER-AAA G5) the buildings' tints by J8 cell key, then rank (near-meshes.ts BuildingTint) */
  readonly buildingTints = new Map<string, Map<number, BuildingTint>>();
  /**
   * (G5) The game's building at a place of the view (fractions of its width, height): its J8 cell, its rank, the cell's generation and
   * source — the near mesh cells' buildings (within MESH_NEAR_M); `{ kind }` alone: a pixel of another kind, or a building without its
   * source's identity (the near scene's own, a far one — later lots); null: no pass to read.
   */
  async buildingAt(
    xFrac: number,
    yFrac: number,
  ): Promise<{
    kind: string;
    leaf: number;
    building: { x: number; y: number; rank: number; generation: number; source: number; leafAt: number } | null;
  } | null> {
    const s = await this.surfaceAt(xFrac, yFrac);
    return s ? { kind: s.kind, leaf: s.kind === "building" ? s.object : 0, building: this.buildingOf(s) } : null;
  }
  /**
   * (G5 — a measure) The game's buildings on a grid of the view (nx × ny points at the cells' centres): each point's building (its J8
   * cell and rank) or null — the visibility target read once, not a read a point.
   */
  async buildingGrid(
    nx: number,
    ny: number,
    box: readonly [number, number, number, number] = [0, 0, 1, 1],
  ): Promise<({ fx: number; fy: number; x: number; y: number; rank: number; far: boolean } | null)[]> {
    const tex = this.terrainRaster?.distanceTexture();
    const own = this.terrainRaster?.surfaceTextures() ?? null;
    if (!tex) return [];
    const row = Math.ceil((tex.width * 16) / 256) * 256,
      irow = Math.ceil((tex.width * 4) / 256) * 256;
    const buf = this.device.createBuffer({ size: row * tex.height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const ibuf = own
      ? this.device.createBuffer({ size: irow * tex.height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ })
      : null;
    const enc = this.device.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: row }, [tex.width, tex.height]);
    if (own && ibuf) enc.copyTextureToBuffer({ texture: own.identity }, { buffer: ibuf, bytesPerRow: irow }, [tex.width, tex.height]);
    this.device.queue.submit([enc.finish()]);
    await Promise.all([buf.mapAsync(GPUMapMode.READ), ibuf?.mapAsync(GPUMapMode.READ)]);
    const f = new Float32Array(buf.getMappedRange().slice(0));
    buf.unmap();
    buf.destroy();
    const ids = ibuf ? new Uint32Array(ibuf.getMappedRange().slice(0)) : null;
    ibuf?.unmap();
    ibuf?.destroy();
    const out: ({ fx: number; fy: number; x: number; y: number; rank: number; far: boolean } | null)[] = [];
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const fx = box[0] + ((i + 0.5) / nx) * (box[2] - box[0]),
          fy = box[1] + ((j + 0.5) / ny) * (box[3] - box[1]);
        const px = Math.min(tex.width - 1, Math.floor(fx * tex.width)),
          py = Math.min(tex.height - 1, Math.floor(fy * tex.height));
        const o = (py * row) / 4 + px * 4;
        const id = ids ? ids[(py * irow) / 4 + px]! : 0;
        const b = this.buildingOf({ ...decodeSurface(f.subarray(o, o + 4), 0), id });
        out.push(b ? { fx, fy, x: b.x, y: b.y, rank: b.rank, far: b.leafAt < 0 } : null);
      }
    return out;
  }
  /**
   * (G5, 4th lot — a measure) What the raster drew on a grid of nx × ny points of the view (row by row, each at its cell's centre):
   * each point's kind (surfaceAt's — `ground`, `building`, `bridgeMesh`, `bridge`, `tree`, `none`…), the visibility target read once.
   */
  async surfaceKindGrid(nx: number, ny: number): Promise<string[]> {
    const tex = this.terrainRaster?.distanceTexture();
    if (!tex) return [];
    const row = Math.ceil((tex.width * 16) / 256) * 256;
    const buf = this.device.createBuffer({ size: row * tex.height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: row }, [tex.width, tex.height]);
    this.device.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const f = new Float32Array(buf.getMappedRange().slice(0));
    buf.unmap();
    buf.destroy();
    const out: string[] = [];
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const px = Math.min(tex.width - 1, Math.floor(((i + 0.5) / nx) * tex.width)),
          py = Math.min(tex.height - 1, Math.floor(((j + 0.5) / ny) * tex.height));
        const o = (py * row) / 4 + px * 4;
        out.push(decodeSurface(f.subarray(o, o + 4), 0).kind);
      }
    return out;
  }
  /** (G5) the game's building a surface names (surfaceAt's answer), as buildingAt's */
  buildingOf(s: { kind: string; object: number; id?: number }) {
    if (s.kind !== "building") return null;
    // (G5, 2nd lot: a far building — its record in the identity word, surface-id.ts farRecordOf)
    const far = s.id ? farRecordOf(s.id) : null;
    if (far !== null) return this.buildingFar?.buildingOfRecord(far) ?? null;
    return s.object > 0 ? (this.nearMeshes?.buildingOfLeaf(s.object, this.earthScenery.geomOffset) ?? null) : null;
  }
  /** (G5) a building's tint set (null: taken off) — kept, drawn whenever its near cell or its far cell is resident; whether it is
   *  drawn now (near or far) */
  setBuildingTint(x: number, y: number, rank: number, tint: BuildingTint | null): boolean {
    let near = false;
    if (this.nearMeshes) near = this.nearMeshes.setTint(x, y, rank, tint);
    else {
      const key = cellKey(x, y);
      const m = this.buildingTints.get(key) ?? new Map<number, BuildingTint>();
      if (tint) m.set(rank, tint);
      else m.delete(rank);
      if (m.size) this.buildingTints.set(key, m);
      else this.buildingTints.delete(key);
    }
    const far = this.buildingFar?.applyTint(x, y, rank) ?? false;
    return near || far;
  }
  /** (G5) the tints kept, drawn now near (their near cell resident), far (their far cell drawn), left for another generation */
  buildingTintStats() {
    const near = this.nearMeshes?.tintStats() ?? {
      kept: [...this.buildingTints.values()].reduce((s, m) => s + m.size, 0),
      drawn: 0,
      stale: 0,
    };
    return { ...near, far: this.buildingFar?.tintsDrawn() ?? 0 };
  }
  async rasterColumn(
    xFrac = 0.5,
  ): Promise<{ width: number; height: number; rows: { d: number; step: number; m?: number; age?: number }[] } | null> {
    const tex = this.terrainRaster?.distanceTexture();
    if (!tex) return null;
    const x = Math.min(Math.max(Math.round(xFrac * tex.width), 0), tex.width - 1);
    const buf = this.device.createBuffer({ size: 256 * tex.height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: tex, origin: [x, 0] }, { buffer: buf, bytesPerRow: 256 }, [1, tex.height]);
    this.device.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const f = new Float32Array(buf.getMappedRange().slice(0));
    buf.unmap();
    buf.destroy();
    // (the live target's marks down the same column, when it is the visibility's size: moments.x — RASTER_MARK 1e30 and over a
    // raster pixel shaded, −3 one left —, the stamp against this frame's)
    const t = this.live;
    let marks: { m: number; age: number }[] | null = null;
    if (t && t.width === tex.width && t.height === tex.height) {
      const mb = this.device.createBuffer({ size: 8 * tex.height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      const sb = this.device.createBuffer({ size: 4 * tex.height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      const e2 = this.device.createCommandEncoder();
      for (let y = 0; y < tex.height; y++) {
        e2.copyBufferToBuffer(t.moments, (y * t.width + x) * 8, mb, y * 8, 8);
        e2.copyBufferToBuffer(t.stamps, (y * t.width + x) * 4, sb, y * 4, 4);
      }
      this.device.queue.submit([e2.finish()]);
      await Promise.all([mb.mapAsync(GPUMapMode.READ), sb.mapAsync(GPUMapMode.READ)]);
      const mf = new Float32Array(mb.getMappedRange().slice(0));
      const su = new Uint32Array(sb.getMappedRange().slice(0));
      mb.unmap();
      sb.unmap();
      mb.destroy();
      sb.destroy();
      marks = Array.from({ length: tex.height }, (_, y) => ({ m: mf[2 * y]!, age: this.frameStamp - su[y]! }));
    }
    const rows = Array.from({ length: tex.height }, (_, y) => {
      const a = f[y * 64 + 3]!;
      return { d: f[y * 64]!, step: a > 0 ? -Math.log2(Math.min(a, 1)) : -1, ...(marks ? marks[y] : {}) };
    });
    return { width: tex.width, height: tex.height, rows };
  }
  /** a column traced through the passes over a few frames (traceColumn — a diagnostic) */
  private colTrace: {
    x: number;
    y0: number;
    n: number;
    want: number;
    frames: ColFrame[];
    done: (f: ColFrame[]) => void;
  } | null = null;
  /**
   * A diagnostic (docs/progress/HORIZON-FLICKER.md): the next `frames` live frames, `n` rows of a 32 px wide strip from the
   * column at `xFrac`, from row `y0` [the target's px] — what the kernels wrote (accum: colour / weight), the reconstruction's
   * output (resolve), the temporal pass's: each row's mean luminance over the strip and its first pixel's —, the first pixel's
   * moments, and the frame's stamp.
   */
  traceColumn(xFrac: number, y0: number, n: number, frames: number) {
    const t = this.live;
    if (!t) return Promise.resolve(null);
    const x = Math.min(Math.max(Math.round(xFrac * t.width), 0), t.width - 32);
    type Rows = { mean: number[]; px: number[] };
    type Row = { m: number[]; acc: number[]; w: number[]; st: number[] };
    return new Promise<
      {
        stamp: number;
        validFrom: number;
        acc: Rows;
        res: Rows;
        tem: Rows;
        m: number[];
        row: (k: number) => Row;
        resRow: (k: number) => number[];
        stale: number[];
      }[]
    >((resolve) => {
      this.colTrace = {
        x,
        y0,
        n,
        want: frames,
        frames: [],
        done: async (fs) => {
          const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
          const out = [];
          for (const f of fs) {
            await Promise.all([f.acc, f.res, f.tem, f.mom, f.st].map((b) => b.mapAsync(GPUMapMode.READ)));
            const st = new Uint32Array(f.st.getMappedRange().slice(0));
            const acc = new Float32Array(f.acc.getMappedRange().slice(0));
            const mom = new Float32Array(f.mom.getMappedRange().slice(0));
            const h = (v: number) => {
              const e = (v >> 10) & 31,
                m = v & 1023;
              return (e ? 2 ** (e - 15) * (1 + m / 1024) : 2 ** -14 * (m / 1024)) * (v & 0x8000 ? -1 : 1);
            };
            const halfAt = (u: Uint16Array) => (k: number, i: number) =>
              lum(h(u[k * 128 + 4 * i]!), h(u[k * 128 + 4 * i + 1]!), h(u[k * 128 + 4 * i + 2]!));
            const resAt = halfAt(new Uint16Array(f.res.getMappedRange().slice(0)));
            const temAt = halfAt(new Uint16Array(f.tem.getMappedRange().slice(0)));
            const half = (at: (k: number, i: number) => number) => ({
              mean: Array.from({ length: n }, (_, k) => Array.from({ length: 32 }, (_, i) => at(k, i)).reduce((a, b) => a + b, 0) / 32),
              px: Array.from({ length: n }, (_, k) => at(k, 0)),
            });
            const accAt = (k: number, i: number) => {
              const o = 4 * (32 * k + i);
              return lum(acc[o]!, acc[o + 1]!, acc[o + 2]!) / Math.max(acc[o + 3]!, 1e-6);
            };
            out.push({
              stamp: f.stamp,
              acc: {
                mean: Array.from(
                  { length: n },
                  (_, k) => Array.from({ length: 32 }, (_, i) => accAt(k, i)).reduce((a, b) => a + b, 0) / 32,
                ),
                px: Array.from({ length: n }, (_, k) => accAt(k, 0)),
              },
              res: half(resAt),
              tem: half(temAt),
              m: Array.from({ length: n }, (_, k) => mom[64 * k]!),
              // (each row's 32 pixels: moments.x, accum's luminance / weight and its weight, the resolve's luminance, the stamp)
              row: (k: number) => ({
                m: Array.from({ length: 32 }, (_, i) => mom[64 * k + 2 * i]!),
                acc: Array.from({ length: 32 }, (_, i) => accAt(k, i)),
                w: Array.from({ length: 32 }, (_, i) => acc[4 * (32 * k + i) + 3]!),
                st: Array.from({ length: 32 }, (_, i) => st[32 * k + i]!),
              }),
              resRow: (k: number) => Array.from({ length: 32 }, (_, i) => resAt(k, i)),
              validFrom: f.validFrom,
              // (each row's share of the strip's pixels older than the frame's valid stamp — the reconstruction's "stale")
              stale: Array.from(
                { length: n },
                (_, k) => Array.from({ length: 32 }, (_, i) => st[32 * k + i]!).filter((v) => v < f.validFrom).length / 32,
              ),
            });
            for (const b of [f.acc, f.res, f.tem, f.mom, f.st]) b.destroy();
          }
          resolve(out);
        },
      };
    });
  }
  /** this frame's capture, if one is asked: accum and the resolve's output now, the temporal's by the returned call */
  private colTraceFrame(enc: GPUCommandEncoder, t: Target) {
    const c = this.colTrace;
    if (!c || c.frames.length >= c.want) return null;
    const d = this.device;
    const mk = (size: number) => d.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const f = {
      acc: mk(512 * c.n),
      res: mk(256 * c.n),
      tem: mk(256 * c.n),
      mom: mk(256 * c.n),
      st: mk(128 * c.n),
      stamp: this.frameStamp,
      validFrom: this.validFrom,
    };
    for (let k = 0; k < c.n; k++) {
      enc.copyBufferToBuffer(t.stamps, ((c.y0 + k) * t.width + c.x) * 4, f.st, 128 * k, 128);
      enc.copyBufferToBuffer(t.accum, ((c.y0 + k) * t.width + c.x) * 16, f.acc, 512 * k, 512);
      enc.copyBufferToBuffer(t.moments, ((c.y0 + k) * t.width + c.x) * 8, f.mom, 256 * k, 256);
    }
    enc.copyTextureToBuffer({ texture: t.hdr, mipLevel: 0, origin: [c.x, c.y0] }, { buffer: f.res, bytesPerRow: 256 }, [32, c.n]);
    c.frames.push(f);
    return (e: GPUCommandEncoder) => {
      e.copyTextureToBuffer({ texture: t.hdr, mipLevel: 0, origin: [c.x, c.y0] }, { buffer: f.tem, bytesPerRow: 256 }, [32, c.n]);
      if (c.frames.length >= c.want) {
        const fs = c.frames;
        this.colTrace = null;
        void d.queue.onSubmittedWorkDone().then(() => c.done(fs));
      }
    };
  }
  /** the far rings asked last frame (a diagnostic: their level, step, window, hole) */
  private lastRings: TerrainRing[] = [];
  /**
   * The EOTS's thermal view (PLAN-GUERRE-AAA W13b — system/thermal-view.ts): what the F-35's PCD asks (its EOTS page shown: its video
   * rectangle, line of sight, field, palette — src/f35/pcd.ts eotsView; null: none, nothing drawn), the view, the main ground frame it
   * turns, its sources.
   */
  eots: EotsAsk | null = null;
  /** (W14h) our own craft not drawn (the EOTS on the gaze: seen through) — main.ts, each frame */
  seeThrough = false;
  /** (W14h) the gaze the EOTS was turned to this frame (true heading, elevation [rad]), null: not on the gaze */
  eotsGaze: { hdg: number; el: number } | null = null;
  thermal: ThermalView | null = null;
  private eotsMain: Float32Array | null = null;
  private eotsSources: import("./system/terrain-cache").TerrainCacheSources | null = null;
  /** whether the thermal view composited into the PCD this frame (the PCD leaves its video area to it) */
  eotsLive = false;
  /** the fight's heat (controller/combat.ts combatHeat — its explosions, its wrecks burning): each from the craft, the camera's axes */
  eotsHeat: { rel: Vec3; r: number; heat: number }[] = [];
  /** (W13c) the EOTS's video in the helmet: a corner of the final image (top right, a quarter of its width — its video's proportions),
   *  asked by the EOTS page's HMD key, while the thermal view runs */
  private encodeEotsInset(enc: GPUCommandEncoder, out: GPUTexture) {
    const A = this.eots;
    if (!A?.hmd || !this.eotsLive || !this.thermal) return;
    const w = Math.round(out.width * 0.26),
      h = Math.round((w * A.rect.h) / Math.max(1, A.rect.w));
    const m = Math.round(out.height * 0.04);
    // (top right, under the toolbar: the bottom right is the map's)
    this.thermal.inset(enc, out, this.ship.jetScreenOut(), { x: out.width - w - m, y: Math.round(out.height * 0.1), w, h });
  }
  private eotsFrame(s: Settings) {
    const AIRLINER_ID = /a32|airliner|mrtt|b7|a33|a35|e19|crj|atr/i;
    let A = this.eots;
    const near = this.lastNear;
    const ok = !!A && !!near && !!this.eotsMain && !!this.shipPose && !!this.terrainRaster;
    if (!ok) {
      this.eotsLive = false;
      return;
    }
    const T = (this.thermal ??= new ThermalView(this.device, "rgba8unorm-srgb"));
    this.ship.onJetScreen ??= (parts) => this.thermal?.uploaded(parts);
    const m = this.eotsMain!;
    const R: Vec3 = [m[12]!, m[13]!, m[14]!],
      U: Vec3 = [m[16]!, m[17]!, m[18]!],
      F: Vec3 = [m[20]!, m[21]!, m[22]!];
    // (W14h — on the gaze: the line of sight the main view's axis — its forward on the ground frame's east, north, up)
    if (A!.gaze) {
      const ref = [m[4]!, m[5]!, m[6]!, m[7]!];
      const E: Vec3 = [-ref[1]!, ref[0]!, 0],
        N: Vec3 = [-ref[2]! * ref[0]!, -ref[2]! * ref[1]!, ref[3]!],
        Up: Vec3 = [ref[3]! * ref[0]!, ref[3]! * ref[1]!, ref[2]!];
      const d3 = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const hdg = (Math.atan2(d3(F, E), d3(F, N)) + 2 * Math.PI) % (2 * Math.PI),
        el = Math.asin(Math.max(-1, Math.min(1, d3(F, Up) / Math.hypot(...F))));
      this.eotsGaze = { hdg, el };
      A = this.eots = { ...A!, hdg, el };
    } else this.eotsGaze = null;
    const body = (c: readonly number[]): [number, number, number] => [
      c[0]! * R[0] + c[1]! * U[0] + c[2]! * F[0],
      c[0]! * R[1] + c[1]! * U[1] + c[2]! * F[1],
      c[0]! * R[2] + c[1]! * U[2] + c[2]! * F[2],
    ];
    // (the jet from the main eye — cockpit: a metre or two; outside: the chase's distance —, in the Earth's axes)
    const eye = shipToCamera(this.shipPose!, s.shipLookYaw, s.shipLookPitch).t;
    const jet = body(eye);
    const L = near!.axes.map((a) => a[0]! * near!.light[0]! + a[1]! * near!.light[1]! + a[2]! * near!.light[2]!) as Vec3;
    const ref = [m[4]!, m[5]!, m[6]!, m[7]!];
    const up: Vec3 = [ref[3]! * ref[0]!, ref[3]! * ref[1]!, ref[2]!];
    const elev = L[0] * up[0] + L[1] * up[1] + L[2] * up[2];
    const day = Math.min(1, Math.max(0, elev * 4 + 0.25));
    // (the object looked at — Sam: « montre aussi l'objet 3D ciblé, en température » —: of the crafts and ships drawn, the nearest the
    // line of sight within the field's third, under 40 km; its own mesh drawn, not a spot)
    const others = this.shipOthers(s);
    const ax = eotsAxes(m, A!, A!.rect.w, A!.rect.h);
    let targetI = -1;
    const targets: EotsTarget[] = [];
    const meshedI = new Set<number>();
    {
      const asTarget = (o: (typeof others)[number]): EotsTarget | null => {
        const mesh = this.ship.meshOf(o.id);
        if (!mesh) return null;
        const p = body(o.t);
        const col = (c: number) => body([o.S[0]![c]!, o.S[1]![c]!, o.S[2]![c]!]);
        const id = String(o.id);
        return {
          mesh,
          B: [col(0), col(1), col(2)],
          t: [p[0] - jet[0], p[1] - jet[1], p[2] - jet[2]],
          heat: o.motor ? 1 : o.thrust || o.jet ? 0.6 : o.ground ? 0.35 + 0.5 * o.ground.burnt : 0.4,
          // (a fighter's engine at its tail; an airliner's under its wings — its own spots below —, its tail warm from its APU alone)
          jet: !AIRLINER_ID.test(id) && !!(o.thrust || o.jet || /f35|fighter/i.test(id)),
          z: [mesh.bound.lo[2], mesh.bound.hi[2]],
        };
      };
      // (in the field — its half-diagonal — and big enough on the picture to be more than a spot: its mesh's radius over 4 pixels — Sam: « en
      // plus du point chaud, quand on zoome, on doit voir l'objet 3D simplifié »; the one nearest the line of sight first)
      const tanD = Math.hypot(ax.tanH, ax.tanV);
      const pxPerRad = A!.rect.h / 2 / ax.tanV;
      let best = Math.tan((A!.fov * Math.PI) / 180 / 3);
      const seen: { i: number; off: number }[] = [];
      others.forEach((o, i) => {
        const mesh = this.ship.meshOf(o.id);
        if (!mesh) return;
        const p = body(o.t);
        const q: Vec3 = [p[0] - jet[0], p[1] - jet[1], p[2] - jet[2]];
        const along = q[0] * ax.F[0] + q[1] * ax.F[1] + q[2] * ax.F[2];
        if (along < 5 || along > 60_000) return;
        const off = Math.hypot(q[0] - ax.F[0] * along, q[1] - ax.F[1] * along, q[2] - ax.F[2] * along) / along;
        if (off < best) {
          best = off;
          targetI = i;
        }
        const scale = Math.hypot(...o.S[0]!);
        if (off < tanD * 1.1 && ((mesh.bound.r * (scale || 1)) / along) * pxPerRad > 4) seen.push({ i, off });
      });
      if (targetI >= 0) {
        const t = asTarget(others[targetI]!);
        if (t) {
          targets.push(t);
          meshedI.add(targetI);
        }
      }
      for (const x of seen.sort((a, b) => a.off - b.off)) {
        if (targets.length >= MESH_MAX) break;
        if (x.i === targetI) continue;
        const t = asTarget(others[x.i]!);
        if (t) {
          targets.push(t);
          meshedI.add(x.i);
        }
      }
    }
    // (the hot things the main view draws: a missile's motor, a jet's engine and its afterburner, a burning wreck, a ship's stack)
    const spots = others.flatMap((o, i) => {
      // (the one looked at: its mesh says its heat — its engines' glow alone kept, small)
      // (each keeps its spot — its engines' glow, a plume, over its mesh: « en plus du point chaud »)
      const p = body(o.t);
      const q: Vec3 = [p[0] - jet[0], p[1] - jet[1], p[2] - jet[2]];
      const id = String(o.id);
      const heat = o.motor
        ? 1.25
        : o.thrust || o.jet
          ? 0.75 + 0.35 * Math.min(1, (o.thrust?.throttle ?? 0.6) * (o.thrust?.boost ?? 1))
          : o.ground
            ? 0.62 + 0.35 * o.ground.burnt
            : /cv|carrier|ship|frigate|cdg|kiev|ford/i.test(id)
              ? 0.6
              : 0.68;
      const r = /cv|carrier|cdg|kiev|ford|implacable/i.test(id)
        ? 140
        : /ship|frigate/i.test(id)
          ? 60
          : o.ground
            ? 4
            : o.motor
              ? 1.5
              : /a32|airliner|mrtt|b7|a33/i.test(id)
                ? 18
                : 7;
      // (an airliner — Sam: « les avions de ligne (modèle 3D) + chaleur des moteurs » —: its two engines under its wings, a third out on
      // each side, low and a little ahead of its middle — from its mesh's bounds —, white hot, each its plume behind it)
      const m3 = this.ship.meshOf(o.id);
      if (AIRLINER_ID.test(id) && m3) {
        const lo = m3.bound.lo,
          hi = m3.bound.hi;
        const half = (hi[0] - lo[0]) / 2,
          len = hi[2] - lo[2];
        const at = (x: number, y: number, z: number): HotSpot["p"] => {
          const c = [0, 1, 2].map((k) => o.t[k]! + o.S[k]![0]! * x + o.S[k]![1]! * y + o.S[k]![2]! * z);
          const b = body(c);
          return [b[0] - jet[0], b[1] - jet[1], b[2] - jet[2]];
        };
        const y = lo[1] + 0.25 * (hi[1] - lo[1]);
        const z = (lo[2] + hi[2]) / 2 + 0.08 * len;
        const out: HotSpot[] = [];
        for (const sx of [-1, 1]) {
          const x = (lo[0] + hi[0]) / 2 + sx * 0.32 * half;
          out.push({ p: at(x, y, z), r: Math.max(1.2, 0.025 * len), heat: 1.25 });
          out.push({ p: at(x, y, z - 0.12 * len), r: Math.max(2, 0.05 * len), heat: 0.95 });
        }
        return out;
      }
      // (drawn by its mesh: its spot a hot core — its engines, its stack —, a third of its size, not a disc over its silhouette)
      if (meshedI.has(i)) return [{ p: q, r: r * 0.3, heat: Math.min(1.3, heat + 0.15) }];
      return [{ p: q, r, heat }];
    });
    // (the fight's fires: its glares — the fireballs, the tracers, the flares, the engines burning — by their brightness; its explosions and
    // wrecks — Sam: « quand une cible explose, on doit le voir »)
    for (const g of this.combatGlares) {
      const lum = 0.3 * g.rgb[0] + 0.6 * g.rgb[1] + 0.1 * g.rgb[2];
      spots.push({ p: body(g.rel), r: Math.max(g.r * 1.3, 2), heat: Math.min(1.5, Math.max(0.6, lum / 10)) });
    }
    for (const g of this.eotsHeat) spots.push({ p: body(g.rel), r: g.r, heat: g.heat });
    this.eotsLive = T.frame({
      ask: A,
      now: performance.now() / 1000,
      terrain: this.terrainRaster!,
      sources: this.eotsSources,
      main: m,
      jetFromEye: jet,
      sun: L,
      day,
      spots,
      targets,
      screen: this.ship.jetScreenOut(),
      mips: (tex, enc, rects) => this.ship.jetScreenMips(tex, enc, rects),
      // (W13c — the TV channel: the last image's linear radiance, the main view's exposure — as sceneColor's)
      scene:
        A!.tv && this.live
          ? { tex: this.live.taau?.on ? this.live.taau.out : this.live.hdr, exposure: 2 ** this.ev(s) / preExposure(this.ev(s)) }
          : null,
    });
  }
  get rasterRingsInfo() {
    return {
      patchLevel: this.terrainRasterLevel,
      drawn: (this.terrainRaster as unknown as { ringsDrawn?: number } | null)?.ringsDrawn ?? 0,
      rings: this.lastRings.map((r) => ({ level: r.level, step: r.step, window: r.window, hole: r.hole, ratio: r.ratio })),
    };
  }
  /** the horizon's fixes (post.wgsl resolve and temporal — docs/progress/HORIZON-FLICKER.md): the raster's ground kept from the
   *  tracer's reconstruction; its history longer where it barely moves on the image — switches for comparisons */
  horizonKeep = true;
  horizonFarAlpha = true;
  /** the levels' geomorphose at their windows' edges (T3 — terrain-raster.ts terrainPoint): a switch for comparisons */
  rasterMorphOn = true;
  /** the coarsest cache level drawn as a far ring (a lever — docs/progress/HORIZON-FLICKER.md: TERRAIN_CACHE_RING_LAST) */
  rasterRingLast = TERRAIN_CACHE_RING_LAST;
  /** The far rings to draw this frame: the cache's next coarser levels that are ready, each with its hole over the finer. */
  private terrainRings(frame: Float32Array, level: number, window: TerrainWindow, target: Target, s: Settings): TerrainRing[] {
    const out: TerrainRing[] = [];
    if (!this.rasterRingsOn || !this.lastNear || !this.lastCam) return out;
    const cv = this.context.canvas as HTMLCanvasElement;
    let finer = window;
    // (every coarser level out to the far rings' last — 2.4 km nodes —, each about the next finer; its step — the tracer's
    // tolerance and the rings' sparser shading — counted from the patch's level of before I3: the finer ones as that patch)
    const last = Math.max(this.rasterRingLast, level + 2);
    for (let lv = level + 1; lv <= last && lv < TERRAIN_CACHE_LEVELS; lv++) {
      const w = this.terrainSurfaceCache?.levelWindow(lv);
      // (a level not baked yet: none past it either — a ring's hole is the next finer one's)
      if (!w) break;
      const f = terrainRasterFrame(this.lastNear, this.lastCam, w, lv, target, { width: cv.width, height: cv.height }, "depth", s.fov, 1);
      f[30] = frame[30]!;
      f[31] = frame[31]!;
      // (its nodes on the finer grid: so many times its own index — the two rounds' ratio, 4 or 2 —, less the finer
      // window's — longitudes unwrapped, so modulo the finer level's round)
      const round = TERRAIN_CACHE_ROUNDS[lv - 1]!;
      const ratio = round / TERRAIN_CACHE_ROUNDS[lv]!;
      let dx = ratio * w.i - finer.i;
      dx -= Math.round(dx / round) * round;
      const step = Math.max(0, lv - Math.max(level, TERRAIN_CACHE_PATCH_REF));
      out.push({ frame: f, level: lv, window: w, hole: [dx, ratio * w.j - finer.j], ratio, step, rank: lv - level });
      // (the finer level's geomorphose onto this one — T3, terrain-raster.ts terrainPoint —: its nodes' offset on this grid, this
      // level's heights in the table, the ratio)
      if (this.rasterMorphOn) (out.length > 1 ? out[out.length - 2]!.frame : frame).set([-dx, finer.j - ratio * w.j, f[3]!, ratio], 32);
      // (and its depth a hair behind the finer one's — 1e-5 a rank: 1 cm at a kilometre —: where both are drawn, over the
      // overlap, the two now one surface, the finer kept, no fight between their marks)
      f[23] = f[23]! * (1 - 1e-5 * (lv - level));
      finer = w;
    }
    return out;
  }

  /** another world's ground into the raster's target (system/body-raster.ts): its relief at the mesh's nodes, its distances */
  private encodeBodyRaster(enc: GPUCommandEncoder, target: Target, s: Settings) {
    const tr = this.terrainRaster!;
    const near = this.lastNear!;
    const nb = this.lastBodies[near.index];
    if (target.width * target.height > this.rasterMaxPixels || !nb) {
      tr.idle("pixel-budget");
      return;
    }
    this.bodyRaster ??= new BodyRaster(this.device, this.traceSource);
    const jitter = this.rasterHaltonNow ? this.haltonNdc(target) : ([0, 0] as [number, number]);
    const ready = this.bodyRaster.prepare(
      enc,
      {
        near,
        camera: this.lastCam!,
        surf: nb.surface,
        image: target,
        fovDegrees: s.fov,
        mPerM: 1476.625 * s.massSolar,
        jitter,
        ground: this.bodyGroundUnder(near, nb.id, 1476.625 * s.massSolar),
      },
      { params: this.paramBuf, sampler: this.sampler, relief: this.hdMap.relief, tiles: this.tilesTexture, stamp: this.moonTiles.stamp },
      this.prof.pass("body raster heights"),
    );
    if (!ready) {
      tr.idle(this.bodyRaster.ready ? "body-out-of-reach" : "compiling");
      return;
    }
    tr.encodeBody(enc, target.width, target.height, this.bodyRaster, (label, descriptor) => this.prof.pass(label, descriptor));
    this.bodyRasterDrew = true;
    this.encodeBodySunShadow(enc);
  }

  /** the near march's reach on another world's ground [m] (trace.wgsl nearShadow): its cheap steps — the airless worlds'
   *  craters alone within 32 m —, the relief's shadow map past them */
  static readonly BODY_SUN_NEAR_M = 32;
  /**
   * Another world's ground seen from the Sun (body-raster.ts drawSun) into the relief's shadow map, after its visibility —
   * the Earth's map and table (encodeSunShadow), its vertical the body's radial under the camera: the shadows' march past its
   * near reach read there (PLAN-PLANETES-AAA P1, its second part).
   */
  private encodeBodySunShadow(enc: GPUCommandEncoder) {
    const near = this.lastNear;
    const tr = this.terrainRaster;
    const br = this.bodyRaster;
    let on = false;
    // Our solid worlds + Edmunds: bake real 2048x2048 directional terrain relief shadow map from the Sun / K2 star!
    const nearId = near ? (this.lastBodies[near.index]?.id ?? "") : "";
    const sunEligible = !!solarBody(nearId) || nearId === "edmunds";
    if (this.sunShadow && this.sunShadowOn && this.rasterPrimaryOn && near && tr && br && sunEligible) {
      const L = near.axes.map((a) => a[0]! * near.light[0]! + a[1]! * near.light[1]! + a[2]! * near.light[2]!) as Vec3;
      const e = bodyEye(near);
      const el = Math.hypot(...e) || 1;
      const up = e.map((x) => x / el) as Vec3;
      const { r, u } = sunAxes(L, up);
      // (its half-width by the camera's height: 2.5 km on foot — 4 km on Edmunds so nearShadow skips 32 m..4 km in 1 tap —, 10 km from 1 km up)
      const minH = nearId === "edmunds" ? 4000 : 2500;
      const H = Math.min(Math.max(10 * br.above, minH), Renderer.SUN_HALF_M),
        D = Renderer.SUN_DEPTH_M;
      this.sunOut.set([...r, H, ...u, H, ...L, D]);
      const bc = this.bodySunCache;
      const reuseSun =
        nearId === "edmunds" &&
        this.sunTableOn &&
        br.rebuilt === 0 &&
        !!bc &&
        bc.id === nearId &&
        Math.abs(H - bc.H) < 10 &&
        Math.hypot(e[0] - bc.e[0], e[1] - bc.e[1], e[2] - bc.e[2]) < 3e-7 &&
        Math.hypot(L[0] - bc.L[0], L[1] - bc.L[1], L[2] - bc.L[2]) < 1e-4;
      if (reuseSun) {
        on = true;
      } else {
        on = tr.encodeBodySun(enc, br, this.sunOut, (label, descriptor) => this.prof.pass(label, descriptor));
        // (its one map, the first cascade's square, centred on the camera; the second off)
        if (on) {
          this.sunCascadeRows.set([0, 0, H, 0, 0, 0, 0, 0]);
          this.device.queue.writeBuffer(this.bodyBuf, (TABLE_SUN + 6) * 16, this.sunCascadeRows);
          this.sunTable.set([...r, H, ...u, H, ...L, D, 1, Renderer.BODY_SUN_NEAR_M, H * 0.98, 0, ...up, 0]);
          this.device.queue.writeBuffer(this.bodyBuf, TABLE_SUN * 16, this.sunTable);
          this.bodySunCache = nearId === "edmunds" ? { id: nearId, e: [...e], L: [...L], H } : null;
        }
      }
    }
    if (!on) this.bodySunCache = null;
    if (!on && this.sunTableOn) this.device.queue.writeBuffer(this.bodyBuf, (TABLE_SUN + 3) * 16, new Float32Array(4));
    this.sunTableOn = on;
    this.sunDrawn = on;
  }

  /** the measured ground's height over the near world's sphere under the camera [m] — its global map's (the Moon's, Mars's:
   *  moon-tiles.ts WORLDS) —, 0 for the procedural worlds (body-raster.ts BodyRasterView.ground) */
  private bodyGroundUnder(near: NonNullable<Renderer["lastNear"]>, id: string, mPerM: number): number {
    const e = bodyEye(near);
    const r = Math.hypot(...e);
    if (!(r > 0)) return 0;
    const q: Vec3 = [e[0] / r, e[1] / r, e[2] / r];
    const f = WORLDS[id] && this.moonTiles.world === id ? this.moonTiles.fallback : null;
    if (f) return f(q);
    // Procedural Gargantua worlds (Edmunds up to 5.5 km Alpine Cordillera, Mann): pass true terrain height so
    // bodyRaster selects its finest 0.5 m clipmap cell instead of 64 m triangles at mountain elevation!
    if (id === "edmunds") return edmundsSample(q, near.radius * mPerM, 0.05).h;
    if (id === "mann") return relief(SURF.ice, q, near.radius * mPerM, 0.05, 0);
    return 0;
  }

  /** the frame's sub-pixel jitter in NDC — the rays' own (trace.wgsl rasterJitter: the same Halton index) */
  private haltonNdc(target: Target): [number, number] {
    const i = (this.frameStamp % 16) + 1;
    const halton = (n: number, b: number) => {
      let f = 1,
        r = 0;
      while (n > 0) {
        f /= b;
        r += f * (n % b);
        n = Math.floor(n / b);
      }
      return r;
    };
    return [(2 * (halton(i, 2) - 0.5)) / target.width, (-2 * (halton(i, 3) - 0.5)) / target.height];
  }

  private encodeTerrainRasterVisibility(enc: GPUCommandEncoder, target: Target, s: Settings) {
    this.bodyRasterDrew = false;
    if (!this.terrainRasterRequested || !this.lastNear || !this.lastCam) {
      this.terrainRaster?.suspend();
      return;
    }
    this.terrainRaster ??= new TerrainRaster(this.device, this.traceSource);
    // (D32: stage 0's mesh in lines, its pipeline compiled in the background as soon as the Earth's raster exists — ready for the first
    // wait, not compiled during it; asked once)
    if (this.stage0Style === 1) this.terrainRaster.prepareWire();
    // (its map from the Sun read by the craft's pass too: the scene's shadow on the GIS objects — G4-3D, 7th lot)
    this.ship.setSunMap(this.terrainRaster.sunDepth);
    this.terrainRaster.maxPixels = this.rasterMaxPixelsNow;
    if (this.bodyRasterNow) {
      this.encodeBodyRaster(enc, target, s);
      return;
    }
    if (target.width * target.height > this.rasterMaxPixels) {
      this.terrainRaster.idle("pixel-budget");
      return;
    }
    const level = this.terrainRasterLevel;
    const window = this.terrainSurfaceCache?.levelWindow(level);
    if (!window) {
      this.terrainRaster.idle("cache-not-ready");
      return;
    }
    // (R3: the incident Sun of this frame — the ground's light, its shadow maps' orientation)
    this.incidentNow = this.incidentSun(this.lastNear, s);
    const cv = this.context.canvas as HTMLCanvasElement;
    const frame = terrainRasterFrame(
      this.lastNear,
      this.lastCam,
      window,
      level,
      target,
      { width: cv.width, height: cv.height },
      s.earthTerrainRasterView === "off" ? "difference" : s.earthTerrainRasterView,
      s.fov,
      1476.625 * s.massSolar,
    );
    // (the frame's sub-pixel jitter, the rays' own — trace.wgsl rasterJitter, the same Halton index —, in NDC: output.zw)
    if (this.rasterJitter === "halton" && this.rasterPrimaryOn) {
      const i = (this.frameStamp % 16) + 1;
      const halton = (n: number, b: number) => {
        let f = 1,
          r = 0;
        while (n > 0) {
          f /= b;
          r += f * (n % b);
          n = Math.floor(n / b);
        }
        return r;
      };
      frame[30] = (2 * (halton(i, 2) - 0.5)) / target.width;
      frame[31] = (-2 * (halton(i, 3) - 0.5)) / target.height;
    }
    // The world's trees as raster instances (docs/PLAN-RENDU-RASTER-AAA.md étape 1b): culled before the pass, drawn in it
    // after the ground; the tracer told whether they were (mouthList[1].z — trace.wgsl RASTER_SCENERY), else it walks the
    // forest's grid as before.
    const sc = this.earthScenery;
    let trees = false;
    if (this.sceneryRasterOn && this.rasterPrimaryOn && s.earthScenery !== "off" && sc.supported && sc.forestCells > 0) {
      if (!this.sceneryRaster) {
        // (the trees' shadow map itself, now that it will be drawn: the targets bound to it again)
        if (this.treeShadow && this.tsmTex && this.tsmTex.width < TREE_SHADOW_N) {
          this.tsmTex = this.device.createTexture({
            label: "trees' shadow map",
            // (two layers: the trees', the buildings' — B8)
            size: [TREE_SHADOW_N, TREE_SHADOW_N, 2],
            format: "depth32float",
            usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
          });
          if (this.live) this.bindTarget(this.live);
          if (this.offline) this.bindTarget(this.offline.target);
        }
        this.sceneryRaster = new SceneryRaster(this.device, this.traceSource, this.tsmTex);
        if (this.pendingSceneryLod) this.sceneryRaster.setLod(this.pendingSceneryLod);
      }
      this.sceneryRaster.nearTrees.on = this.nearTreeGeometryOn;
      const scp = sc.params();
      const nt = this.sceneryRaster.nearTrees;
      const nearActive = this.nearTreeGeometryOn && nt.ready ? 1 : 0;
      const nearReach = nearActive ? Math.round(nt.reachM) : 0;
      // (J9, review of 24 Nov 2026: the near trees' casters are the drawn trees — tree-near.ts —, whose state follows the camera
      // and whose crowns sway: the map drawn again once the camera has gone NEAR_TSM_STEP_M from its last near drawing — not on a
      // 32 m grid, up to ~22 m late —, once more when the hand-over's fade has settled after it, and as the wind moves the crowns
      // by a quarter of a texel. Bounded: one drawing per 8 m travelled near the trees, ≤ 2 a second per unit of wind (≤ 4))
      const nearBase = `${nearActive}:${nearReach}:${Math.trunc(nt.debugTreeId)}:${Math.trunc(nt.capacity)}`;
      let nearKey = nearBase;
      // (near the trees: the eye's height over the WGS84 ground — scp[14] is its height over the scenery frame's origin, on the
      // ellipsoid: until 24 Nov 2026 tested here, it kept every place above 120 m of ellipsoidal height — Chamonix, the Maures —
      // from the redraws below, the map left with the casters of the hand-over's first frame: the proxies)
      if (nearActive && this.liveEyeHM > 0 && this.liveEyeHM < nearReach + 40) {
        const now = performance.now();
        const cam = [scp[12] ?? 0, scp[13] ?? 0, scp[14] ?? 0];
        const c = this.tsmNearCam;
        if (nearBase !== this.tsmNearBase || !c || Math.hypot(cam[0]! - c[0]!, cam[1]! - c[1]!, cam[2]! - c[2]!) > NEAR_TSM_STEP_M) {
          this.tsmNearBase = nearBase;
          this.tsmNearCam = cam;
          this.tsmNearEpoch++;
          this.tsmNearSettleAt = now + NEAR_TREE_FADE_S * 1000 + 100;
        } else if (this.tsmNearSettleAt && now >= this.tsmNearSettleAt) {
          this.tsmNearEpoch++;
          this.tsmNearSettleAt = 0;
        }
        const w = Math.min(this.sceneryRaster.sway[2] ?? 0, 2);
        const sway = w > 0 ? Math.floor(this.sceneryRaster.clock * NEAR_TSM_SWAY_HZ * w) : 0;
        nearKey = `${nearBase}:${this.tsmNearEpoch}:${sway}`;
      } else this.tsmNearCam = null;
      // (the shadow map drawn again only when its frame has moved — the camera 128 m in the Sun's plane, the Sun turned —, or
      // the scenery or near-tree geometry state changed: the trees stand still, the Sun moves slowly; else the last one kept)
      const fr = this.treeShadowFrame(scp);
      const moved =
        fr[15]! > 0.5 &&
        (!this.tsmValid ||
          this.tsmRevision !== sc.revision ||
          this.tsmNearKey !== nearKey ||
          fr.some((x, i) => i !== 15 && Math.abs(x - this.tsmFrame[i]!) > (i >= 12 ? 1 : 1e-3)));
      this.tsmRedraw = moved;
      if (fr[15]! < 0.5) this.tsmValid = false;
      if (moved) {
        this.tsmNext.set(fr);
        this.tsmRevisionNext = sc.revision;
        this.tsmNearKeyNext = nearKey;
      }
      this.sceneryRaster.clock = this.rainClock % 3600;
      this.sceneryRaster.frame = this.frameStamp;
      // (the instances' identity's generation: the scenery's publication — PLAN-J1 J1-2; their analytic motion, asked or not)
      this.sceneryRaster.generation = this.earthScenery.revision;
      // (the turbines face the weather's surface wind at the scene — Q8 D1)
      const pl = this.earthScenery.place;
      if (pl) {
        const w = weatherAt(s, { body: "earth", ...pl }, daysOf(this.lastTime), this.weatherReal);
        this.sceneryRaster.windFrom = windFromAt(w, pl, daysOf(this.lastTime));
        // (V2e — F1: the near trees sway in that wind — towards on the scenery's east and north, its strength from the surface
        // wind, 8 m/s a fresh breeze; treeWindOn the A/B — forest.wgsl forestSway)
        const from = (this.sceneryRaster.windFrom * Math.PI) / 180;
        const k = this.treeWindOn ? Math.min(Math.max(w.wind.u10 / 8, 0), 2) : 0;
        this.sceneryRaster.sway = [-Math.sin(from), -Math.cos(from), k];
        this.earthScenery.sway = [-Math.sin(from), -Math.cos(from), k, this.sceneryRaster.clock];
      }
      // (PLAN-J8 J8-4: the far buildings' layer — its cells asked and put, its frame the drawn scene's, the near scene's own buildings
      // left to it: within its cap's kept reach when it cut, else its box)
      if (this.farBuildingsOn) {
        if (!this.buildingFar) {
          this.buildingFar = new BuildingFar(this.sceneryRaster, cellPool, this.farBudgetBytes);
          // (G5, 2nd lot: the buildings' tints — the renderer's map, the near meshes' too)
          this.buildingFar.tints = this.buildingTints;
          this.buildingFar.quadPx = this.farQuadPxWant;
          this.buildingFar.materials = this.farMaterialsWant;
        }
        // (the ground as drawn — the records without their own: Overture's, OSM's)
        this.buildingFar.ground = this.farGroundNow(s.fov);
        this.buildingFar.reachM = this.lightScenery ? FAR_REACH_LIGHT_M : FAR_REACH_M;
        const box = this.earthScenery.drawnBox();
        const st = this.earthScenery.stats();
        // (the scene keeps its buildings within its kept reach where its cap cut, else its box; PLAN-J8 J8-8 lot 4: its BD TOPO and
        // Overture buildings the mesh cells' — the far layer drawing all but theirs: no mask from the scene)
        const maskR = !box || (st.meshLeft ?? 0) > 0 ? 0 : st.cutBuildings > 0 && st.keptReachM > 0 ? st.keptReachM : box.half - 650;
        this.buildingFar.update(this.farEye, box, maskR, this.earthScenery.buildingLeaf, performance.now(), st.corridorA);
        // (PLAN-J8 J8-L: the far street lamps — the street cells within 12 km, their heads at night as the near ones')
        if (this.farLampsOn) {
          if (!this.streetFar) {
            this.streetFar = new StreetFar(this.sceneryRaster, streetPool);
            this.streetFar.groundAt = (lat, lon) => groundBare("earth", bodyFixedOf("earth", lat, lon, 0));
            // (review A3: the near scene made again when the street cells it lacked arrive)
            const scene = this.earthScenery;
            this.streetSceneUnlisten?.();
            this.streetSceneUnlisten = streetPool().listen((c) => scene.streetCellArrived(c.x, c.y));
            scene.streetHas = (x, y) => streetPool().has(x, y);
            scene.streetComing = (x, y) => {
              const p = streetPool();
              return p.asked ? p.coming(x, y) : !p.has(x, y);
            };
          }
          this.streetFar.reachM = this.lightScenery ? LAMP_FAR_REACH_LIGHT_M : LAMP_FAR_REACH_M;
          this.streetFar.update(this.farEye, box, this.earthTiles.nightRoads, performance.now(), {
            lamps: st.lampReachM,
            cars: st.trafficReachM,
          });
        } else this.sceneryRaster.lampsOn = false;
        // (PLAN-J8 J8-8 lot (2): the near buildings from their mesh cells — the far layer leaves their cells to them)
        if (this.nearCellsWant) {
          if (!this.nearMeshes) {
            this.nearMeshes = new NearMeshes(this.sceneryRaster, meshPool);
            // (G5: the buildings' tints — a selection, a join — the renderer's: they outlive the near cells' manager)
            this.nearMeshes.tints = this.buildingTints;
            this.nearMeshes.groundAt = (lat, lon) => groundBare("earth", bodyFixedOf("earth", lat, lon, 0));
            // (lot 2b: the scenery buffer's region — their records, read by the tracer as the scene's own)
            this.nearMeshes.region = () => this.earthScenery.region();
            this.nearMeshes.writeRegion = (at, data) => {
              const r = this.earthScenery.region();
              if (r) this.device.queue.writeBuffer(this.earthScenery.buffer, (r.base + at) * 16, data as Float32Array<ArrayBuffer>);
            };
            this.earthScenery.onRegion = () => this.nearMeshes?.regionChanged();
            // (lot 3: the walker's contacts with their buildings — out of the scene's)
            setNearBuildingsContact((lat, lon, h, radius, height, step) =>
              this.nearMeshes
                ? this.nearMeshes.contactAt(lat, lon, h, radius, height, step)
                : { blocked: false, support: Number.NEGATIVE_INFINITY },
            );
            // (PLAN-DRONE-SIM-AAA DS4: the same buildings as solids, for the drone's collision set)
            setNearBuildingsSolids((lat, lon, reach) => this.nearMeshes?.solidsNear(lat, lon, reach) ?? []);
          }
          this.nearMeshes.update(this.farEye, box, performance.now());
          this.buildingFar.setHidden(this.nearMeshes.residentKeys(), performance.now());
        } else this.sceneryRaster.nearOn = false;
      } else if (this.sceneryRaster) {
        this.sceneryRaster.farOn = false;
        this.sceneryRaster.lampsOn = false;
        this.sceneryRaster.nearOn = false;
      }
      // (the trees' feet on the ground drawn, before they are culled — and before what else reads their words)
      this.treeFeet ??= new TreeFeet(this.device);
      this.treeFeet.on = this.treeFeetOn;
      this.treeFeet.encode(
        enc,
        () => this.prof.pass("trees' feet") ?? {},
        this.bodyBuf,
        sc.trees,
        this.treeGroundNow(),
        !!this.film || !!this.offline,
      );
      this.treeFeetNow = true;
      trees = this.sceneryRaster.encodeCull(
        enc,
        this.prof.pass("scenery raster cull"),
        frame,
        scp,
        sc.buffer,
        sc.forestCells,
        moved ? fr : this.tsmOff,
        sc.nodeCount,
      );
    }
    // (the patch's mesh for the window the cache moves to next, made ahead in a worker: no cut made in the frame)
    const runwayVec = this.paramsF.subarray(PARAMS.runways, PARAMS.sea);
    this.terrainRaster.prepare(level, this.terrainSurfaceCache?.upcomingWindow(level) ?? null, runwayVec);
    const sources = {
      params: this.paramBuf,
      table: this.bodyBuf,
      elevation: this.earthMaps.elev,
      tiles: this.earthTiles.texture,
      sampler: this.sampler,
    };
    // (the EOTS's thermal view draws the same ground from the jet — W13b)
    this.eotsMain = frame;
    this.eotsSources = sources;
    this.lastRings = this.terrainRings(frame, level, window, target, s);
    this.zoomDrawn = this.zoomGrid(enc, frame, level, window, this.lastRings, target, s);
    const drawn = this.terrainRaster.encodeVisibility(
      enc,
      sources,
      frame,
      level,
      window,
      runwayVec,
      (label, descriptor) => this.prof.pass(label, descriptor),
      trees ? (pass) => this.sceneryRaster!.draw(pass) : undefined,
      this.lastRings,
      // (past the last ring, or the patch alone: a mark one coarser — a seam, a step more of tolerance)
      this.farGround
        ? (last) =>
            terrainFarFrame(
              this.lastNear!,
              last?.frame ?? frame,
              last?.window ?? window,
              last?.level ?? level,
              rasterGroundCode((last?.rank ?? 0) + 1, (last?.step ?? 0) + 1),
              (last?.rank ?? 0) + 1,
            )
        : null,
      this.zoomDrawn,
    );
    // (the scenery's params when its raster ran this frame: its buildings cast into the cascades — Q4 S1)
    this.sunScp = trees ? this.earthScenery.params() : null;
    this.sunMeshKey = this.sunWindowsInKey
      ? `${level}:${window.i}:${window.j};${(this.lastRings ?? []).map((g) => `${g.level}:${g.window.i}:${g.window.j}:${g.hole.join(":")}`).join(";")}`
      : "";
    // (the zoom grid casts as it is drawn: again when it moves, and by quarters of its fades)
    if (this.zoomDrawn && this.terrainZoom) {
      const z = this.terrainZoom;
      this.sunMeshKey += `;zoom:${z.bakes}:${Math.ceil(4 * z.place.share)}:${Math.ceil(4 * z.place.gone)}`;
      const f = this.zoomDrawn.finer ? this.terrainFine : null;
      if (f) this.sunMeshKey += `;fine:${f.bakes}:${Math.ceil(4 * f.place.share)}:${Math.ceil(4 * f.place.gone)}`;
    }
    this.encodeSunShadow(enc, drawn);
    // (Q4 L2a: the ground's occlusion from this frame's distances, before the shading reads it — off: 1 written, nothing stale)
    // (off: one pass writing 1 as it is turned off — nothing stale read —, none after)
    const distTex = drawn ? this.terrainRaster.distanceTexture() : null;
    // (under a narrow field, what the image shows of the ground: where the zoom grid goes next)
    if (distTex && this.zoomCalled && this.terrainZoom)
      this.terrainZoom.sight.copy(enc, distTex, this.sightView(target, s), this.frameMs());
    if (distTex && target.ao && this.gtao && (this.gtaoOn || this.gtaoWasOn)) {
      this.gtao.strength = this.gtaoOn ? this.gtaoStrength : 0;
      if (this.gtao.encode(enc, distTex, target.ao, Math.tan((s.fov * Math.PI) / 360), this.prof.pass("ground occlusion")))
        this.gtaoWasOn = this.gtaoOn;
    }
    // (the trees' and buildings' shadow map, from the Sun — its frame into the table where drawn; else off: the rays)
    if (drawn && trees && this.treeShadow && this.treeShadowOn && this.tsmRedraw) {
      if (this.sceneryRaster!.encodeShadow(enc, this.prof.pass("trees' shadow map").timestampWrites)) {
        this.tsmDraws++;
        this.tsmFrame.set(this.tsmNext);
        this.tsmRevision = this.tsmRevisionNext;
        this.tsmNearKey = this.tsmNearKeyNext;
        this.tsmValid = true;
        this.device.queue.writeBuffer(this.bodyBuf, TABLE_TSM * 16, this.tsmFrame);
        this.tsmTableOn = true;
      }
    }
    // (the map valid and the raster on this frame: read — its frame put back if it was cleared —; else cleared after)
    const tsm = drawn && trees && this.treeShadow && this.treeShadowOn && this.tsmValid;
    if (tsm && !this.tsmTableOn) {
      this.device.queue.writeBuffer(this.bodyBuf, TABLE_TSM * 16, this.tsmFrame);
      this.tsmTableOn = true;
    }
    this.tsmDrawn = tsm;
    if (drawn && trees) {
      this.paramsF[MOUTH_LIST_AT + 6] = 1;
      this.device.queue.writeBuffer(this.paramBuf, (MOUTH_LIST_AT + 4) * 4, this.paramsF.subarray(MOUTH_LIST_AT + 4, MOUTH_LIST_AT + 8));
    }
  }

  /** The inspector's overlay on the final image, after the patch's visibility of this frame. */
  private encodeTerrainRasterInspector(enc: GPUCommandEncoder, target: Target, output: GPUTexture, s: Settings) {
    if (s.earthTerrainRasterView === "off" || !this.terrainRasterRequested) return;
    this.terrainRaster?.encodeInspector(enc, output, target.sceneDepth, (label, descriptor) => this.prof.pass(label, descriptor));
  }
  /** Experimental height-cache diagnostics, accessible through __bh.renderer. */
  /** (T4, the e2e's) a relief cache level as the GPU holds it after the last submitted frame: its previous bake's share on
   *  screen, its nodes' heights (its last bake) and its previous ones [m] */
  async terrainCacheLevel(k: number): Promise<{ share: number; ready: boolean; current: Float32Array; previous: Float32Array }> {
    const n = TERRAIN_CACHE_NODE_VEC4S * 16;
    const buf = this.device.createBuffer({ size: 32 + 2 * n, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(this.bodyBuf, (TABLE_TERRAIN + 2 * k) * 16, buf, 0, 32);
    enc.copyBufferToBuffer(this.bodyBuf, (TABLE_TERRAIN + TERRAIN_CACHE_HEADER + k * TERRAIN_CACHE_NODE_VEC4S) * 16, buf, 32, n);
    enc.copyBufferToBuffer(this.bodyBuf, (TABLE_TERRAIN_PREV + k * TERRAIN_CACHE_NODE_VEC4S) * 16, buf, 32 + n, n);
    this.device.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const f = new Float32Array(buf.getMappedRange().slice(0));
    buf.unmap();
    buf.destroy();
    return { share: f[7]!, ready: f[6]! > 0.5, current: f.slice(8, 8 + n / 4), previous: f.slice(8 + n / 4) };
  }
  /** The horizons' state in figures (H4 — TARS's "sky" telemetry, BH-API): the setting; a world's horizon maps — the world, its
   *  finer maps' mode (full: near; relief: looked at — H1b), baked or baking, the bake's time, their bytes, their weight in the
   *  tracer —; the Earth's — each relief level's horizons published and faded in (H5) */
  horizonStatus(s: Settings) {
    const h = this.horizonMaps.stats();
    const e = this.earthHorizons?.stats();
    return {
      on: s.horizonMaps !== false,
      world: h.body
        ? { body: h.body, mode: this.hdMap.mode, state: h.state, bakeMs: h.doneMs, bytes: h.bytes, weight: +this.horizonRow[0]!.toFixed(2) }
        : null,
      earth: e ? e.levels.map((l) => ({ level: l.level, published: !!l.published, weight: +l.weight.toFixed(2) })) : null,
    };
  }
  /** (H5) the Earth's horizons as the tracer reads them (TABLE_EARTH_HORIZON): the levels' headers (each 8 floats: the window's
   *  reference, its nodes a radian, D_bake, weight, cache level) and one level's node records (`slot` 0–2: levels 4–6; 8 floats a
   *  node — two sines a float, three steps a float, the node's height) — a diagnostic */
  async earthHorizonTable(slot: number): Promise<{ headers: Float32Array; nodes: Float32Array; terrainCache: boolean }> {
    const h = EH_HEADER_VEC4S * 16,
      n = EH_NODE_VEC4S * 16;
    const buf = this.device.createBuffer({ size: h + n, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(this.bodyBuf, TABLE_EARTH_HORIZON * 16, buf, 0, h);
    enc.copyBufferToBuffer(this.bodyBuf, (TABLE_EARTH_HORIZON + EH_HEADER_VEC4S + slot * EH_NODE_VEC4S) * 16, buf, h, n);
    this.device.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const f = new Float32Array(buf.getMappedRange().slice(0));
    buf.unmap();
    buf.destroy();
    return { headers: f.slice(0, h / 4), nodes: f.slice(h / 4), terrainCache: (this.featureKey & FEATURE_TERRAIN_CACHE) !== 0 };
  }
  /** The clear sky's harmonics as the tracer reads them (TABLE_SKY — sky ambient: the sky's radiance over the hemisphere at 0, 2,
   *  5 and 10 km over the camera's place): the twilight's measure (the sky's light on a level ground by the Sun's height). */
  async skyTable(): Promise<Float32Array> {
    const n = SKY_AMBIENT_VEC4S * 16;
    const buf = this.device.createBuffer({ size: n, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(this.bodyBuf, TABLE_SKY * 16, buf, 0, n);
    this.device.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const f = new Float32Array(buf.getMappedRange().slice(0));
    buf.unmap();
    buf.destroy();
    return f;
  }
  get terrainCacheStats() {
    const stats = this.terrainSurfaceCache?.stats() ?? {
      compiled: false,
      error: null,
      levelsReady: 0,
      builds: 0,
      invalidations: 0,
      stagingBytes: 0,
      uniformBytes: 0,
    };
    return { requested: this.terrainCacheWanted, tableBytes: TERRAIN_CACHE_VEC4S * 16, ...stats };
  }
  /** The warp's grids kept round the camera near the Earth (its geodetic place), before any pass of the frame. */
  private updateWarp(s: Settings, time: number) {
    let at: { lon: number; lat: number } | null = null;
    const eye = homePosition(s);
    if (this.warpGrid && eye) {
      const q = toBodyFixed("earth", eye, time).map((v) => v * M_METRES) as Vec3;
      const g = cartToGeodetic(WGS84_A, WGS84_F, q);
      if (g.h < 300_000) at = { lon: g.lon, lat: g.lat };
    }
    this.warpOut.update(at);
  }
  get variantReady() {
    return this.featureKey === FEATURES_ALL || !!this.variants.get(this.featureKey)?.rt;
  }
  /** The current kernel settled: its own, its realtime cascade done (its probe's, its aerial table's pass), the
   *  surface and the scenery asked for in it — a measure taken now is this kernel's (variantReady alone let a
   *  tuned variant be measured without its aerial table, or its scenery: tests/e2e/perf-suite.e2e.test.ts). */
  /** Bakes the giants' turbulence tile into the noise texture (system/giant-tile.ts; its settings overridable: tests). */
  async bakeGiantTile(o: Parameters<typeof bakeGiantTile>[2] = {}) {
    const tex = this.noise3d;
    this.giantTile = { state: "baking", ms: 0, gpuMs: 0 };
    const t = await bakeGiantTile(this.device, tex, o);
    if (tex !== this.noise3d) return;
    this.giantTile = { state: "done", ...t };
    if (!this.offline) this.invalidate();
  }
  /** The giants' tile read back (its frames and guards): tests, captures. */
  readGiantTile() {
    return readGiantTile(this.device, this.noise3d);
  }
  /** The noise texture (its noises, then the giants' tile): the e2e's shader slices read it. */
  get noiseTexture() {
    return this.noise3d;
  }
  get kernelsSettled() {
    if (this.featureKey === FEATURES_ALL) return false;
    const v = this.variants.get(this.featureKey);
    if (!v?.rt || v.busy) return false;
    if (this.earthSurface.active && (this.featureKey & 4096) === 0) return false;
    if (this.earthScenery.active && (this.featureKey & 8192) === 0) return false;
    return true;
  }
  /** the airfields' real weather when it came in (weather.ts, PLAN-METEO W7), the "real" setting's */
  weatherReal: WeatherState | null = null;
  /** the device was lost (its reason), or null */
  lost: string | null = null;
  onLost?: (why: string) => void;
  /** this renderer's generation: 1 at the start, one more for each made again after a loss (adopt) */
  generation = 1;

  /**
   * The Earth's medium maps (22.7 MB) downloaded ahead of need — 3 s after the first image and once the sky is
   * in, not while the shaders compile (PLAN-MONDE M3): at 20 Mbit/s they put a scene without the Earth's first
   * image back from 7.2 to 11.1 s, and beside the sky they held it back 4 s more (PLAN-TITRE-AAA E0). Not on a
   * connection the user asked to spare (Save-Data: they come when a view needs them); no texture made — the
   * scene's loader keeps the GPU's residency.
   */
  private prefetchEarthSoon() {
    if (!earthPrefetchWanted()) return;
    const device = this.device;
    void afterSkyPrefetch(3000).then(() => {
      if (this.lost) return;
      void prefetchEarthMaps(device).catch((error) => {
        gpuDiagnostics.record("earth-prefetch", error);
        console.warn("Earth prefetch unavailable:", error);
      });
    });
  }

  /**
   * The device destroyed with no mark — the page has not asked for it: what Safari reports when it loses the GPU
   * under the page (reason "destroyed", no message — the iPad, 9 Dec 2026). The witness that a loss the page did
   * not ask for is recovered whatever its reason (gpu-loss.ts); before, the game stayed on the dead device.
   */
  browserLoss() {
    this.device.destroy();
  }

  /** The device lost on purpose — its recovery tested (PLAN-MONDE M2): destroyed, told as a reset. */
  simulateLoss() {
    this.earthScenery.dispose();
    markSimulated(this.device);
    this.earthSurface.dispose();
    this.terrainSurfaceCache?.dispose();
    this.terrainRaster?.dispose();
    this.buildingFar?.dispose();
    this.buildingFar = null;
    this.streetFar?.dispose();
    this.streetSceneUnlisten?.();
    this.streetSceneUnlisten = null;
    this.streetFar = null;
    this.nearMeshes?.dispose();
    this.nearMeshes = null;
    this.sceneryRaster?.dispose();
    this.treeFeet?.dispose();
    this.device.destroy();
  }

  /**
   * A renderer made on a new device after this one's was lost takes over what the page gave the old one
   * (PLAN-MONDE M2): its callbacks, the tier measured this session, the profiler's switch, the refresh
   * measured, the cockpit's dash. The rest the page sends each frame, or the renderer loads as it is
   * needed (the maps, the meshes) — the sky and the chart, the page sends again.
   */
  adopt(old: Renderer) {
    this.generation = old.generation + 1;
    this.compileQuiet = old.compileQuiet;
    this.onLost = old.onLost;
    this.onGpuError = old.onGpuError;
    this.onTracerFailure = old.onTracerFailure;
    this.onAssets = old.onAssets;
    this.exportWords = old.exportWords;
    this.tier = old.tier;
    this.refreshMs = old.refreshMs;
    this.cockpitDash = old.cockpitDash;
    this.cockpitControls = old.cockpitControls;
    this.shipGear = old.shipGear;
    this.jetPose = old.jetPose;
    this.a320Pose = old.a320Pose;
    this.shuttlePose = old.shuttlePose;
    this.heliPose = old.heliPose;
    this.heliHung = old.heliHung;
    this.heliDeck = old.heliDeck;
    this.shuttleDeck = old.shuttleDeck;
    this.a320Deck = old.a320Deck;
    this.prof.enabled = old.prof.enabled;
    this.water = { ...old.water };
    this.weatherReal = old.weatherReal;
    // (the old one silenced: a frame of it still in flight, failing, no longer starts a recovery)
    old.onLost = undefined;
    old.onGpuError = undefined;
    old.onTracerFailure = undefined;
    old.onAssets = null;
  }
  /** uncaptured GPU errors so far, and who hears of them */
  gpuErrors = 0;
  /** of them, allocations refused (GPUOutOfMemoryError), and the last one's message */
  gpuOutOfMemory = 0;
  gpuOutOfMemoryLast = "";
  onGpuError?: (message: string) => void;

  /**
   * The frame (audit AR-07, wave 4.3 — Sam's choice of 13 Nov 2026: the renderer on ViewPose): its view from the frame's frozen pose
   * (game/view-pose.ts — the view's own settings, the scene's time it is drawn at), the player's preferences and the scene's from
   * `prefs`; no longer the mutable view settings whole (camera.viewSettings()): the view a reader of the pose saw is the one drawn.
   */
  frame(view: ViewPose, prefs: Settings, sceneChanged: boolean, timeChanged: boolean, displayChanged: boolean): FrameStats | null {
    const s = drawnSettings(view, prefs);
    const time = view.time;
    if (this.lost) return null;
    if (this.busy) return null;
    // (the EOTS's thermal view — PLAN-GUERRE-AAA W13b —: its own submit BEFORE the frame's — the cockpit samples the PCD's texture in this
    // frame: composited after it, each upload of the PCD's canvas showed the video area empty for a frame, ten times a second — Sam saw
    // « un max de flicker » —; its ground the last frame's — a frame late, its own uniforms)
    this.eotsFrame(s);
    // (PLAN-RENDU-VIDEO-AAA RV1: the stand-ins this frame draws, counted afresh)
    this.standInsNow.clear();
    // (the frame's frozen description — PLAN-J1 J1-1 —: its clocks read once, its camera now and before)
    {
      const c = cameraFrame(s, time);
      this.frameDesc = nextFrameDesc(this.frameDesc, {
        realMs: performance.now(),
        flightMs: frameNow(),
        simTime: time,
        camera: { right: c.right, up: c.up, fwd: c.fwd, tanHalf: Math.tan((s.fov * Math.PI) / 360) },
        view: c,
      });
    }
    // (J2-1: the Earth's tile pages in since the last image published before anything of this one is encoded — written to the GPU
    // under the publication's budget, their mips made in one submission, the levels' rectangles grown over them —: the table this
    // image reads, its version in the frame's description)
    // (RV8: a film captured — no cadence kept —, the pages all published, the loads started as they come)
    this.earthTiles.film = !!this.film && this.earthTiles.filmUnbounded;
    this.filmOpening = this.filmOpens();
    this.earthTiles.publish();
    this.frameDesc.pages = { version: this.earthTiles.pages.version, waiting: this.earthTiles.pages.size };
    if (s.earthTerrainRasterView === "off" && !s.earthTerrainRasterUse && s.earthPipeline !== "raster") this.terrainRaster?.suspend();
    else this.terrainRaster?.idle("waiting");
    // (polarization turned on or off: the live target remade with or without its buffer)
    this.wantPol = !!s.polarization;
    if (this.live && this.livePol !== this.wantPol) this.resize(this.live.width, this.live.height);
    if (this.offline) return this.offlineFrame(s, displayChanged);
    const t = this.live;
    if (!t) return null;
    const cv = this.context.canvas as HTMLCanvasElement;
    if (cv.width < 1 || cv.height < 1) return null;

    if ((sceneChanged && !this.evRedraw) || timeChanged) this.sceneAt = this.frameMs();
    this.evRedraw = false;
    if (sceneChanged) this.invalidate("scene");
    this.configureOutput(s);
    this.prof.begin();
    this.updateWarp(s, time);
    this.probePlanets(t, s, time);
    // (the near sea submits its own commands in the frame's midst: an encoder that can be cut there)
    const cut = this.nearSea?.water && t === this.live ? splitEncoder(this.device) : null;
    this.frameSplit = cut?.split ?? null;
    const enc = cut?.encoder ?? this.device.createCommandEncoder();
    // (the near body's horizon maps: a band of their bake — H1 —, sized on the profiler's measure of the last one)
    {
      const hdBody = this.hdMap.name ? SOLAR_BODIES.find((b) => b.map === this.hdMap.name) : undefined;
      // (the setting off: no bake, the maps dropped)
      const hzOn = s.horizonMaps !== false;
      this.horizonMaps.encode(
        enc,
        hzOn ? this.hdMap : { name: null, relief: this.hdMap.relief, dem: null },
        hdBody ? hdBody.radius * M_METRES : 1,
        () => this.prof.pass("horizon bake", { label: "horizon bake" }),
        this.prof.table().find((p) => p.label === "horizon bake")?.last,
      );
      // (their table row — read once the whole bake is in, for the HD body it was made for —: written when it changes; its
      // weight faded in over 1.5 s from the bake's end — H3: the long shadows never pop in)
      const row = this.horizonMaps.tableRows(hzOn && this.hdMap.dem ? this.hdMap.name : null);
      if (row[0]! > 0) {
        const now = this.frameMs();
        row[0] = this.horizonShare = this.horizonAt < 0 ? 0 : fadedIn(this.horizonShare, this.horizonAt, now, 1500);
        this.horizonAt = now;
      } else this.horizonAt = -1;
      if (row.some((v, i) => v !== this.horizonRow[i])) {
        this.horizonRow = row;
        this.device.queue.writeBuffer(this.bodyBuf, TABLE_HORIZON * 16, row);
        this.invalidate();
      }
    }
    let phase: FrameStats["phase"];
    let rows = 0;
    // (the scene traced this frame — not yet while its kernel compiles at the start)
    let traced = false;

    // (the tier's convergence cap, plan §3.5: a still view on weak hardware refines less)
    const effective = effectiveQuality(s, this.tier);
    const targetSpp = effective.targetSpp;
    this.liveTargetSpp = targetSpp;
    this.liveQualityError = s.adaptiveIntegrator ? (this.qualityCompile.error ?? undefined) : undefined;
    // (the quality kernel failed: a still view converges on the fixed-step kernel — the path taken
    // with the error control off — rather than drawing realtime frames for ever)
    const adaptive = s.adaptiveIntegrator && this.qualityCompile.state !== "failed";
    const rasterInspecting =
      this.terrainRasterRequested &&
      s.earthTerrainRasterView !== "off" &&
      t.width * t.height <= this.rasterMaxPixels &&
      !this.terrainRaster?.unavailable;
    // (the raster drawing the near Earth, held — the camera still, the game paused —: realtime frames go on, the image the
    // flight's, its kernels the same — no other key, nothing to compile —; the tracer refines in the photo mode alone)
    // (wanted and eligible — the near Earth, the raster chosen —: held before its kernels are in too, a pause at the load)
    const rasterHeld = this.rasterHold && (this.rasterEligibleNow || (this.lightStillTrace && this.nearEarthNow));
    // (the general quality kernel — every feature, the later scenes' fallback — only once the general
    // realtime one is in: two kernels this size compiling side by side are minutes on a slow D3D12 driver,
    // 5 min each on an RX 5700 XT; the still view does not wait for it, below; not while the raster holds the view —
    // minutes of a compile for a refinement that will not come)
    if (
      this.firstFrameDoneAt &&
      this.generalCompile.state === "ready" &&
      !sceneChanged &&
      !timeChanged &&
      !this.terrainRasterDiagnostic &&
      !rasterHeld &&
      adaptive &&
      this.sampleIndex < targetSpp
    )
      void this.qualityCompile.start();
    // (the scene's quality kernel still compiling in the background — asked for here, the camera still:
    // traceVariant's quality cascade — a still view keeps the realtime path: sampleIndex stays at 0, the
    // convergence starts when the kernel lands)
    if (
      sceneChanged ||
      timeChanged ||
      rasterInspecting ||
      rasterHeld ||
      // (C5: the world not drawn by the last realtime trace — stage 0 stood in, or the image was held —: the realtime path kept,
      // the scene's kernels tried again each frame; still, the view would refine on another kernel and the wait's hold let go)
      this.rtMissing ||
      (adaptive && this.sampleIndex < targetSpp && !(this.firstFrameDoneAt && this.traceVariant("q", this.cameraKey)))
    ) {
      phase = "realtime";
      this.frameStamp++;
      this.updateValidFrom(time);
      this.sampleIndex = 0;
      this.bandY = 0;
      // (R8: under the reprojection, the catalogue stars splatted where they fall — added over the
      // reprojected image, encodeTemporal; the pre-exposed radiance in 16.16 fixed point)
      // (not under a day's exposure near the ground — EV 14.6 over a sunlit Earth, 16.3 from the dusk on —: none would show,
      // the pass over the whole image for nothing, ~1 ms on an M1 — TERRE-UNREAL U6; elsewhere — the hole, its bright disk,
      // its lensed stars — always)
      // (the Earth's blue sky's rule: another world's — the Moon's black one — keeps its stars, as traced)
      const starsHidden =
        this.rasterEligibleNow &&
        !this.bodyRasterNow &&
        (this.skyPhysicalNow ? this.ev(s) < this.skyAnchorEV - STARS_HIDDEN_BELOW : this.ev(s) < STARS_MIN_EV);
      this.starsSplat = s.temporalReprojection && this.splatStars && !starsHidden;
      // (the raster drawing all the ground: the trace's rays are the sky's alone, at infinity, the history reprojecting it exactly as
      // the camera turns — quality-policy.ts skyBlockFloor)
      // (the Earth's: another world's sky — Gargantua's lensed disk — is not at infinity, its history does not fill such a block)
      const pinned = s.realtimeSubsampling === "auto" ? 0 : s.realtimeSubsampling;
      this.skyBlock =
        !pinned && this.rasterSkyBlock && this.rasterLiteNow && !this.bodyRasterNow
          ? skyBlockFloor({ altKm: this.liveAltKm, farGround: this.farGround, cloudPass: this.cloudPassDrawn, stars: !starsHidden })
          : 1;
      // (16 whatever the motion; a finer floor left to motionBlock's denser rays in a turn)
      const governed = this.skyBlock > 8 ? this.realtimeBlock : Math.max(this.realtimeBlock, this.skyBlock);
      const chosen = this.motionBlock(pinned || governed, s);
      const block = this.skyBlock > 8 ? Math.max(chosen, this.skyBlock) : chosen;
      if (block !== this.lastBlock) this.interleaveIndex = 0;
      let order = this.orders.get(block);
      if (!order) this.orders.set(block, (order = interleaveOrder(block)));
      const offset = order[this.interleaveIndex++ % order.length]!;
      let flags = FLAG_INTERLEAVED;
      if (s.temporalBlend < 1) flags |= FLAG_TEMPORAL;
      if (s.temporalReprojection) flags |= FLAG_REPROJECT;
      if (this.starsSplat) enc.clearBuffer(t.stars);
      this.writeParams(t, s, time, {
        block,
        // (the tier's ceilings: the kernel's cost follows the hardware — plan §3.5)
        eps: effective.realtimeEps,
        steps: effective.realtimeSteps,
        y0: 0,
        y1: t.height,
        accumulate: false,
        sampleIndex: 0,
        flags,
        offset,
        stars: this.starsSplat ? preExposure(this.ev(s)) * 65536 : 0,
      });
      this.encodeCockpitMask(enc, t, s, block);
      this.tracingRealtime = true;
      // (A1's witness: the scene held back as if its kernel were missing — __bh.loads.holdImage)
      traced =
        performance.now() >= this.holdSceneUntil &&
        this.dispatchTrace(enc, t, Math.ceil(t.width / block), Math.ceil(t.height / block), false, s);
      this.tracingRealtime = false;
      this.rtMissing = !traced || this.stage0Now;
      // (C4: the scene's image come back after stage 0 — its going off, drawn by encodePost)
      this.fadeStage0(traced);
      this.dispatchEnv(enc, t, s);
      this.lastBlock = block;
      this.lastOffset = offset;
    } else if (this.sampleIndex < targetSpp) {
      phase = "converging";
      this.frameStamp++;
      this.validFrom = this.epoch;
      this.frameTimes.length = 0;
      const y0 = this.bandY;
      const y1 = Math.min(t.height, y0 + this.bandRows);
      rows = y1 - y0;
      let flags = 0;
      if (adaptive) flags |= FLAG_ADAPTIVE_RK;
      if (s.noiseThreshold > 0) flags |= FLAG_ADAPTIVE_SPP;
      this.writeParams(t, s, time, {
        block: 1,
        eps: s.qualityEps,
        steps: s.qualitySteps,
        y0,
        y1,
        accumulate: this.sampleIndex > 0,
        sampleIndex: this.sampleIndex,
        flags,
        tol: s.integratorTolerance,
        noise: effective.noiseThreshold,
        minSpp: 8,
      });
      // (the band's trace timed on the GPU: its own cost a row — the bands' measure below)
      traced = this.dispatchTrace(enc, t, t.width, rows, adaptive, undefined, (ms) => (this.bandRowMs = ms / rows));
      if (this.sampleIndex < 32) this.dispatchEnv(enc, t, s);
      // (no kernel yet: the band traced again next frame — the image does not converge on nothing)
      if (traced) {
        this.bandY = y1;
        if (this.bandY >= t.height) {
          this.bandY = 0;
          this.sampleIndex++;
        }
      }
    } else {
      phase = "converged";
      // (PLAN-J7 J7-4: a converged image is no wait — the pill closed here, the early return below skipped its note; a converging
      // band left it open on a still scene, « Compiling … · 2 s » frozen for minutes, a320-deck 14 Nov)
      if (this.firstFrameDoneAt) this.noteSceneTracer(false);
      this.sceneFresh = true;
      // (the rain moving over a still image: drawn every frame — held with the time, not)
      const rainMoves = !!this.rain && this.rainClock !== this.rainDrawn;
      this.rainDrawn = this.rainClock;
      // (PLAN-SCANNER-AAA SC1: the scanner moving over a still image — drawn each frame it shows, and once more after it to take it
      // off: its pass writes the finished image, rebuilt from the accumulation by encodePost)
      const scanMoves = !!this.scan?.active || this.scanDrawn;
      if (this.lastPhase === "converged" && !displayChanged && !this.chartDirty && !rainMoves && !scanMoves) return this.stats(phase, t);
    }

    this.writeResolve(t, s);
    this.writeDisplay(s, t, cv.width, cv.height, false, true, this.hdrActive);
    this.taPhase = phase;
    this.encodePost(enc, t, s);
    const outTex = this.context.getCurrentTexture();
    this.encodeDisplay(enc, t, this.canvasPipeline, outTex.createView());
    this.lastMPerM = 1476.625 * (s.massSolar || 1);
    const craft = this.craftImage(t, s);
    // (the GIS drape: over the displayed image, on its ground — PLAN-GIS-VIEWER-AAA G2, PLAN-GIS-LUNE-MARS-AAA LM2)
    if (this.gisDrapeShown && this.gisDrapeP)
      this.gisDrapeP.encode(
        enc,
        outTex.createView(),
        outTex.format,
        outTex.width,
        outTex.height,
        t.sceneDepth,
        t.width,
        t.height,
        this.rasterPrimaryOn ? (this.terrainRaster?.distanceTexture() ?? null) : null,
        this.lastMPerM,
        this.hdrActive,
        // (the raster's rays' sub-pixel offset this frame: the visibility's texels read where they were drawn)
        this.rasterHaltonNow ? this.haltonNdc(t) : [0, 0],
        // (the profiler's row asked only when the pass is encoded: an unwritten one would read as a time)
        () => this.prof.pass("gis drape").timestampWrites,
        // (V1, the GIS in flight: the craft drawn after the history kept over the drape)
        craft && { tex: craft.image, mask: craft.scene, rect: craft.rect },
      );
    // (the GIS lines at their height — the timed tracks, PLAN-DRONE-AAA D1 —: over the drape, hidden by the scene's depth, off the craft)
    if (this.gisLinesShown && this.gisLinesP)
      this.gisLinesP.encode(
        enc,
        outTex.createView(),
        outTex.format,
        outTex.width,
        outTex.height,
        t.sceneDepth,
        t.width,
        t.height,
        this.lastMPerM,
        this.hdrActive,
        () => this.prof.pass("gis lines").timestampWrites,
        // (its distances where it is only partly drawn: a line before the tower's lattice seen — D3, 10 Dec 2026)
        craft && { tex: craft.image, mask: craft.scene, rect: craft.rect, dist: craft.dist },
      );
    this.encodeTerrainRasterInspector(enc, t, outTex, s);
    this.encodeEotsInset(enc, outTex);
    this.encodeDeepSky(enc, s, t, outTex.createView(), outTex.format, outTex.width, outTex.height, false);
    this.encodeChart(enc, s, t, outTex.createView(), outTex.format, outTex.width, outTex.height, false);
    this.chartDirty = false;
    const auto = s.realtimeSubsampling === "auto";
    const used = this.lastBlock;
    // (the raster's shading rate this frame, when the governor chooses it — earthRasterShading "auto")
    // (J2-7: the Earth's rate fixed at 1 under its material — no measure for the governor then)
    const rate =
      this.rasterPrimaryOn && s.earthRasterShading === "auto" && !(this.rasterLiteNow && !this.bodyRasterNow) ? this.rasterRate : 0;
    const generation = this.timingGeneration;
    // (J2-0's instruments, off by default: the tiles' publication closed for this image, the image's sharpness)
    this.earthTiles.pubFrame();
    if (this.sharpProbe && t === this.live) this.encodeSharp(enc, t, s, phase);
    this.keepMotion(enc);
    this.submit(
      enc,
      (ms) => {
        if (phase === "realtime" && auto && !this.terrainRasterDiagnostic && generation === this.timingGeneration) {
          // (the rate first: adaptBlock leaves out — and counts down — the frames after new resources)
          if (rate) this.adaptRasterRate(ms, this.frameBudget(s), rate, used);
          this.adaptBlock(ms, this.frameBudget(s), used);
        }
        if (phase === "converging" && rows > 0) {
          // (a row's cost: the trace pass's own, timed on the GPU — the frame's other passes, the cockpit's, the post's, are
          // no row's: on an M1 their ~60 ms against an 18 ms budget held the bands at 8 rows, ~8.5 s a pass —; the whole
          // frame's without the timestamps)
          const perRow = this.bandRowMs > 0 ? this.bandRowMs : ms / rows;
          // (the bands sized to the quality's frame budget — the Game's 16 ms keeps 60 fps while the image
          // refines —, 28 ms at most for the finer qualities; twice the last band at most: the sky's rows cost little, the
          // ground's below them much, and the time read back comes a frame or two late)
          const band = Math.min(28, this.frameBudget(s));
          const want = 0.5 * this.bandRows + 0.5 * (band / Math.max(perRow, 1e-3));
          this.bandRows = Math.round(Math.min(t.height, 2 * this.bandRows, Math.max(8, want)));
        }
      },
      traced,
    );
    // (a scene whose kernel still compiles, the general one not in yet: the last image stays — said)
    if (this.firstFrameDoneAt && phase !== "converged") this.noteSceneTracer(!traced);
    this.sceneFresh = phase === "converged" || traced;
    this.lastPhase = phase;
    return this.stats(phase, t);
  }

  private sceneTracerShown = false;
  /** the pill (splash.ts's AssetPill) while the scene's tracer compiles and nothing else can draw it */
  private noteSceneTracer(waiting: boolean) {
    if (waiting === this.sceneTracerShown) return;
    this.sceneTracerShown = waiting;
    if (waiting)
      loading.stage("scene-tracer", t("Compiling the ray tracer for this scene"), {
        indeterminate: true,
        eta: 30,
        remaining: () => this.sceneCompileEta(),
      });
    else loading.done("scene-tracer");
  }

  /**
   * Auto subsampling: coarser blocks when realtime frames exceed ~36 ms; finer ones when the
   * predicted cost at the next finer level (∝ number of rays) stays under ~26 ms.
   */
  /**
   * Picks the realtime block size for a GPU time budget per frame. Part of a frame's cost is fixed
   * (resolve, gather, bloom, display at full resolution — and what the browser's compositing makes it
   * wait, which no block size changes), so the cost of another block size is not simply ∝ its number
   * of rays: each size keeps its own measured time (EMA, remembered BLOCK_MEMORY ms); an unmeasured
   * finer size is predicted with half the frame assumed fixed. A coarser image only when it pays: the
   * coarser size not measured lately (tried), or measured a tenth faster at least; a finer one when it
   * fits the budget, or when it costs the frame no more than a tenth over the fastest size measured
   * (the frame bound elsewhere, the budget out of reach: the image kept sharp for nothing lost).
   */
  private adaptBlock(ms: number, budget: number, b: number) {
    const now = performance.now();
    const fresh = (x: number) => {
      const m = x ? this.blockMs.get(x) : undefined;
      return m && now - m.at < BLOCK_MEMORY ? m : undefined;
    };
    // (smoothed well: with two frames in flight, one frame's time swings from a third to twice the mean)
    // (a frame after new resources or a probe reset is left out; a spike is bounded by twice the recent
    // median: a hitch — the main thread busy, a compile — does not make the image coarser for seconds)
    if (this.eventFrames > 0) {
      this.eventFrames--;
      return;
    }
    // (a frame of the motion's denser rays: neither the block's time nor the recent median's — its block one finer
    // while the turn lasts, its cost not what the automatic choice weighs)
    if (this.lastFrameDense) return;
    const rec = this.recentMs;
    rec.push(ms);
    if (rec.length > 15) rec.shift();
    const med = [...rec].sort((x, y) => x - y)[rec.length >> 1]!;
    ms = Math.min(ms, 2 * med);
    const m = fresh(b);
    const est = m ? 0.85 * m.ms + 0.15 * ms : ms;
    this.blockMs.set(b, { ms: est, at: now });
    // (the sky's floor — skyBlock — takes the place of a finer choice, the governor going on from it; its 16 is out of the governor's
    // hands, the choice kept as it was for when the trace draws ground again)
    const floor = this.skyBlock;
    if (b !== Math.max(this.realtimeBlock, floor) || !BLOCKS.includes(b)) return; // (a frame drawn before the last change)
    const i = BLOCKS.indexOf(b);
    const finer = i > 0 && BLOCKS[i - 1]! >= floor ? BLOCKS[i - 1]! : 0;
    const coarser = i < BLOCKS.length - 1 ? BLOCKS[i + 1]! : 0;
    const kf = fresh(finer),
      kc = fresh(coarser);
    let best = est;
    for (const x of BLOCKS) best = Math.min(best, fresh(x)?.ms ?? Infinity);
    // (what the frame may cost: the budget, or a tenth over the fastest size when none reaches it)
    const limit = Math.max(budget, 1.1 * best);
    // (the trace pass's own time from the GPU profiler: only it grows as (b / finer)²; without it,
    // half the frame assumed to)
    const trace = this.prof.traceMs();
    const guess = trace > 0 ? est + trace * ((b / finer) ** 2 - 1) : est * (0.5 + 0.5 * (b / finer) ** 2);
    const finerFits = !!finer && (kf ? kf.ms <= limit : guess < 0.9 * limit);
    const coarserPays = !!coarser && (kc ? kc.ms < 0.9 * est && est > 1.1 * limit : est > 1.1 * budget);
    // (decided on time, not frames: 150 ms over the budget for a coarser block, 400 ms of room for a
    // finer one — the same at 20 fps as at 120)
    if (coarserPays) {
      this.slowMs += ms;
      this.fastMs = 0;
    } else if (finerFits) {
      this.fastMs += ms;
      this.slowMs = 0;
    } else {
      this.slowMs = this.fastMs = 0;
    }
    if (this.slowMs >= 150) {
      this.realtimeBlock = coarser;
      this.slowMs = 0;
    } else if (this.fastMs >= 400) {
      this.realtimeBlock = finer;
      this.fastMs = 0;
    }
  }

  /** This frame without the raster's primary visibility (its shading kernels not compiled yet): the trace takes its pixels
   *  — the parameters' rate and the reconstruction's rewritten for this submission. */
  private dropRasterPrimary(t: Target) {
    this.rasterPrimaryOn = false;
    this.rasterHaltonNow = false;
    this.rasterDetailNow = false;
    this.paramsF[MOUTH_LIST_AT + 5] = 0;
    this.device.queue.writeBuffer(this.paramBuf, (MOUTH_LIST_AT + 4) * 4, this.paramsF.subarray(MOUTH_LIST_AT + 4, MOUTH_LIST_AT + 8));
    this.device.queue.writeBuffer(t.resolveBuf, 20, new Float32Array([0]));
  }
  /** The near Earth's pipeline this frame: the setting's (its fallback to the traced one when too heavy — rasterFellBack — retired
   *  on Sam's decision (b), 15 Nov 2026: the traced one was faster on kerr-mini only by losing the clouds, the sea, the displays). */
  earthPipelineNow(s: Pick<Settings, "earthPipeline">): "raster" | "trace" {
    return s.earthPipeline === "raster" ? "raster" : "trace";
  }
  /** The raster's shading rate (1, 2, 4, 8, 16: one pixel in so many a frame): the setting's, or with "auto" the
   *  governor's — from the hardware tier's start (RASTER_RATE_START), then by the measured frame time. */
  private rasterRateFor(s: Pick<Settings, "earthRasterShading" | "realtimeSubsampling">): number {
    const fixed = RASTER_RATE_OF[s.earthRasterShading];
    if (fixed) return fixed;
    if (!this.autoRasterRate) this.autoRasterRate = RASTER_RATE_START[this.tier.level];
    return this.autoRasterRate;
  }
  /**
   * The raster's automatic shading rate (earthRasterShading "auto"), as adaptBlock the traced block: a pixel in so many
   * shaded a frame — the shading is the raster's main cost (docs/progress/raster-aaa/PERF-2026-10-21.md: 1/4 → 1/16, the
   * surfaces' shading 17–23 → 5–8 ms) —, coarser once the frame stays over its budget with the sky's block already
   * coarse (150 ms × 2: the block goes first), finer once it has had room for 1.5 s and the finer rate fits (measured,
   * or guessed: the shading's share doubled). Between one in two and one in sixteen; BLOCK_MEMORY per rate.
   */
  private adaptRasterRate(ms: number, budget: number, rate: number, block: number) {
    if (this.eventFrames > 0 || this.lastFrameDense) return;
    const now = performance.now();
    const fresh = (x: number) => {
      const m = x ? this.rasterRateMs.get(x) : undefined;
      return m && now - m.at < BLOCK_MEMORY ? m : undefined;
    };
    const rec = this.recentMs;
    if (rec.length) {
      const med = [...rec].sort((x, y) => x - y)[rec.length >> 1]!;
      ms = Math.min(ms, 2 * med);
    }
    const m = fresh(rate);
    const est = m ? 0.85 * m.ms + 0.15 * ms : ms;
    this.rasterRateMs.set(rate, { ms: est, at: now });
    if (rate !== this.autoRasterRate) return; // (a frame drawn before the last change)
    const i = (RASTER_RATES_AUTO as readonly number[]).indexOf(rate);
    const finer = i > 0 ? RASTER_RATES_AUTO[i - 1]! : 0;
    const coarser = i >= 0 && i < RASTER_RATES_AUTO.length - 1 ? RASTER_RATES_AUTO[i + 1]! : 0;
    const kf = fresh(finer);
    const coarserPays = !!coarser && est > 1.1 * budget && block >= 4;
    const finerFits = !!finer && (kf ? kf.ms <= 0.9 * budget : est < 0.55 * budget);
    if (coarserPays) {
      this.rateSlowMs += ms;
      this.rateFastMs = 0;
    } else if (finerFits) {
      this.rateFastMs += ms;
      this.rateSlowMs = 0;
    } else {
      this.rateSlowMs = this.rateFastMs = 0;
    }
    if (this.rateSlowMs >= 300) {
      this.autoRasterRate = coarser;
      this.rateSlowMs = 0;
    } else if (this.rateFastMs >= 1500) {
      this.autoRasterRate = finer;
      this.rateFastMs = 0;
    }
  }
  /** the automatic shading rate now (0: not chosen yet) and its frames' times by rate */
  private autoRasterRate = 0;
  private rasterRateMs = new Map<number, { ms: number; at: number }>();
  private rateSlowMs = 0;
  private rateFastMs = 0;
  /** the automatic shading rate (earthRasterShading "auto"): the coarsest it may go — the governor's scale waits for it */
  get rasterRateCoarsest() {
    return this.rasterPrimaryOn && this.rasterRate >= RASTER_RATES_AUTO[RASTER_RATES_AUTO.length - 1]!;
  }

  /**
   * The realtime block while the image slides fast (settings.motionDetail): one finer — 4 → 3, 6 → 4, 8 → 6 — once the
   * camera's line of sight turns faster than MOTION_DENSE_IN pixels a second for 200 ms (over 8 frames: the shake's
   * jitter cancels), and with "low" once the seen ground slides faster than GROUND_DENSE_IN (imageGroundPx: low and
   * fast, straight on); back once both are under their lower lines for 300 ms. The history gives way then and the image
   * is the reconstruction of the frame's rays (docs/PLAN-RENDU-PERF.md 12., 13.): more of them, their cost while it
   * lasts. The automatic block and the dynamic resolution leave these frames out (lastFrameDense).
   */
  private motionBlock(block: number, s: Settings): number {
    const now = this.frameMs();
    if (s.motionDetail === "off" || block < 3) {
      this.motionDenseOn = false;
      return block;
    }
    // (on after 200 ms over the line — a gust's jolt in straight flight is not a turn —, off after 300 ms under the other)
    const low = s.motionDetail === "low";
    const over = this.imageTurnPx > MOTION_DENSE_IN || (low && this.imageGroundPx > GROUND_DENSE_IN);
    const under = this.imageTurnPx < MOTION_DENSE_OUT && (!low || this.imageGroundPx < GROUND_DENSE_OUT);
    if (over) {
      this.motionTurnSince ||= now;
      if (now - this.motionTurnSince > 200) this.motionDenseOn = true;
      this.motionCalmSince = 0;
    } else {
      this.motionTurnSince = 0;
      if (this.motionDenseOn && under) {
        this.motionCalmSince ||= now;
        if (now - this.motionCalmSince > 300) this.motionDenseOn = false;
      } else this.motionCalmSince = 0;
    }
    return this.motionDenseOn ? BLOCKS[BLOCKS.indexOf(block) - 1]! : block;
  }
  /** the camera's turn: its line of sight's over its last 8 frames [px a second] — motionBlock's measure in a turn */
  imageTurnPx = 0;
  /** the seen ground's slide: its mean over fifteen of the view's directions, the sky's nothing [px a second] —
   *  motionBlock's measure in low flight */
  imageGroundPx = 0;
  private fwdPast: { f: Vec3; at: number }[] = [];
  private motionDenseOn = false;
  private motionCalmSince = 0;
  private motionTurnSince = 0;

  private liveTargetSpp = 0;
  private liveQualityError: string | undefined;

  private stats(phase: FrameStats["phase"], t: Target): FrameStats {
    const frac = this.bandY / Math.max(t.height, 1);
    return {
      phase,
      targetSpp: this.liveTargetSpp,
      qualityError: this.liveQualityError,
      block: this.lastBlock,
      spp: phase === "realtime" ? 0 : this.sampleIndex + (phase === "converging" ? frac : 0),
      gpuMs: this.lastGpuMs,
      width: t.width,
      height: t.height,
    };
  }

  // ------------------------------------------------------------------------------------ offline
  get offlineActive() {
    return !!this.offline;
  }
  /** the offline render's scene (its settings, time, image size), or null */
  get offlineScene(): { settings: Settings; time: number; width: number; height: number } | null {
    const o = this.offline;
    return o ? { settings: o.settings, time: o.time, width: o.target.width, height: o.target.height } : null;
  }

  get offlineState(): OfflineStatus | null {
    return this.offline ? this.offlineStatus(this.offline) : null;
  }

  /** Starts a render of the current scene, frozen in time, at an arbitrary resolution. */
  /** The Earth's maps and terrain tiles the view wants are in (none loading). */
  get earthSettled() {
    return (
      !this.earthTiles.anyPending &&
      !this.earthSurface.pending &&
      !this.earthScenery.pending &&
      !this.earthHeld &&
      !(this.earthWant && this.earthWant !== this.earthMaps.tier) &&
      !(this.earthIsNear && !this.earthMaps.tier)
    );
  }
  /** the camera in the Earth's local patch (its maps wanted, whether or not asked for yet) */
  private earthIsNear = false;

  startOffline(s: Settings, time: number, opts: OfflineOptions) {
    this.envReset = true; // the spaceship's light probe: from this camera only (video frames)
    this.cancelOffline();
    this.offline = {
      target: this.createTarget(opts.width, opts.height, s.polarization),
      settings: structuredClone(s),
      time,
      opts,
      sampleIndex: 0,
      bandY: 0,
      bandRows: 8,
      elapsed: 0,
      lastTick: performance.now(),
      paused: false,
      done: false,
      shown: false,
      tiles: this.earthTiles.stamp,
      surface: this.earthSurface.stamp,
      scenery: this.earthScenery.stamp,
      look: opts.look ? opts.look === "camera" : this.lookCamera,
    };
  }

  pauseOffline(paused: boolean) {
    if (!this.offline) return;
    this.offline.paused = paused;
    this.offline.lastTick = performance.now();
    this.offline.shown = false;
  }

  /** Changes the per-frame GPU budget of a running job. */
  setOfflineBudget(ms: number) {
    if (this.offline) this.offline.opts.budgetMs = ms;
  }

  cancelOffline() {
    if (!this.offline) return;
    const t = this.offline.target;
    this.offline = null;
    this.device.queue.onSubmittedWorkDone().then(() => this.destroyTarget(t));
    this.invalidate();
  }

  private offlineStatus(job: OfflineJob): OfflineStatus {
    const { opts, target } = job;
    const spp = job.sampleIndex + job.bandY / target.height;
    const progress = job.done ? 1 : Math.min(1, spp / opts.spp);
    return {
      width: target.width,
      height: target.height,
      progress,
      spp,
      targetSpp: opts.spp,
      elapsed: job.elapsed,
      eta: progress > 0.002 && !job.done ? (job.elapsed * (1 - progress)) / progress : NaN,
      paused: job.paused,
      done: job.done,
      error: job.error,
    };
  }

  private offlineFrame(display: Settings, displayChanged: boolean): FrameStats | null {
    const job = this.offline!;
    const t = job.target;
    // the frozen scene, with the live exposure / tone mapping / bloom so they stay adjustable
    const s = {
      ...job.settings,
      exposure: display.exposure,
      tonemap: display.tonemap,
      bloom: display.bloom,
      hdr: display.hdr,
      hdrPeak: display.hdrPeak,
    };
    this.configureOutput(s);
    const cv = this.context.canvas as HTMLCanvasElement;
    const now = this.frameMs();
    const working = !job.paused && !job.done && !job.error;
    if (working) job.elapsed += (now - job.lastTick) / 1000;
    job.lastTick = now;
    const result = (): FrameStats => ({
      phase: "offline",
      block: 1,
      spp: job.sampleIndex,
      gpuMs: this.lastGpuMs,
      width: t.width,
      height: t.height,
      offline: this.offlineStatus(job),
      qualityError: job.fixedSteps,
    });
    if (!working && job.shown && !displayChanged) return result();
    // (the quality kernel still compiling: the job waits — the dialog polls offlineState.done; failed:
    // the job renders on the fixed-step kernel, as with the error control off, and the status says so)
    if (job.opts.tolerance > 0 && !this.qualityPipeline && !job.fixedSteps) {
      void this.qualityCompile.start();
      if (this.qualityCompile.state !== "failed") return result();
      job.fixedSteps = this.qualityCompile.error ?? "Quality pipeline unavailable";
    }
    const adaptive = job.opts.tolerance > 0 && !job.fixedSteps;
    if (job.error) return result();

    const enc = this.device.createCommandEncoder();
    let rows = 0;
    // (the terrain tiles come in while it renders: started again on them)
    if (job.tiles !== this.earthTiles.stamp || job.surface !== this.earthSurface.stamp || job.scenery !== this.earthScenery.stamp) {
      job.tiles = this.earthTiles.stamp;
      job.surface = this.earthSurface.stamp;
      job.scenery = this.earthScenery.stamp;
      job.sampleIndex = 0;
      job.bandY = 0;
      job.done = false;
    }
    if (working) {
      this.frameStamp++;
      const o = job.opts;
      const y0 = job.bandY;
      const y1 = Math.min(t.height, y0 + job.bandRows);
      rows = y1 - y0;
      let flags = 0;
      if (adaptive) flags |= FLAG_ADAPTIVE_RK;
      if (o.noiseThreshold > 0) flags |= FLAG_ADAPTIVE_SPP;
      this.writeParams(t, s, job.time, {
        block: 1,
        eps: o.eps,
        steps: o.maxSteps,
        y0,
        y1,
        accumulate: job.sampleIndex > 0,
        sampleIndex: job.sampleIndex,
        flags,
        tol: o.tolerance,
        noise: o.noiseThreshold,
        minSpp: o.minSpp,
        shutter: o.shutter,
      });
      // (the scene's kernel still compiling, the general one not in yet: the band traced again next frame)
      const traced = this.dispatchTrace(enc, t, t.width, rows, adaptive);
      this.dispatchEnv(enc, t, s);
      if (traced) job.bandY = y1;
      if (traced && job.bandY >= t.height) {
        job.bandY = 0;
        job.sampleIndex++;
        // (not before the Earth's maps and its terrain tiles are in: they would come into the next frame)
        if (job.sampleIndex >= o.spp && this.earthSettled) job.done = true;
      }
    }
    this.writeResolve(t, s);
    this.writeDisplay(s, t, cv.width, cv.height, true, true, this.hdrActive);
    this.encodePost(enc, t, s);
    const outTex = this.context.getCurrentTexture();
    this.encodeDisplay(enc, t, this.canvasPipeline, outTex.createView());
    this.encodeDeepSky(enc, s, t, outTex.createView(), outTex.format, outTex.width, outTex.height, true);
    this.encodeChart(enc, s, t, outTex.createView(), outTex.format, outTex.width, outTex.height, true);
    this.chartDirty = false;
    this.submit(enc, (ms) => {
      if (rows > 0) {
        const perRow = ms / rows;
        job.bandRows = Math.round(Math.min(t.height, Math.max(2, 0.5 * job.bandRows + 0.5 * (job.opts.budgetMs / Math.max(perRow, 1e-3)))));
      }
    });
    job.shown = true;
    return result();
  }

  // ------------------------------------------------------------------------------------ validation
  /**
   * Precision probe: integrates equatorial rays (impact parameter b, initial p_r at r0) on the GPU
   * with the quality integrator, with or without compensated summation, and returns their final
   * states (compare with scripts/precision-probe.ts, float64).
   */
  async precisionProbe(
    job: { a: number; rEscape: number; captureTol: number; rays: { r: number; theta: number; L: number; pr: number; pth: number }[] },
    tol: number,
    compensated: boolean,
  ) {
    const d = this.device;
    const module = d.createShaderModule({ code: this.traceSource });
    const pipeline = await d.createComputePipelineAsync({
      layout: "auto",
      label: "precision probe",
      compute: { module, entryPoint: "probe", constants: { QUALITY_PIPELINE: 1 } },
    });
    const params = new Float32Array(PARAM_VEC4S * 4);
    params.set([job.a, horizon(job.a), isco(job.a), 22], 8 * 4);
    params.set([0.02, 400000, job.rEscape, job.captureTol], 10 * 4);
    params.set([0, 0, 0, 1], 19 * 4);
    const pbuf = d.createBuffer({ size: params.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(pbuf, 0, params);
    const io = new Float32Array(job.rays.length * 12);
    job.rays.forEach((r, i) => io.set([r.r, r.theta, r.L, r.pr, r.pth, tol, compensated ? 1 : 0, 0], i * 12));
    const buf = d.createBuffer({ size: io.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(buf, 0, io);
    const read = d.createBuffer({ size: io.byteLength, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    // the integrator's helpers reach `bodies` (binding 15); with no bodies (P.bodyCfg.x = 0) it is never
    // read, but the layout wants it: an empty one rather than the scene's
    const bodies = d.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE });
    const enc = d.createCommandEncoder();
    const pass = enc.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(
      0,
      d.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: pbuf } },
          { binding: 12, resource: { buffer: buf } },
          { binding: 15, resource: { buffer: bodies } },
        ],
      }),
    );
    pass.dispatchWorkgroups(Math.ceil(job.rays.length / 64));
    pass.end();
    enc.copyBufferToBuffer(buf, 0, read, 0, io.byteLength);
    d.queue.submit([enc.finish()]);
    await read.mapAsync(GPUMapMode.READ);
    const out = new Float32Array(read.getMappedRange().slice(0));
    read.unmap();
    for (const b of [pbuf, buf, read, bodies]) b.destroy();
    return job.rays.map((_, i) => ({
      state: Array.from(out.subarray(i * 12, i * 12 + 4)),
      fate: out[i * 12 + 6]!,
      steps: out[i * 12 + 7]!,
      crossings: Array.from(out.subarray(i * 12 + 8, i * 12 + 8 + out[i * 12 + 11]!)),
    }));
  }

  // ------------------------------------------------------------------------------------ export
  private async readTexture(tex: GPUTexture, w: number, h: number, bpp: number): Promise<Uint8Array> {
    const bytesPerRow = Math.ceil((w * bpp) / 256) * 256;
    const buf = this.device.createBuffer({ size: bytesPerRow * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: tex, mipLevel: 0 }, { buffer: buf, bytesPerRow }, [w, h]);
    this.device.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const src = new Uint8Array(buf.getMappedRange());
    const out = new Uint8Array(w * h * bpp);
    for (let y = 0; y < h; y++) out.set(src.subarray(y * bytesPerRow, y * bytesPerRow + w * bpp), y * w * bpp);
    buf.unmap();
    buf.destroy();
    return out;
  }

  private exportTarget(): Target {
    if (this.lost || this.offline?.error) throw new Error(this.lost ?? this.offline!.error);
    return this.offline?.target ?? this.live!;
  }

  /** Tone-mapped image of a target at its native resolution (8- or 16-bit float output). */
  private async renderDisplayed(
    s: Settings,
    t: Target,
    bits: 8 | 16,
    shown = false,
    // (PV6 — the promo films' HDR10: the display's extended-range mapping, as the HDR canvas receives it, at the canvas's size)
    hdr?: { width: number; height: number },
  ): Promise<{ data: Uint8Array; width: number; height: number }> {
    const { tex, enc, width: w, height: h } = await this.displayedTexture(s, t, bits, shown, hdr);
    this.device.queue.submit([enc.finish()]);
    const data = await this.readTexture(tex, w, h, bits === 8 ? 4 : 8);
    tex.destroy();
    return { data, width: w, height: h };
  }

  /** The tone-mapped image of a target drawn into a texture of its own (renderDisplayed's, unread): its encoder left to submit. */
  private async displayedTexture(
    s: Settings,
    t: Target,
    bits: 8 | 16,
    shown = false,
    hdr?: { width: number; height: number },
  ): Promise<{ tex: GPUTexture; enc: GPUCommandEncoder; width: number; height: number }> {
    if (bits === 8) {
      await this.export8Compile.start();
      if (!this.export8Pipeline) throw new Error(`Export pipeline unavailable: ${this.export8Compile.error}`);
      if (t !== this.exportTarget()) throw new Error("The export target changed while its pipeline compiled");
      this.bindDisplay(t);
    }
    const format: GPUTextureFormat = bits === 8 ? "rgba8unorm" : "rgba16float";
    const pipeline = bits === 8 ? this.export8Pipeline! : this.export16Pipeline;
    // (PLAN-J5 J5-4 — `shown`: the live image as shown, the temporal upsampling's where it ran, at its own size (the canvas's), not the
    // native one at the render's scale (0.75 of the screen, kerr-mini 15 Nov 2026). Its state put back after: encodePost turns taau.on
    // off — each frame's own pass sets it again —, and an export left it off, the next frame dropping the upsampling's history)
    const taauWas = t.taau?.on;
    const u = shown && t === this.live && t.taau?.on ? t.taau : null;
    const w = hdr ? hdr.width : u ? u.w : t.width;
    const h = hdr ? hdr.height : u ? u.h : t.height;
    const tex = this.device.createTexture({
      size: [w, h],
      format,
      // (TEXTURE_BINDING: the Studio's sub-images read it — studioAccumulate)
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC | GPUTextureUsage.TEXTURE_BINDING,
    });
    const enc = this.device.createCommandEncoder();
    this.writeDisplay(s, t, w, h, false, bits === 8, !!hdr && bits === 16);
    // (the live image read back between two frames has had its post chain this frame — its temporal history, the motion blur, the
    // craft in the scene, the bloom's levels —; run again it reprojected the history by the frame's motion once more and blurred it
    // twice, and the history it left smeared the next frames: the HDR10 promo films — exportHDR each frame — had star trails and a
    // blurred ground that the SDR ones, captured off the screen, did not (Sam, 4 Dec 2026: « la terre est floue, les étoiles ont un
    // gros filet »). An offline render's target has had none: it gets it here.)
    if (t !== this.live) {
      this.writeResolve(t, s);
      this.encodePost(enc, t, s);
    }
    if (u) u.on = true;
    this.encodeDisplay(enc, t, pipeline, tex.createView());
    if (t.taau && taauWas !== undefined) t.taau.on = taauWas;
    this.encodeDeepSky(enc, s, t, tex.createView(), format, w, h, false);
    this.encodeChart(enc, s, t, tex.createView(), format, w, h, false, false);
    return { tex, enc, width: w, height: h };
  }

  /** PLAN-RENDU-VIDEO-AAA RV6 — the Studio's sub-images: their sum at the film's size (studio/accumulate.ts), made at a film's first
   *  and freed at its end (studioAccumulateEnd) */
  private studioAcc: StudioAccumulator | null = null;
  /** The live image as shown (exportRGBA's `shown`, 16 bits: no dithering) added to the film's frame's sum — `first`: the sum emptied
   *  before (a new frame); the images added so far, and the image's size (the canvas's: as shown). */
  async studioAccumulate(
    s: Settings,
    film: { width: number; height: number },
    first: boolean,
  ): Promise<{ n: number; width: number; height: number }> {
    const t = this.exportTarget();
    if (this.studioAcc && (this.studioAcc.width !== film.width || this.studioAcc.height !== film.height)) this.studioAccumulateEnd();
    this.studioAcc ??= new StudioAccumulator(this.device, film.width, film.height);
    const acc = this.studioAcc;
    const { tex, enc, width, height } = await this.displayedTexture(s, t, 16, true);
    if (first) acc.reset(enc);
    acc.encodeAdd(enc, tex, (label) => this.prof.pass(label));
    this.device.queue.submit([enc.finish()]);
    tex.destroy();
    return { n: acc.n, width, height };
  }
  /** The film's frame: the mean of its sub-images, 8-bit sRGB (RGBA), at the film's size; how many were added. */
  async studioAccumulated(): Promise<{ data: Uint8Array; width: number; height: number; n: number }> {
    const acc = this.studioAcc;
    if (!acc || acc.n === 0) throw new Error("studio accumulate: no sub-image added");
    const enc = this.device.createCommandEncoder();
    const out = acc.encodeResolve(enc, this.frameStamp, (label) => this.prof.pass(label));
    this.device.queue.submit([enc.finish()]);
    const data = await this.readTexture(out, acc.width, acc.height, 4);
    return { data, width: acc.width, height: acc.height, n: acc.n };
  }
  /** The sub-images' sum freed (a film's end). */
  studioAccumulateEnd() {
    this.studioAcc?.destroy();
    this.studioAcc = null;
  }

  /** Current image (the offline render if one exists, else the live view) as an 8-bit sRGB PNG. */
  /** Tone-mapped 8-bit sRGB pixels (RGBA) of the offline render (or the live view: its native image at the render's scale — a size that
   *  holds from frame to frame, the time-lapses' —; `shown`: as the screen shows it, PLAN-J5 J5-4) */
  async exportRGBA(s: Settings, shown = false): Promise<{ data: Uint8Array; width: number; height: number }> {
    const t = this.exportTarget();
    const { data: px, width: w, height: h } = await this.renderDisplayed(s, t, 8, shown);
    const data = new Uint8Array(px.buffer, px.byteOffset, w * h * 4);
    if (!this.exportWords) return { data, width: w, height: h };
    const c = this.withWords(data, w, h);
    return {
      data: new Uint8Array(c.getContext("2d")!.getImageData(0, 0, w, h).data.buffer),
      width: w,
      height: h,
    };
  }

  /** (PLAN-J5 J5-4) the live view as shown — the temporal upsampling's image at the canvas's size where it ran —; an offline render at
   *  its own size */
  async exportPNG(s: Settings): Promise<Blob> {
    const t = this.exportTarget();
    const { data: px, width: w, height: h } = await this.renderDisplayed(s, t, 8, true);
    return this.withWords(new Uint8Array(px.buffer, px.byteOffset, w * h * 4), w, h).convertToBlob({
      type: "image/png",
    });
  }

  /** words drawn over an exported image (the sky chart's labels: main.ts), its width and height [px] */
  exportWords: ((ctx: OffscreenCanvasRenderingContext2D, w: number, h: number) => void) | null = null;
  private withWords(px: Uint8Array, w: number, h: number) {
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext("2d")!;
    ctx.putImageData(new ImageData(new Uint8ClampedArray(px.buffer as ArrayBuffer, px.byteOffset, w * h * 4), w, h), 0, 0);
    this.exportWords?.(ctx, w, h);
    return canvas;
  }

  /** PLAN-VIDEOS-PROMO PV6 — the live image as the HDR canvas shows it: the display's extended-range mapping (hdrMap to hdrPeak, the
   *  extended sRGB curve: 1 = SDR white), its temporal upsampling's where it ran, at the canvas's size, rgba16float (4 halves a pixel,
   *  no dithering, none of the page's 2D overlays). Read between two frames; the HDR10 film's (src/hdr10.ts hdr10Frame). */
  async exportHDR(s: Settings, width: number, height: number): Promise<{ data: Uint16Array; width: number; height: number }> {
    const t = this.exportTarget();
    const out = await this.renderDisplayed(s, t, 16, true, { width, height });
    return {
      data: new Uint16Array(out.data.buffer, out.data.byteOffset, out.width * out.height * 4),
      width: out.width,
      height: out.height,
    };
  }

  /** 16 bits per channel, tone-mapped sRGB PNG (no dithering). */
  async exportPNG16(s: Settings): Promise<Blob> {
    const t = this.exportTarget();
    const out = await this.renderDisplayed(s, t, 16);
    const half = new Uint16Array(out.data.buffer);
    const f = new Float32Array(half.length);
    for (let i = 0; i < half.length; i++) f[i] = halfToFloat(half[i]!);
    return encodePNG16(f, out.width, out.height);
  }

  /**
   * PLAN-J1 J1-6 — the live image's complete colour, read back: the scene's pre-exposed linear radiance (rgba16float) as the display
   * receives it, before the optics — the bloom, the lens flare, the depth of field, the tone mapping, the HUD — : the temporal
   * upsampling's image where it ran this frame (`taau image`, the canvas's size), else the native one (`hdr`, its first level); the
   * craft in it (J1-5: its opaque pixels — its edges and glass, composed by the display, not). Read between two frames (the last
   * one's, whole); `exposure` brings it to the display's scale (2^EV / the pre-exposure: × it, a value of 1 a mid-grey's).
   * Not for an offline render (exportEXR).
   */
  async sceneColor(s: Settings): Promise<{ width: number; height: number; exposure: number; source: string; data: Float32Array }> {
    if (this.lost) throw new Error(this.lost);
    const t = this.live;
    if (!t) throw new Error("no live image");
    const u = t.taau?.on ? t.taau : null;
    const tex = u ? u.out : t.hdr;
    const w = u ? u.w : t.width,
      h = u ? u.h : t.height;
    const half = new Uint16Array((await this.readTexture(tex, w, h, 8)).buffer);
    const data = new Float32Array(half.length);
    for (let i = 0; i < half.length; i++) data[i] = halfToFloat(half[i]!);
    const ev = this.ev(s);
    return { width: w, height: h, exposure: 2 ** ev / preExposure(ev), source: u ? "taau image" : "hdr", data };
  }
  /**
   * PLAN-J2 J2-0 — the last image's reconstruction stages, read in one submission (stageProbe on, the temporal pass run): `shade`
   * the native image entering the temporal pass (resolved: the shading, the rays), `temporal` the native history it made, `taau`
   * the temporal upsampling's image (null where it did not run) — each its linear radiance (rgba, as sceneColor's) and size;
   * `exposure` as sceneColor's. Null when no stage was kept.
   */
  async sceneStages(s: Settings): Promise<{ exposure: number; stages: Record<SceneStage, StageImage | null> } | null> {
    const t = this.live;
    const ta = t?.temporal;
    if (!t || !ta || !this.stageShade || this.stageShade.width !== t.width || this.stageShade.height !== t.height) return null;
    const u = t.taau?.on ? t.taau : null;
    const list: [SceneStage, GPUTexture, number, number][] = [
      ["shade", this.stageShade, t.width, t.height],
      ["temporal", ta.hist[ta.idx]!, t.width, t.height],
    ];
    if (u) list.push(["taau", u.out, u.w, u.h]);
    const enc = this.device.createCommandEncoder();
    const bufs = list.map(([, tex, w, h]) => {
      const bpr = Math.ceil((w * 8) / 256) * 256;
      const buf = this.device.createBuffer({ size: bpr * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      enc.copyTextureToBuffer({ texture: tex, mipLevel: 0 }, { buffer: buf, bytesPerRow: bpr }, [w, h]);
      return { buf, bpr, w, h };
    });
    this.device.queue.submit([enc.finish()]);
    const stages: Record<SceneStage, StageImage | null> = { shade: null, temporal: null, taau: null };
    for (const [i, b] of bufs.entries()) {
      await b.buf.mapAsync(GPUMapMode.READ);
      const src = new Uint16Array(b.buf.getMappedRange());
      const data = new Float32Array(b.w * b.h * 4);
      const row = b.bpr / 2;
      for (let y = 0; y < b.h; y++) for (let x = 0; x < 4 * b.w; x++) data[y * 4 * b.w + x] = halfToFloat(src[y * row + x]!);
      b.buf.unmap();
      b.buf.destroy();
      stages[list[i]![0]] = { width: b.w, height: b.h, data };
    }
    const ev = this.ev(s);
    return { exposure: 2 ** ev / preExposure(ev), stages };
  }
  /** The same as half-float OpenEXR, at the display's scale (× exposure): the live image's colour to keep (J1-6). */
  async sceneColorEXR(s: Settings): Promise<Blob> {
    const c = await this.sceneColor(s);
    for (let i = 0; i < c.data.length; i++) if ((i & 3) !== 3) c.data[i]! *= c.exposure;
    return encodeEXR(c.data, c.width, c.height);
  }

  /** Scene-referred linear radiance (× exposure) as half-float OpenEXR: no bloom, no tone mapping. */
  async exportEXR(s: Settings): Promise<Blob> {
    const t = this.exportTarget();
    const enc = this.device.createCommandEncoder();
    this.writeResolve(t, s);
    this.encodePost(enc, t, s);
    this.device.queue.submit([enc.finish()]);
    const half = new Uint16Array((await this.readTexture(t.hdr, t.width, t.height, 8)).buffer);
    const k = 2 ** this.ev(s) / preExposure(this.ev(s));
    const f = new Float32Array(half.length);
    for (let i = 0; i < half.length; i++) f[i] = halfToFloat(half[i]!) * k;
    return encodeEXR(f, t.width, t.height);
  }
}

/** PLAN-J2 J2-0: a reconstruction stage read back (Renderer.sceneStages) */
export type SceneStage = "shade" | "temporal" | "taau";
export interface StageImage {
  width: number;
  height: number;
  data: Float32Array;
}

/**
 * The factor the radiance is scaled by before it is stored in half floats (resolve), undone by the
 * display: 1 at the usual exposures, 2^(EV − 4) beyond (a sunlit Saturn at 9.5 AU is ~10⁻⁷ of the
 * disk's radiance, below the half floats' normal range).
 */
export function preExposure(ev: number) {
  return 2 ** Math.min(Math.max(ev - 4, 0), 40);
}

/** "#rrggbb" (sRGB) → linear RGB. */
function hexToLinear(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return [lin(((n >> 16) & 255) / 255), lin(((n >> 8) & 255) / 255), lin((n & 255) / 255)];
}

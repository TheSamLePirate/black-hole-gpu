// (first: the loads' trace wraps fetch and Worker before any other module may use them — load/trace-boot.ts)
import "./load/trace-boot";
import { shipLampsOf } from "./world/shore-lights/lights";
import { airportExperience } from "./traffic/experience";
import { loadAirportNet } from "./game/airportfetch";
import { AirportActivity } from "./traffic/airport-activity";
import { MetarFeed } from "./metar";
import { weatherAt, windFromAt, coverWord, type WeatherState } from "./weather";
// (first: the network counted from the first request — net-activity.ts)
import "./net-install";
import { NetLight } from "./ui/net-light";
import { UiActionRegistry } from "./ui/core/actions";
import { getHudRails } from "./ui/hud/rails";
import { imagePaced } from "./ui/image-paced";
import { onEscape } from "./ui/keys";
import { wm } from "./ui/wm/window-manager";
import { scopeRange } from "./ui/hud/symbology";
import { TarsOrb, TINT } from "./ui/tars/orb";
import { SystemsPage } from "./ui/systemspage";
import { A320Page, type FailureWhen } from "./ui/a320page";
import { Frost, Wiper } from "./a320/glass";
import { A320Sound } from "./a320/sound/model";
import { SoundInputs } from "./a320/sound/soundinputs";
import { A320Callouts, GPWS_HOLD_S } from "./a320/sound/callouts";
import { SOUND_URL } from "./a320/sound/assets";
import type { CraftVoice } from "./a320/sound/types";
import { FAILURES, failureById } from "./a320/failures";
import type { ServiceId } from "./a320/services";
import { siteByName } from "./world/fieldsite";
import { fieldByCode, fieldCached, fieldsNearCached } from "./world/runways";
import type { FailureKind } from "./game/systems";
import { holeFleet } from "./holefleet";
import { SceneryHitboxes } from "./ui/scenery-hitboxes";
import { planetFrame, toLocal } from "./landing";
import { cartToGeodetic, flatteningOf, geodeticToCart, WGS84_A, WGS84_F } from "./system/ellipsoid";
import { seaTide } from "./sea/tide";
import { geoidN } from "./system/geoid";
import { setSceneryContact } from "./system/scenery-contact";
import { GIANT_LAYERS, GiantThunder, giantLevel, isGiant } from "./system/giant-clouds";
import { airAt } from "./aero";
import { setDrawnRefractivity } from "./system/refraction";
import { projectLook } from "./shadow";
import { bodyFixedOf, groundRelief, groundVelocity, heightOverGround } from "./system/our-surface";
import { geoidDeg, geoidMap } from "./system/geoid-grid";
import { VoyageHud } from "./ui/voyagehud";
import { voyageChoice, voyageFigures } from "./camera/voyager";
import { G_PER_M, planVoyage } from "./camera/voyage";
import { analyse as analyseCam, CamProbe, type CamAnalyseOptions } from "./camera/metrics";
import { CharacterHud } from "./ui/characterhud";
import { ArmCard } from "./ui/armcard";
import { AutoStrip } from "./ui/autostrip";
import { autoPlans } from "./controller/shuttleauto";
import { PadCard } from "./ui/padcard";
import { FootHud, type CompassMark } from "./ui/foothud";
import { CHARTED, type ChartBody } from "./chart/urls";
import { isTheirs } from "./chart/worlds";
import { DroneOsd } from "./ui/drone-osd";
import { mapDistance, stepRange } from "./ui/drone-map";
import { flypadApi, flypadLink, flypadUrl, type FlypadStatus } from "./input/flypad";
import { AtlasPage, type AtlasAction, type AtlasPlace } from "./ui/atlas";
import { GisService } from "./gis/service";
import { GIS_SAMPLES, sampleBytes } from "./gis/samples";
import { idbStore } from "./gis/store";
import { atlasGis } from "./gis/atlas-layers";
import { bodyFigure, type GisBody } from "./gis/body";
import { gisApi } from "./gis/api";
import { droneApi } from "./drone/api";
import { heliApi } from "./heli/api";
import { type HeliTaskId, heliTaskOf } from "./heli/tasks";
import { courseAside, courseById, DRONE_COURSES } from "./drone/courses";
import { bailRefused } from "./controller/bailout";
import { DRONE_WORLD, droneSprung } from "./controller/droneflight";
import { DRONE_LESSONS } from "./drone/lessons";
import { worldColliders } from "./drone/world-colliders";
import type { DroneAction, DronePadGameAction } from "./input/dronepad";
import { RadioControls } from "./input/radios";
import { TelescopeController } from "./telescope/controller";
import { gisMarks } from "./gis/marks";
import type { Framing as GisFraming } from "./gis/frame";
import { GisPanel } from "./ui/gis-panel";
import { DrapeAtlas } from "./gis/drape-atlas";
import { GisModels } from "./gis/models3d";
import { type DroneCamera, DroneSession } from "./gis/drone-session";
import { droneSubject, type TrackPlayback } from "./gis/track-playback";
import { droneModel } from "./gis/drone-model";
import { prepareRoute } from "./studio/readiness";

import { workerWork } from "./gis/model-work";
import { BuildingJoins } from "./gis/building-join";
import { BuildingKeep } from "./gis/building-keep";
import { BUILDING_SELECTED, BuildingPaint, BuildingSelection } from "./gis/buildings";
import { bdtopoUrl } from "./system/bdtopo";
import { notableTowerMaskRings } from "./system/bridge-catalogue";
import { setBuildingMasks } from "./system/building-masks";
import { lighthouseMarks, lighthouseMaskRings } from "./controller/lighthouses";
import { launchSound } from "./controller/launchcine";
import { shuttleNoise } from "./controller/shuttlenoise";
import { told } from "./game/told";
import { padMaskRings } from "./controller/launchpad";
import { sohoMaskRings, sohoSound } from "./controller/soho-pad";
import { drapeGeo } from "./gis/drape-math";
import type { GisDrapePass } from "./gis/drape-pass";
import { cssRgb, type LineMade, makeLine, packLines } from "./gis/lines";
import { MAX_PHOTOS } from "./gis/lines-pass";
import { photoFrame } from "./gis/photo";
import { PhotoView } from "./ui/photo-view";
import { gisTileRules } from "./gis/sw-rules";
import { activeGisBody, bodyView as bodyViewOf, droneAirframeOf, movingAt } from "./controller/netcraft";
import { runwaysHeldFor } from "./world/runways3d";
import { azAltAt } from "./eclipse/earth-moon";
import { LiveCapture } from "./ui/livecapture";
import { lensMm } from "./photo/skyevents";
import { SkyEventsPage, type SkyPlace } from "./ui/skyevents";
import { POIS, searchPois } from "./game/pois";
import { geocode, parseCoords } from "./game/geocode";
import { LANDSCAPES } from "./system/landscapes";
import type { MapBody } from "./ui/mapview";
import { JetPoser } from "./f35/pose";
import { A320Poser, CONF, confOf } from "./a320/pose";
import { DeckPoser } from "./a320/deck";
import { DeckControls } from "./a320/deckctl";
import { Fmgc } from "./a320/fmgc/fmgc";
import { Mcdu } from "./a320/mcdu/mcdu";
import type { McduHost } from "./a320/mcdu/types";
import { DeckPicker } from "./a320/deckpick";
import { GOAL as ASCENT_GOAL } from "./controller/ascent";
import { dapAuto } from "./shuttle/du/data";
import { fcuAct } from "./controller/fcu-acts";
import { type DeckGame, deckCall, deckChanged, deckTip, deckWired } from "./a320/deckgame";
import { lostOf } from "./shuttle/aborts";
import { giveCrt } from "./shuttle/computers";
import { alignItem } from "./controller/startrack";
import { HeliDeck, type HeliDeckHost, heliTip } from "./heli/deck";
import { Deck130, tip130 } from "./heli/deck130";
import { ShuttleDeck } from "./shuttle/deck";
import {
  leverNotches,
  type ShuttleDeckGame,
  shuttleCall,
  shuttleChanged,
  shuttleDeckSync,
  shuttlePress,
  shuttleTip,
} from "./shuttle/deckgame";
import { OBC_ON_GPS } from "./heli/du/ec130";
import { OBC_ON_MFD } from "./heli/du/index";
import { OBC_ON_MDU } from "./shuttle/du/index";
import { MedsPages } from "./shuttle/du/pages";
import { gaugeOf, valveOpen } from "./shuttle/propulsion";
import { ATK_LAYERS, type AtkLayer, Pcd, type PcdPage } from "./f35/pcd";
import { dateOf } from "./game/tools";
import { ControlTravel, controlStates } from "./cockpit/state";
import { cockpitAct, controlTip, type CockpitDeps } from "./cockpit/actions";
import { Chrono } from "./cockpit/chrono";
import { CockpitInput } from "./cockpit/input";
import { cockpitTarget } from "./cockpit/pointer";
import { CockpitTip } from "./ui/cockpit-tip";
import { cockpitHull } from "./system/collide";
import { afterSkyPrefetch, prefetchSkyAssets, Renderer, type FrameStats, type OfflineStatus } from "./renderer";
import { ArrivalPrefetch } from "./system/arrival-prefetch";
import { airwayLegs, navFind, navFindSync, navResolve, navWarm } from "./world/navdb";
import { terminalsOf } from "./world/terminals";
import { airportByCode, airportCaption, airportHooks, airportLaunch, airportState, airportStop } from "./controller/airportview";
import { AIRPORT_MODE_LABEL } from "./ui/camerapanel";
import { AirportUi } from "./ui/airportui";
import { AirportAtc, type AtcLine, towerName } from "./traffic/atc";
import { a320Wheel } from "./ui/a320wheel";
import { heliWheel } from "./ui/heliwheel";
import { droneWheel, PHOTO_MODE_WORD } from "./ui/dronewheel";
import { heliTasks } from "./controller/helitask";
import { VisualAssistDeck } from "./ui/visual-assist";
import type { VisualAssistSnapshot } from "./ui/visual-assist-pure";
import type { ZoneSources } from "./system/zones";
import { swappable } from "./util/swappable";
import { bootMark, bootReport, bootWatchStop } from "./boot-timeline";
import { Intro, introBuild } from "./intro/intro";
import { downloadGpuDiagnostic, globalErrorRouter, gpuDiagnostics } from "./gpu-diagnostics";
import { lostLately, RELOADS_WINDOW_MS, RESUME_HASH, reloadAllowed } from "./gpu-loss";

/** the times of this tab's recovering reloads after a GPU loss (sessionStorage: this tab only) — gpu-loss.ts */
const GPU_RELOADS_KEY = "kerr.gpu-reloads";
import { horizon, isco } from "./physics";
import { basis, cameraFrame, repPose, setHolePose, setHomePose, switchAnchor } from "./camera";
import { bodyView, earthGround, earthStart, ourState, referenceBody, saturnDeparture, tiltAway } from "./system/our-side";
import { fromBodyFixed, toBodyFixed } from "./system/our-surface";
import { lin as lin3, sub as sub3 } from "./math/vec3";
import { theirEyePose, theirFlightPose, theirGroundPose, theirOrbitPose, theirSitePose, universeOf } from "./game/place";
import { CameraController, isTyping } from "./controls";
import { effectiveBindings, freeCameraKeys } from "./input/bindings";
import { HELD_KEYS, matchKey, type KeyAction } from "./input/keymap";
import { installBh } from "./automation";
import { obc } from "./obc/runtime";
import { CockpitScreenCapture, shouldSuppressCameraDblClick } from "./obc/screen-capture";
import { PlayerCredit } from "./obc/ai-credit";
import { createSimObcAdapter } from "./obc/sim-adapter";
import { ObcConsoleOverlay } from "./ui/obc-console";
import { netParams } from "./net/load";
import { NetPanel } from "./ui/netpanel";
import { NetMatch } from "./ui/netmatch";
import { NetSession } from "./ui/netsession";
import { NetVoice } from "./ui/netvoice";
import type { JetInputs } from "./f35/pose";
import { installPwa } from "./pwa";
import { createZones } from "./pwa-zones";
import { cellStore, zoneCellsIO } from "./system/cell-workers";
import { PauseMenu } from "./ui/pause";
import type { PauseContext } from "./ui/pausemenu";
import { OfflineTab } from "./ui/settings/offline";
import { PlayerSettings } from "./ui/settings/player";
import type { PlayerTab } from "./ui/settings/menu";
import { GameEntry } from "./ui/entry";
import { showStartFailure } from "./ui/startfail";
import { ControlsScreen } from "./ui/controls-screen";
import { PadsScreen } from "./ui/pads-screen";
import type { SceneGroup } from "./ui/schema";
import type { TitleGame } from "./ui/title/activities";
import { towerNear } from "./ui/title/drone";
import { type TitleDeparture, TitleScreen } from "./ui/title/title";
import { MissionSelect } from "./ui/missions";
import { PlacePanel } from "./ui/placepanel";
import { MissionPlanPanel } from "./ui/missionplan";
import { ChartPlan, fieldPoint } from "./ui/chart/plan";
import { airPrograms } from "./ui/fc/air";
import { FleetPanel } from "./ui/fleetpanel";
import { CHALLENGES } from "./game/challenges";
import { SCENARIOS } from "./game/scenarios";
import { bests as challengeBests } from "./controller/challenge";
import { type Layer as MusicLayer, LAYERS as MUSIC_LAYERS, THEMES as MUSIC_THEMES } from "./audio/music/themes";
import { FLIGHT_HOURS, FLIGHT_STARTS, FLIGHT_WEATHER, FlightHub, flightFields, type HubHost, prepareFlight } from "./ui/flighthub";
import { keepMission, MissionEditor, missionLink, myMissions } from "./ui/missioneditor";
import { missionFromHash } from "./game/missionedit";
import { MODES as JET_MODES } from "./game/jetmodes";
import { closeDebrief, debriefInstr, flightSchool, type InstructorHost, InstructorPanel } from "./ui/instructor";
import { type LessonId, LESSONS } from "./game/lessons";
import { withSpaceLessons, withSpaceMissions } from "./game/exercises";
import { campaignDone } from "./controller/spacemission";
import { fromRunway } from "./game/ils";
import { VIEWS as EXCEPTIONAL_VIEWS, viewSpec } from "./game/views";
import { openViews, type ViewsHost } from "./ui/views";
import { CREW_VOICES, ROLE_VOICE, roleOfLine } from "./game/radio";
import { threatRole } from "./game/threats";
import { findRunway, runwayOf } from "./controller/ils";
import { briefMission, CraftRefused, debriefMission, flyMission, MissionHud, takeF35 } from "./ui/airmission";
import { AIR_MISSIONS } from "./game/airmissions";
import { checkMission, type MissionSpec } from "./game/mission";
import { ChallengePanel, type ChallengeHost, flyChallenge, flyFight, flyFigure } from "./ui/challengepanel";
import { aeroBests } from "./controller/aerobatics";
import { leaveActivities } from "./controller/activity";
import { FIGURE_ORDER, FIGURES, type FigureId } from "./game/aerobatics";
import { TimePanel } from "./ui/timepanel";
import { WeatherPanel, WEATHER_NAMES } from "./ui/weatherpanel";
import { RealWeather } from "./realweather";
import { EclipsePage } from "./ui/eclipses";
import { type MxHost, runExposures } from "./photo/multiexposure";
import {
  analemmaMarks,
  analemmaPlan,
  eclipseLayout,
  eclipsePlan,
  type EclipseSeqOptions,
  type Framing,
  MX_EV,
  outsideView,
  placeFrames,
  skyMarks,
} from "./photo/plans";
import { type MoonPathOptions, moonPathPlan, type TrailsOptions, trailsPlan } from "./photo/sky-series";
import { drawIssTrail, issPasses, issPhotoPlan, issSight } from "./photo/iss-pass";
import { ISS_CAMERA_IDS, type IssCameraId } from "./system/iss-cameras";
import { issCameraLabel, issCameraStatus } from "./camera/iss-view";
import { transits } from "./eclipse/moons";
import { type MxKind, MultiExposureDialog } from "./ui/multiexposure";
import { findObservable, ObservePage } from "./ui/observe";
import { nextSeen, type Observable, seenWindows, spotOf } from "./system/observing";
import { bestPlace } from "./eclipse/details";
import type { EclipseEvent } from "./eclipse/search";
import { skyNow } from "./system/sky-now";
import { airOfModel } from "./system/refraction-layered";
import { MISSIONS } from "./game/missions";
import { KeyHints } from "./ui/keyhints";
import { TaxiGuide } from "./ui/taxiguide";
import { menuKey, MenuPad } from "./ui/padnav";
import { spaceWheel } from "./ui/spacewheel";
import { SPACE_LESSONS, type SpaceLessonId, type SpaceStart } from "./game/spacecourse";
import { SPACE_CHALLENGES, type SpaceChallengeId } from "./game/spacechallenges";
import { heliChallenge, heliOfChallenge, refTitle } from "./net/roomboard";
import { SPACE_MISSIONS, type SpaceMission, type SpaceMissionId, spaceMissionFromHash, spaceMissionToHash } from "./game/spacemissions";
import { spaceChallengePanel } from "./ui/spacechallenges";
import { type SpaceMissionHost, spaceMissionPanel } from "./ui/spacemissions";
import { netAsk } from "./ui/netask";
import { COOP_MISSIONS, roleMission } from "./game/coopmissions";
import { SIDE_HOLDS } from "./input/spacepad";
import { RadialWheel, type WheelItem } from "./ui/wheel";
import { scanOrbitState } from "./scanner/orbit-state";
import { makeLighthouseApi } from "./world/lighthouses/api";
import { lighthouseCardView } from "./ui/lighthouse-card";
import { AtlasLighthouseLayer } from "./ui/atlas-lighthouses";
import { aimOf, levelOf, scanBuildings, scanSummits, summitReach } from "./scanner/samples";
import { ScanLoadRate, ScanStrip, type ScanStripExtra } from "./ui/scanstrip";
import {
  isScanMode,
  SCAN_MODES,
  SCAN_WAVE_MS,
  ScanGesture,
  type ScanGestureEvent,
  Scanner,
  type ScanMode,
  stepGesture,
} from "./scanner/state";
import { approachWheel } from "./ui/approach-wheel";
import { Tablet } from "./ui/tablet";
import { PhotoMode } from "./ui/photo";
import { TB_ICONS, TopBar, modeName } from "./ui/topbar";
import { fmtLatLon, greatCircle } from "./game/geo";
import { hudKindName, nextHudKind } from "./game/hudkind";
import { GAME_MODES, baseMode, craftHere, modeOf, planMode, type GameMode, type ModeState, type ModeStep } from "./game/modes";
import { POSE_KEYS } from "./controller/util";
import { fallingW, nameOf, poseOf } from "./controller/wingmen";
import { readPrefs, writePrefs } from "./game/prefs";
import { events } from "./game/events";
import { phaseOf, phaseText, PhaseWatcher } from "./game/phase";
import {
  BODY_NAMES,
  bodyCentre,
  bodyDisc,
  discBehind,
  bodyLook,
  craftRadius,
  craftSubjects,
  ourLook,
  isCraft,
  isCraftLike,
  targetShown,
  isNetTarget,
  isOurBody,
  netTargets,
  onOurSide,
  ourTarget,
  type Body,
} from "./targeting";
import { HidPads } from "./gamepad";
import { MOUNTS, mountKeys, mountPose, shipToCamera, type Mount } from "./mounts";
import { fleet, fleetSpinStart, fleetStart } from "./fleet";
import { recorder } from "./game/recorder";
import { shownSpeed } from "./ui/hud/model";
import { CockpitScreens, tabAt } from "./ui/cockpitscreens";
import {
  fuelFull,
  isAircraft,
  isHeli,
  isLocalFlyer,
  isPlane,
  isSpacecraft,
  type SpacecraftId,
  type VesselId,
  VESSEL_IDS,
  VESSELS,
} from "./vessels";
import type { HeliAction } from "./controller/heliflight";
import { FlightHud, flightAlerts } from "./ui/flighthud";
import { AUTO_NAMES, type Auto, type Hold } from "./pilot";
import { Mission } from "./mission";
import { physicalReadouts } from "./readouts";
import {
  aimAngles,
  altAzOf,
  buildChart,
  chartOn,
  chartOptions,
  CONSTELLATIONS,
  horizonAt,
  horizonOf,
  lookOf,
  NAMED_STARS,
  pickChart,
  type ChartFrame,
} from "./skychart";
import { drawChartLabels } from "./ui/skylabels";
import { SkyPanel } from "./ui/skypanel";
import {
  defaultSettings,
  GAME_WORLD,
  SOHO_SCENE,
  isGameWorld,
  presets,
  QUALITY,
  settingKeys,
  type Preset,
  type Settings,
  type Target,
} from "./settings";
import { SettingsPanel } from "./ui/panel";
import { type ChoiceDef, DRONE_PRESET_TEXT, SCHEMA, SCHEMA_BY_KEY } from "./ui/schema";
import { DRONE_PRESET_IDS, type DronePresetId } from "./drone/tuning";
import { loadFromUrl } from "./urlstate";
import { setupRenderDialog } from "./renderdialog";
import { VideoPreview } from "./ui/videopreview";
import { h } from "./ui/kit";
import { SHOTS as SHOT_IDS, type Shot } from "./photo/videoplan";

import { fmtDate, type GameContext, GameTools } from "./game/tools";
import { rangerStatus, type RangerStatus } from "./game/status";
import { GameToolsWindow, rangerView } from "./ui/gametools";
import { applyTuning } from "./game/tuning";
import {
  displayRefresh,
  dynamicResolutionOn,
  earthDetailFor,
  effectiveFpsCap,
  LOW_RATE_FLOOR,
  LOW_RATE_REFUSED_KEY,
  lighterSettings,
  lightOn,
  profiled,
  profiledView,
} from "./quality-policy";
import { cappedRatio } from "./tier";
import { gpuFixedText, gpuIntroText, gpuToastText } from "./ui/gpu-tip";
import { gpuChoice } from "./gpu-choice";
import { cpuProf } from "./perf";
import { verifyMonitor } from "./verify/runtime";
import { GOPRO, goproRenderFov, goproRowShare } from "./lens";
import { visibleTimeout } from "./util/visible-timeout";
import { gameLog } from "./game/log";
import { OutOfView } from "./game/out-of-view";
import { CraftFeed } from "./game/craft-feed";
import { FrameGuard } from "./game/frame";
import { Governor } from "./game/governor";
import { Persistence } from "./game/persistence";
import { Session } from "./game/session";
import { type SimState, simStateOf, type ViewPose, viewPoseOf } from "./game/view-pose";
import { autosave, saveFromHash, slots, type GameSave } from "./game/save";
import { ResumePoints } from "./game/resume-point";
import { CraftLost, type CraftLostActions, type CraftLostCard } from "./ui/craftlost";
import { OwnLoss, type Shown } from "./game/ownloss";
import { applyF35Variant } from "./f35/variant";
import { FlightComputer } from "./ui/fc/computer";
import { sitesOf, SITES } from "./game/sites";
import { SceneGallery } from "./ui/scenes";
import { SoundDirector } from "./audio/director";
import { haptics } from "./input/haptics";
import type { TravelGoal } from "./controller/travel";
import type { Vec3 } from "./physics";
import { SoundEngine, sound } from "./audio/engine";
import { filmMixOf, renderCalls } from "./audio/film-sound";
import { alarms } from "./audio/alarmdesk";
import { LeftBehind } from "./audio/leftbehind";
import { makePupitre, pupitreApi } from "./pupitre/page";
import { prefixOf } from "./a320/sound/alarms";
import { ecamPress } from "./controller/jsys-acts";
import { AlarmStrip } from "./ui/alarmstrip";
import { SoundConsole } from "./audio/console";
import type { AlarmId } from "./audio/alarms";
import { SoundPanel } from "./ui/soundpanel";
import { radioVoices, Speech, voiceHash, voiceScore } from "./audio/voice";
import { synthesize } from "./audio/formant";
import { phonemes } from "./audio/g2p";
import { Subtitles } from "./ui/subtitles";
import { Callouts } from "./game/callouts";
import { alertsOf as groundAlertsOf, gpwsOf } from "./game/gpws";
import { Capcom } from "./game/capcom";
import { Music } from "./audio/music";
import { MusicPanel } from "./ui/musicpanel";
import { type Context, flightIntensity, type Moment, ScoreDirector } from "./audio/score";
import { FuelRate, Tars, type TarsMoment, type TarsState } from "./game/tars";
import { TarsPanel, type TarsPanelHost } from "./ui/tars-panel";
import { AGENT_MODELS, connect as orConnect, finishFromFragment, OpenRouter, openRouterKey } from "./ai/openrouter";
import { TarsOnline } from "./ai/tars-online";
import { TarsAgent, runOrders } from "./ai/tars-agent";
import { orderReply, parseOrders } from "./ai/offline-orders";
import { TarsMemory, TARS_MEMORY_KEY, type MemoryData } from "./ai/memory";
import { actionLine, resultShort, type Action, type Tool } from "./ai/agent";
import { checkArgs } from "./ai/tool-schema";
import { gameTools, keyCatalog, SCREENS } from "./ai/game-tools";
import { TarsDisplay } from "./ui/tars/display";
import { PushToTalk } from "./ai/listen";
import { DeepgramEar, earState, earTarget, probeRelay } from "./ai/deepgram";
import { DeepgramVoice, VOICE_RATE } from "./audio/deepgram-voice";
import { AURA_VOICES } from "./audio/aura-voices";
import { earKeyLine } from "./ui/ear-key";
import { verifyLine } from "./ui/verify-line";
import { Triggers, TARS_TRIGGERS_KEY, wakeText, type GameEvent, type Trigger } from "./ai/triggers";
import { Budget } from "./ai/budget";
import { READ_TOOLS, runSubagents } from "./ai/subagents";
import { AttitudeSampler } from "./ai/telemetry";
import { complete, MODES, parseCommand, TARS_MODE_KEY, TARS_SKILLS_KEY, unmention, type Mode, type Skill } from "./ai/commands";
import { runCommand } from "./ai/tars-commands";
import { gameCall, type GameCtx } from "./ai/game-commands";
import { closeTop } from "./ui/keys";
import { RUNWAY_DH } from "./game/procedures";
import { Simulation } from "./sim";
import { TransportBar } from "./ui/transport";
import { Take, type TakeState } from "./take";
import { EV, enuToEcef, FlightTape, type TapeBoom, type TapeSample } from "./game/replay";
import { type ContrailSnap, type ContrailStep, SEG_FLOATS } from "./contrails";
import { TrailReplay } from "./game/trail-replay";
import { othersBetween, sceneOthers } from "./game/others-between";
import { ReplayPlayer } from "./ui/replay";
import { BODY_COLOURS, CameraPanel, fmtHeight, VIEW_HELP, VIEW_LABEL, VIEWS, type View } from "./ui/camerapanel";
import { airTopKm, defaultAltKm, ourMouthPose, ourOrbitPose } from "./game/place";
import { bodyAxes, EPOCH_DATE, SOLAR_BODIES, solarBody, solarState, M_METRES, utcOf, type MapName } from "./system/solar";
import { reliefOnly } from "./system/hd-maps";
import { plan } from "./system/plan-client";
import { C_MPS, M_SECONDS } from "./units";
import { mouth, setSceneTime } from "./wormhole";
import { fmtWarp, realTimeSpeed, secondsPerM, stepWarp, warpLadder } from "./clock";
import { clock, loading, setLeftWord } from "./loading";
import { CALIBRATION_MAX, calibrator } from "./load/calibration";
import { LoadsAction, STOPPED_TEXT } from "./load/loads-summary";
import { CalibNotice, LabLoadsView } from "./ui/loads-ui";
import { waitTracker } from "./load/wait-state";
import { type RailChannel, waitRail } from "./load/wait-rail";
import { craftClass, waitView } from "./load/wait-view";
import { ENVIRONMENTS, envTracker, sunDegAt } from "./quality/environment";
import { heatCadence } from "./quality/cadence";
import { machineNow } from "./quality/machine";
import { browserOf, deliverSheet, MachineSheetAction, SHEET_SECONDS } from "./quality/machine-sheet";
import { loadRegister } from "./load/register";
import { type GpuMemory, loadTrace, traceDigest } from "./load/trace";
import { type DebugSources, debugCards } from "./load/loads-debug-model";
import { LoadsDebugWindow } from "./ui/loads-debug";
import { ktxQueue } from "./system/ktx2";
import { preventPageZoom } from "./ui/nozoom";
import { watchMobile } from "./ui/mobile";
import { TouchFlight } from "./ui/touchflight";
import { ViewOverlay } from "./ui/overlay";
import { canFilm, dockFilm, dockFilmed, sighting, sightLook } from "./controller/rdvcine";
import type { SightMount } from "./shuttle/sight";
import { gameTimeOf, issAxes, issMorning, issStart, issTrack } from "./system/iss";
import { isProbe, PROBES } from "./system/probes";
import { loadSohoOrbit, sohoTrack } from "./system/soho";
import { LAUNCH_MS, loadSohoAscent } from "./system/soho-launch";
import { SohoApi } from "./soho/api";
import { sohoRecords } from "./soho/records";
import { SohoVisitUi } from "./ui/soho-visit";
import { defaultHaloAzM, haloState, isLagrangeId, lagrangeState } from "./system/lagrange";
import { loadEphemerides } from "./system/de440";
import { ephemerisUrls, sohoAscentUrl, sohoOrbitUrl, JOVIAN } from "./system/ephemeris-files";
import { store } from "./util/storage";
import { caught, caughtErrors, DEV, DEV_TOOLS } from "./debug";
import { advanceFrameClock, frameNow } from "./frameclock";
import { FilmClock } from "./studio/film-clock";
import { worldReadiness } from "./studio/readiness";
import { type RecInfo, type RecRender, RecSession } from "./studio/rec-session";
import { trackOf } from "./studio/route";
import type { Recording } from "./studio/recording";
import { recordingStore } from "./studio/recording-store";
import { Studio } from "./studio/studio";
import { stillByGame } from "./studio/tiers";
import { mountStudioBar } from "./studio/studio-bar";
import { JitterProbe } from "./jitter/probe";
import { analyze as analyzeJitter, type AnalyzeOptions } from "./jitter/analyze";
import { dateNow } from "./util/now";
import { KerrBench } from "./bench/runner";
import { systemInfo } from "./bench/sysinfo";
import { cleanLocal, LOCAL_KEY } from "./quality/local-profile";
import { LocalProfileAction } from "./bench/local-action";
import { installVramHook, vram, vramCensus } from "./bench/vram";
import { BenchScreen } from "./ui/bench";
import { setSteady } from "./ui/clock";
import { applyPalette } from "./ui/hudkit";
import { numLocale, lang, onLangChange, t, tf, tr, translateTo } from "./i18n";
import { ORDERS, type OrderId } from "./game/orders";
import { FORMATION_IDS, FORMATIONS } from "./game/formations";
import { FEED as TRAFFIC_FEED, TrafficFeed } from "./traffic/feed";
import { TrafficFocus } from "./traffic/focus";
import { unitsFor } from "./ui/unitsys";
import { depthsRead, TILE_REACH, ZG1 } from "./system/earth-tiles";
import { DETAIL_REACH } from "./system/scenery-data";

/** The craft lost to the air's screen (ui/craftlost.ts), drawn through `ownLoss` (game/ownloss.ts), which keeps it off another player's view. */
const craftLost = new CraftLost();

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>("view");
preventPageZoom();
watchMobile();
const overlay = $<HTMLCanvasElement>("overlay");
const errorEl = $("error");

// (the player's own settings as they left them — game/prefs.ts —, then a link's; the benchmark measures
// from the defaults)
/** the giants' thunder's ear (system/giant-clouds.ts — P11 D5) */
const giantThunder = new GiantThunder();
const settings: Settings = sanitize({
  ...defaultSettings(),
  ...(/[#&]bench\b/.test(location.hash) ? {} : readPrefs()),
  ...loadFromUrl(defaultSettings()),
});

/** Replaces invalid enum values (e.g. from a hand-edited URL) by their defaults. */
function sanitize(s: Settings): Settings {
  const d = defaultSettings();
  const rec = s as unknown as Record<string, unknown>;
  for (const def of SCHEMA) {
    if (def.type === "choice" && !def.options.some((o) => o.value === rec[def.key])) rec[def.key] = d[def.key];
    if (def.type === "number" && typeof rec[def.key] === "number" && !Number.isFinite(rec[def.key] as number)) rec[def.key] = d[def.key];
    if (def.type === "color" && !/^#[0-9a-f]{6}$/i.test(String(rec[def.key]))) rec[def.key] = d[def.key];
  }
  if (!(s.quality in QUALITY)) s.quality = d.quality;
  return s;
}
/** The flight laws, as said when chosen. */
const FLIGHT_MODE_HELP: Record<Settings["flightMode"], string> = {
  rocket: t("a rocket — the stick turns it, the throttle pushes along the nose"),
  plane: t("a plane — the control surfaces; let go, the flight path is held (F: next)"),
  sf: t("the flight computer — the stick and throttle set the way and the speed, it flies them (⇧F: antigravity)"),
};

/** What survives a change of scene: the player's own and what they left carried (settings.ts SETTING_KIND). */
const KEEP_ON_PRESET = settingKeys("pref", "carried");

let changed = true; // scene (camera / parameters) changed since the last rendered frame
let displayChanged = true;
/** the transport bar (ui/transport.ts), once built */
let transport: TransportBar | null = null;

let firstFrame = false;
/** when the first image was on screen [performance.now() ms] */
let firstFrameAt: number | null = null;
/** the Kerr Bench's page (…/#bench): its GPU memory counted from the first allocation */
const benchPage = /[#&]bench\b/.test(location.hash);
// (#slowboot=N — PLAN-TITRE-AAA E0: the graphics' start held N s more, a slow driver's compile played on any
// machine, to try what is usable while the game starts; taken out of the hash at once, the rest read as before)
const slowBootS = (() => {
  const m = /(^#|&)slowboot=(\d+(?:\.\d+)?)/.exec(location.hash);
  if (!m) return 0;
  const rest = location.hash
    .replace(/(^#|&)slowboot=[\d.]+/, "$1")
    .replace(/^#&/, "#")
    .replace(/&$/, "");
  history.replaceState(null, "", location.pathname + location.search + (rest.length > 1 ? rest : ""));
  return Math.min(Number(m[2]), 600);
})();
// (#vram: the GPU memory counted too, without the bench — the plan's measures, tests/e2e/plan-views.e2e.test.ts)
if (benchPage || /[#&]vram\b/.test(location.hash)) installVramHook();

function fail(msg: string) {
  document.getElementById("loading")?.remove();
  showStartFailure(errorEl, msg, {
    diagnostic: downloadGpuDiagnostic,
    webgpu: !!navigator.gpu,
    lost: document.body.classList.contains("gpu-lost"),
    cardGone: Renderer.drawsWith === "processor" && lostLately(),
  });
}

async function main() {
  bootMark("main");
  let appVersion = "dev";
  void fetch("version.json")
    .then((r) => (r.ok ? r.json() : null))
    .then((v: { sha?: string } | null) => {
      if (v?.sha) {
        appVersion = v.sha;
        // (a new build: its first start plays the intro whole)
        introBuild(v.sha);
      }
      gpuDiagnostics.setContext({ revision: appVersion });
    })
    .catch(() => {});
  gpuDiagnostics.setContext({
    browser: navigator.userAgent,
    secureContext: window.isSecureContext,
    webgpuAvailable: !!navigator.gpu,
    screen: { width: screen.width, height: screen.height, pixelRatio: devicePixelRatio },
  });
  let startupFailed = false;
  // (no first image after 180 s of the page seen — a hidden tab does not count: said, and noted in the
  // diagnostic, but the start goes on: a slow driver's compile (minutes on D3D12) cut short is never
  // cached, every reload starting it over. After 15 min: a diagnostic rather than an endless splash)
  const cancelSlow = visibleTimeout(180_000, () => {
    if (firstFrame || startupFailed) return;
    gpuDiagnostics.record("first-image-slow", `No first image after 180 s (${gpuDiagnostics.stage}): still waiting`);
    splash.slowStart();
  });
  const cancelHang = visibleTimeout(900_000, () => {
    if (firstFrame || startupFailed) return;
    startupFailed = true;
    const message = tf(
      "No first image after 15 min. Last graphics stage: {0}. The browser did not provide a precise cause.",
      gpuDiagnostics.stage,
    );
    gpuDiagnostics.record("first-image-timeout", message, true);
    fail(message);
  });
  const cancelWatchdog = () => (cancelSlow(), cancelHang());
  const reportFatal = (kind: string, error: unknown) => {
    startupFailed = true;
    cancelWatchdog();
    gpuDiagnostics.record(kind, error, true);
    fail(error instanceof Error ? error.message : String(error));
  };
  const globalError = globalErrorRouter({
    started: () => firstFrame,
    fatal: reportFatal,
    record: (kind, error) => gpuDiagnostics.record(kind, error),
    notify: () => {
      try {
        panel.toast(t("An unexpected error was recorded — the flight goes on (Pause › Download graphics diagnostic)"));
      } catch {
        /* (before the panel exists: the diagnostic has it) */
      }
    },
  });
  window.addEventListener("error", (event) => globalError("javascript-error", event.error ?? event.message));
  window.addEventListener("unhandledrejection", (event) => globalError("unhandled-rejection", event.reason));
  // the intro (src/intro/intro.ts): its sequence already playing in CSS, its Worker started here
  const splash = new Intro($("loading") ?? document.createElement("div"));
  void splash.gone.then(() => {
    bootMark("splash-lifted");
    setTimeout(bootWatchStop, 2000);
  });
  // the title screen (src/ui/title/title.ts — PLAN-TITRE-AAA E2): built now, before the graphics, usable while
  // the game loads; a launch chosen meanwhile waits for the game (titleScreen.attach, further down) — unless the
  // link named a scene, a moment, a mission, the benchmark or a room
  let titleHold: (on: boolean) => void = () => {};
  let titleCurrent: () => string | null = () => null;
  // the way into the game from the menus (ui/entry.ts, PLAN-TITRE-AAA E10): a fade to black, a scene loading
  // screen while its tracer compiles, the HUD's start
  const gameEntry = new GameEntry();
  /**
   * CM3 (docs/PLAN-CHARGEMENT-MONDE.md): where a launch or a voyage will start, known before the craft is there — the title's
   * free flight (its airfield) or walk on the Earth, the voyage G's goal low over the Earth —: the renderer's departure each
   * frame (its Earth maps and relief asked meanwhile); the title's dropped once the title and the entry's veil are gone (or on
   * another screen), the voyage's once it is over.
   */
  let departure: { by: "title" | "voyage"; c: [number, number, number]; altKm: number } | null = null;
  /** a place on the Earth [°], its height over the sea [m]: on the Earth's axes over its radius (shipFocus's frame) */
  const earthDeparture = (lat: number, lon: number, hSea: number) => {
    const b = solarBody("earth")!;
    const h = hSea + geoidN(lat, lon);
    const q = geodeticToCart(WGS84_A, WGS84_F, (lat * Math.PI) / 180, (lon * Math.PI) / 180, h);
    const R = b.radius * M_METRES;
    return { c: q.map((x) => x / R) as [number, number, number], altKm: h / 1e3 };
  };
  const titleDepart = (at: TitleDeparture | null) => {
    if (!at) {
      if (departure?.by === "title") departure = null;
      return;
    }
    if ("field" in at) {
      // (the airfield's site — a world airport not yet in the cache: none —, the craft's height by the start chosen)
      const site = siteByName(at.field);
      if (site?.body !== "earth") return void (departure = departure?.by === "title" ? null : departure);
      const up = at.start === "cruise" ? 3000 : at.start === "final" ? 600 : 3;
      departure = { by: "title", ...earthDeparture(site.lat, site.lon, (site.elev ?? 0) + up) };
    } else departure = { by: "title", ...earthDeparture(at.lat, at.lon, 2) };
  };
  // (the title hides the whole scene — its page's own picture, or the intro's black hole behind it —: the tracer then draws for
  // nobody; an image each TITLE_COVERED_MS keeps what its frames carry on going — the compiles ahead, the tiles —, no more:
  // docs/PLAN-AVANT-JEU-AAA.md)
  let titlePageFull = false;
  const TITLE_COVERED_MS = 500;
  /** …and nobody there (its black hole stopped too): rarer still, the GPU at rest */
  const TITLE_IDLE_MS = 5000;
  // (never before the game's first image: the intro waits for it)
  const titleCovers = () => firstFrame && titleScreen.isOpen && (titlePageFull || splash.behindTitle);
  // (the full-screen map hides it as well — PLAN-CARTES-AAA C2 —: the flight goes on, the map has the machine; an image each
  // MAP_COVERED_MS for what its frames carry on going. Not while an image is made for a file, or measured)
  const MAP_COVERED_MS = 250;
  const mapCovers = () =>
    firstFrame &&
    flightHud.mapView &&
    flightHud.visible &&
    !renderer.offlineActive &&
    !filmHold.on &&
    !recs.recorder.active &&
    !recs.play &&
    !replay.active &&
    !bench.running;
  const titleScreen = new TitleScreen({
    version: () => appVersion,
    hold: (on) => titleHold(on),
    waiting: (label) => splash.launching(label),
    current: () => titleCurrent(),
    // (CM3: a launch low over the Earth waits for its ground too, 15 s at most — ui/entry.ts)
    entry: (show, launch) => gameEntry.play(show, launch, () => renderer.departureReady()),
    depart: titleDepart,
    toast: (s) => panel.toast(s),
    closed: (aside) => (aside ? splash.putAside() : splash.dropBackdrop()),
    opened: (root) => splash.takeBack(root),
    covered: (on) => {
      titlePageFull = on;
      splash.restBackdrop(on);
    },
  });
  {
    const p = new URLSearchParams(location.hash.slice(1));
    const sc = p.get("scene");
    // (`#resume=1`: the page reloaded after a GPU loss it could not recover in place — gpu-loss.ts —: the saved flight at once)
    const linked =
      (sc && presets[sc]) ||
      /[#&](save|s?mission)=/.test(location.hash) ||
      p.get("resume") === "1" ||
      benchPage ||
      (p.get("join") && settings.netMenu);
    if (!linked) {
      titleScreen.open();
      bootMark("title");
      // (the intro's name and emblem glide onto the title's when its sequence ends)
      splash.dockTo = () =>
        titleScreen.isOpen
          ? { name: document.querySelector<HTMLElement>(".tt-name"), mark: document.querySelector<HTMLElement>(".tt-mark") }
          : null;
      splash.dock();
      // (the intro's black hole stays behind the title until it closes — docs/PLAN-AVANT-JEU-AAA.md)
      splash.keepBehind = () => titleScreen.host;
      void splash.played.then(() => titleScreen.focusFirst());
      void splash.gone.then(() => titleScreen.focusFirst());
    }
  }
  // (the HUD's and the overlays' fonts — fonts.css — loaded while the GPU starts: a canvas draws in
  // whatever is there at its first frame, and keeps it until redrawn)
  const fonts = Promise.all(
    [`600 12px Rajdhani`, `700 12px Rajdhani`, `500 12px "JetBrains Mono"`, `500 12px Inter`].map((f) => document.fonts.load(f)),
  ).catch(() => {});
  // the solar system's ephemerides and the sky's assets: downloading while the shaders compile, not
  // after them (plan §2.1-C). DE440 (3.3 MB) always, before the scene is placed; JUP365 (Jupiter's centre
  // and moons, 2040–2100: 7.5 MB) only where it may matter — a scene about Jupiter, a save naming Jupiter or its
  // moons (its target, its reference body, its ground), a shared moment (not read yet) —, else after the first
  // image: at 20 Mbit/s it held every scene's first image back (PLAN-MONDE M3), and every returning player's —
  // the autosave, wherever it was, took 7.5 MB before DE440's 3.3 (PLAN-TITRE-AAA E0)
  const ephemerisFetch = (u: string) =>
    loading.fetch(u, "ephemeris").then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${u}: ${r.status}`))));
  const startScene = new URLSearchParams(location.hash.slice(1)).get("scene");
  const jovianFirst =
    /[#&]save=/.test(location.hash) ||
    (startScene ? !presets[startScene] || JOVIAN.test(JSON.stringify(presets[startScene])) : JOVIAN.test(JSON.stringify(autosave.get())));
  // (the time left of a compile, in the page's language: loading.describe)
  setLeftWord(() => t("time left"));
  loading.stage("ephemeris", t("The solar system — NASA/JPL ephemerides (DE440)"), { weight: 2 });
  const ephemerides = loading.track("ephemeris", "", loadEphemerides(ephemerisUrls(jovianFirst ? ["de", "jup"] : ["de"]), ephemerisFetch));
  // (SOHO's trajectory: with the ephemerides when the start is about it, else after the first image)
  const sohoGet = (u: string) => loading.fetch(u, "ephemeris");
  const sohoFetch = () => Promise.all([loadSohoOrbit(sohoOrbitUrl(), sohoGet), loadSohoAscent(sohoAscentUrl(), sohoGet)]);
  const sohoFirst = /"target":"soho"/.test(startScene ? JSON.stringify(presets[startScene] ?? {}) : JSON.stringify(autosave.get()));
  if (sohoFirst) void sohoFetch();
  loading.stage("sky", t("Milky Way — the Gaia DR2 map"), { weight: 2 });
  loading.stage("stars", t("Stars — the Hipparcos & HYG catalogue"), { weight: 2 });
  // (the sky after the ephemerides, not beside them: DE440 is what the scene needs first — sharing the link it
  // came last, at 9.8 s at 20 Mbit/s, holding the title and the first image; the sky is not needed for that
  // image — PLAN-TITRE-AAA E0)
  prefetchSkyAssets((u, id) => loading.fetch(u, id), ephemerides);
  // (the renderer behind a handle: rebuilt on a new device after a loss, the page, the simulation and the
  // overlays keeping the handle they were given — PLAN-MONDE M2)
  let renderer: Renderer;
  let rendererSlot: ReturnType<typeof swappable<Renderer>>;
  // (Sam's D38, 16 Dec 2026 — B3/J7-7: the compiles ahead start at a quiet moment; set once the session and the camera exist, below)
  let compileQuietNow: () => boolean = () => true;
  try {
    const [created] = await Promise.all([Renderer.create(canvas), new Promise((r) => setTimeout(r, slowBootS * 1000))]);
    created.compileQuiet = () => compileQuietNow();
    rendererSlot = swappable(created);
    renderer = rendererSlot.proxy;
    bootMark("renderer");
  } catch (e) {
    startupFailed = true;
    cancelWatchdog();
    gpuDiagnostics.record("startup-failure", e, true);
    fail(`${(e as Error).message}\n\n${t("Use a WebGPU-capable browser (Chrome/Edge 113+, Safari 26+, Firefox 141+).")}`);
    return;
  }
  if (startupFailed) return;
  gpuDiagnostics.setRuntime(() => ({
    adapter: renderer.adapter,
    tier: renderer.tier,
    quality: renderer.effectiveQuality(settings),
    pipelines: renderer.pipelineStatus,
    frames: renderer.frameTelemetry,
    gpuErrors: renderer.gpuErrors,
    lost: renderer.lost,
    canvas: { width: canvas.width, height: canvas.height },
    loading: loading.list(),
  }));

  // the device lost: the flight saved first, then the renderer made again on a new device — the flight
  // going on where it was (PLAN-MONDE M2); a third loss within a minute, or a device that will not come
  // back: the image frozen, a reload offered
  let recovering = false;
  // who holds the flight — an automation, a menu, the GPU's recovery, a render, a replay —: one answer the loop asks
  // (game/session.ts; audit AR-02, AR-12 — wave 4.8's second lot). `gpuHeld`: from a device's loss to the new renderer's
  // first image (strategy §19.8; AR-02: the flight ran on without an image, a landing or a crash possible unseen); still
  // held if the recovery fails
  const session = new Session({
    rendering: () => renderer.offlineActive,
    replaying: () => replay.active,
    // (netPanel made further down: read once it is — before, no room)
    inRoom: () => {
      try {
        return !!netPanel.net?.room;
      } catch {
        return false;
      }
    },
  });
  const losses: number[] = [];
  const recoverGpu = async (why: string) => {
    if (recovering) return;
    recovering = true;
    session.gpuHeld = true;
    let saved = false;
    try {
      if (settings.autosave) saved = tools.autosaveNow();
    } catch (error) {
      gpuDiagnostics.record("autosave-after-device-loss", error);
    }
    gpuDiagnostics.record("autosave-after-device-loss", saved ? "saved" : "not saved");
    const now = performance.now();
    while (losses.length && now - losses[0]! > 60_000) losses.shift();
    losses.push(now);
    const giveUp = (reason: string) => {
      startupFailed = true;
      cancelWatchdog();
      // (before the page: it says the card stopped, not that the game could not start)
      document.body.classList.add("gpu-lost");
      fail(
        `${tf("The graphics device was reset ({0}). Reload the page to go on.", reason)}\n\n${t(saved ? "Your flight was saved." : "Your flight could not be saved automatically.")}`,
      );
    };
    // (no new device in the page — Safari after a real loss gives it no adapter any more, the iPad, 9 Dec 2026 —: the page
    // reloaded on the flight just saved, `#resume=1`, no title; RELOADS_MAX in RELOADS_WINDOW_MS at most — gpu-loss.ts)
    const reloadToResume = (reason: string): boolean => {
      if (!saved) return false;
      const at = Date.now();
      let earlier: number[] = [];
      try {
        earlier = JSON.parse(sessionStorage.getItem(GPU_RELOADS_KEY) ?? "[]") as number[];
        if (!reloadAllowed(earlier, at)) return false;
        sessionStorage.setItem(GPU_RELOADS_KEY, JSON.stringify([...earlier.filter((x) => at - x < RELOADS_WINDOW_MS), at]));
      } catch {
        // (no session storage: no count to stop a loop — not reloaded)
        return false;
      }
      gpuDiagnostics.record("device-recovery-reload", reason);
      try {
        panel.toast(t("Graphics device lost — reloading on your saved flight"));
      } catch {}
      history.replaceState(null, "", `${location.pathname}${location.search}#${RESUME_HASH}`);
      location.reload();
      return true;
    };
    if (losses.length > 2) {
      giveUp(why);
      return;
    }
    document.body.classList.add("gpu-recovering");
    try {
      panel.toast(tf("The graphics device was reset ({0}) — restarting it", why));
    } catch {
      /* (before the panel exists) */
    }
    try {
      const fresh = await Renderer.create(canvas);
      fresh.adopt(rendererSlot.current());
      rendererSlot.swap(fresh);
      // (what the page sent the old one once: the maps' GPU, the sky, the chart, the image's size)
      flightHud.mapGpu = renderer.mapGpuSource();
      void renderer
        .loadSky()
        .then(() => touch())
        .catch((e) => console.warn("Real sky unavailable, using the procedural sky:", e));
      chartKey = "";
      resize();
      touch();
      displayChanged = true;
      // (its compile's stages said again by the new renderer: the first image's closed on its first frame —
      // the splash closes it only once, at the start)
      // (the flight let go with it: the new renderer's first image drawn — not before)
      const firstFrame = () => {
        if (renderer.firstFrameDoneAt > 0 || renderer.lost) {
          loading.done("pipelines");
          if (!renderer.lost) session.gpuHeld = false;
        } else requestAnimationFrame(firstFrame);
      };
      firstFrame();
      gpuDiagnostics.record("device-recovered", why);
      // (in a network room — PLAN-J6 J6-6 —: the room's clock went on, the scene set back on its hour: said, as a return from out of view)
      // (netPanel made further down: a loss during the start, before it, reads none)
      let inRoom = false;
      try {
        inRoom = !!netPanel.net?.room;
      } catch {}
      panel.toast(inRoom ? t("Graphics device restored — back on the room's hour") : t("Graphics device restored — the flight goes on"));
    } catch (error) {
      gpuDiagnostics.record("device-recovery-failed", error, true);
      if (!reloadToResume(`${why}; ${(error as Error).message}`)) giveUp(`${why}; ${(error as Error).message}`);
    } finally {
      document.body.classList.remove("gpu-recovering");
      recovering = false;
    }
  };
  renderer.onLost = (why) => void recoverGpu(why);
  // (no tracer could be compiled — the scene's nor the general one: the start has failed, said with the
  // compiler's message; after a recovery, the image is frozen and a reload offered)
  renderer.onTracerFailure = (error) => {
    if (startupFailed) return;
    if (!firstFrame) reportFatal("startup-failure", new Error(tf("The ray tracer's pipelines failed to compile: {0}", error.message)));
    else {
      startupFailed = true;
      gpuDiagnostics.record("tracer-failure", error, true);
      fail(tf("The ray tracer's pipelines failed to compile: {0}", error.message));
    }
  };
  renderer.onGpuError = (m) => {
    try {
      panel.toast(tf("GPU error: {0}", m.split("\n")[0]!.slice(0, 140)));
    } catch {
      /* (before the panel exists: the console has it) */
    }
  };
  const touch = () => (changed = true);
  renderer.onAssets = () => touch();
  const touchDisplay = () => (displayChanged = true);
  const skyLoading = renderer
    .loadSky()
    .then(() => touch())
    .catch((e) => console.warn("Real sky unavailable, using the procedural sky:", e));
  let guiDirty = false; // GUI widgets need refreshing (camera moved)
  let previousTarget = settings.target; // (the panel's target choice is applied through the camera)

  /** the camera panel (ui/camerapanel.ts), once built */
  let camPanel: CameraPanel | null = null;
  const camera = new CameraController(canvas, settings, () => {
    syncCameraButton();
    syncButtons();
    camPanel?.refresh();
    touch();
    guiDirty = true;
  });
  /** the scene's time and the step that moves everything (sim.ts: the live loop, the automation, the video) */
  // (a runway's level never moved under the wheels of the craft landing or rolling on it)
  runwaysHeldFor(() => movingAt(camera));
  camera.trafficRigVisible = (instance) => renderer.trafficRigVisible(instance, camera.viewSettings());
  const sim = new Simulation(settings, camera, renderer);
  const characterHud = new CharacterHud(camera, (text) => panel.toast(text));
  const padCard = new PadCard(camera, (text) => panel.toast(text));
  const armCard = new ArmCard(
    camera,
    (text) => panel.toast(text),
    (m) => setMount(m),
  );
  const autoStrip = new AutoStrip(camera, (text) => panel.toast(text));
  const sceneryHitboxes = new SceneryHitboxes();
  /** the take recorder (take.ts): the replay's take, rendered afterwards as a video */
  const take = new Take();
  // (the game's recordings — studio/rec-session.ts, PLAN-RENDU-VIDEO-AAA RV7 —: ● keeps each frame as drawn, the Studio films them;
  // made here, before the time bar that reads it)
  /** a recording filmed: the room left as out of view since `at` (the loop's netSession step) */
  const filmAway = { on: false, at: 0 };
  /** the Studio (made below): while it films, the settings it holds are its own — a recording's never set over them, the player's
   *  written in their place (RV5) */
  let filmStudio: { readonly active: boolean; played(): Partial<Settings> | null } | null = null;
  const recs = new RecSession({
    renderer,
    settings,
    camera,
    sim,
    studioHeld: () => filmStudio?.played() ?? null,
    setSceneTime,
    othersBetween,
    craft: () => (camera.piloting ? fleet.active : null),
    active: () => fleet.active,
    screens: () => craftFeed.screensIn(),
    place: () => {
      const g = camera.geoNow();
      const where =
        camera.mission?.run.spec.title ??
        (g ? `${Math.abs(g.lat).toFixed(2)}° ${g.lat >= 0 ? "N" : "S"} · ${Math.abs(g.lon).toFixed(2)}° ${g.lon >= 0 ? "E" : "W"}` : "");
      return [camera.piloting ? VESSELS[fleet.active].name : null, where].filter(Boolean).join(" · ") || t("Recording");
    },
  });
  /** the replay's tape (game/replay.ts, S3): the last minutes flown, kept each frame — what is drawn again */
  type ReplayData = {
    pose: Partial<Settings>;
    time: number;
    water: number;
    exp: number;
    thrust: Renderer["shipThrust"];
    plasma: Renderer["shipPlasma"];
    jet: Renderer["jetPose"];
    others: Renderer["combatOthers"];
    wakes: Renderer["seaWakes"];
    /** the trails' step this frame (none out of the air), and every 1.5 s their state (the replay plays them from it) */
    trail: ContrailStep | null;
    trailSnap?: ContrailSnap;
    /** a fight's explosions seen then (ECEF), their age */
    booms: TapeBoom[];
  };
  const tape = new FlightTape<ReplayData>();
  /** The others' craft from the camera's axes to the craft's own, or from the craft's to a camera's (the replay's) —
   *  what the tape keeps is the craft's: any camera draws them where they were. (The wakes are the Earth's: as they are.) */
  type M3r = [Vec3r, Vec3r, Vec3r];
  type Vec3r = [number, number, number];
  const mulS = (S: M3r, v: readonly number[]): Vec3r => [
    S[0][0] * v[0]! + S[0][1] * v[1]! + S[0][2] * v[2]!,
    S[1][0] * v[0]! + S[1][1] * v[1]! + S[1][2] * v[2]!,
    S[2][0] * v[0]! + S[2][1] * v[1]! + S[2][2] * v[2]!,
  ];
  const mulSt = (S: M3r, v: readonly number[]): Vec3r => [
    S[0][0] * v[0]! + S[1][0] * v[1]! + S[2][0] * v[2]!,
    S[0][1] * v[0]! + S[1][1] * v[1]! + S[2][1] * v[2]!,
    S[0][2] * v[0]! + S[1][2] * v[1]! + S[2][2] * v[2]!,
  ];
  // (the others between two kept frames: game/others-between.ts — the replay's and the Studio's recordings')
  function othersTo(o: Renderer["combatOthers"], f: (v: readonly number[]) => Vec3r): Renderer["combatOthers"] {
    return o.map((x) => ({ ...x, rel: f(x.rel), axes: [f(x.axes[0]), f(x.axes[1]), f(x.axes[2])] }));
  }
  /** The camera's axes now on the craft's (the live view's mount and look). */
  const camAxesNow = (): M3r | null =>
    renderer.shipPose ? (shipToCamera(renderer.shipPose, settings.shipLookYaw, settings.shipLookPitch).S as M3r) : null;

  /** What the replay's lens looks at this frame (game/replay.ts "target"): the fight's focus — our missile's target,
   *  what was shot down, falling, crashed, a ship sinking (controller/combat.ts combatFocus) — where it is (ECEF). */
  function replayFocus(smp: TapeSample): [number, number, number] | undefined {
    const F = camera.combatFocus();
    const P = camera.combat?.last;
    // (the lock alone is no event: the lens is for a shot, a fall, a crash, a sinking)
    return F && P && F.kind !== "lock" ? enuToEcef(smp, [F.p[0] - P.p[0], F.p[1] - P.p[1], F.p[2] - P.p[2]]) : undefined;
  }
  /** the trails' state kept every … [s of the tape] (a seek in the replay plays them on from the last: 90 steps at most) */
  const TRAIL_SNAP_S = 1.5;
  /** when the trails' state was kept last [the tape's s] */
  let trailSnapAt = -1e9;
  /** the replay's trails, played again from the tape (game/trail-replay.ts — shared with the Studio's recordings, RV7); its
   *  longest rebuild since last asked (__bh.flight.replay.tape()) in worstMs */
  const replayTrails = new TrailReplay((i) => tape.frames[i]?.data);
  const trailsAt = (i: number, u = 0) => replayTrails.at(i, u);

  /** what the tape keeps of the settings: the craft's place, attitude, motion */
  const REPLAY_KEYS: (keyof Settings)[] = [...POSE_KEYS, "velR", "velT", "velP", "motion", "rotation"];
  /** The craft's settings between two frames of the tape (u: 0 … 1): its numbers interpolated — its angles the short
   *  way round —, the same place's (its anchor, its throat's side, its motion) else the first frame's as it was. */
  const REPLAY_ANGLES = new Set<string>(["yaw", "pitch", "roll", "azimuth", "inclination"]);
  function poseBetween(a: Partial<Settings>, b: Partial<Settings>, u: number): Partial<Settings> {
    const A = a as Record<string, unknown>,
      B = b as Record<string, unknown>;
    if (u <= 0 || A.anchor !== B.anchor || A.whL !== B.whL || A.motion !== B.motion || A.rotation !== B.rotation) return a;
    const out: Record<string, unknown> = { ...A };
    for (const k of REPLAY_KEYS) {
      const x = A[k],
        y = B[k];
      if (typeof x !== "number" || typeof y !== "number" || k === "whL") continue;
      let d = y - x;
      if (REPLAY_ANGLES.has(k)) d = ((((d + 180) % 360) + 360) % 360) - 180;
      out[k] = x + d * u;
    }
    return out as Partial<Settings>;
  }
  /** the fight's events this frame, for the tape (a launch of ours, an explosion near) */
  let replayEv = 0;

  // -------------------------------------------------------------------- settings panel
  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = "image/*";
  fileInput.onchange = async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    await renderer.setBackgroundImage(file);
    settings.background = "image";
    refreshGui();
    touch();
  };

  /** The accessibility settings, applied: the interface's scale, the markers' palette, the motion. */
  function applyAccess() {
    document.documentElement.style.setProperty("--ui-scale", String(settings.uiScale));
    const still = settings.reduceMotion || matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.body.classList.toggle("reduce-motion", still);
    setSteady(still);
    applyPalette(settings.hudPalette);
  }
  applyAccess();

  /** TARS's settings tab told of a change (set once his console is made) */
  let tarsSettingsChanged: (() => void) | null = null;
  /** Routes a settings change to what it affects (re-trace, resolve only, resize, nothing). */
  function onSettingsChange(keys: (keyof Settings)[]) {
    tarsSettingsChanged?.();
    if (keys.some((k) => k === "uiScale" || k === "hudPalette" || k === "reduceMotion")) applyAccess();
    let scene = false;
    let resized = false;
    if (keys.includes("anchor")) {
      // keep the view: re-express the camera around the chosen object (impossible: stay)
      const want = settings.anchor;
      settings.anchor = want === "hole" ? "wormhole" : "hole";
      switchAnchor(settings, want);
      camera.sync();
      refreshGui();
    }
    if (keys.includes("rotation")) camera.setRotation(settings.rotation);
    if (keys.includes("a320Livery")) renderer.ship.setA320Livery(settings.a320Livery);
    if (keys.includes("target")) {
      const want = settings.target;
      settings.target = previousTarget;
      if (!camera.selectTarget(want)) panel.toast(tf("{0} is not in this universe", BODY_NAMES[want]));
      refreshGui();
    }
    for (const k of keys) {
      const effect = SCHEMA_BY_KEY.get(k)?.effect ?? (k === "quality" ? "none" : "scene");
      if (effect === "scene") scene = true;
      else if (effect === "display") touchDisplay();
      else if (effect === "resize") resized = true;
      if (k === "distance" || k === "whL") camera.sync();
    }
    if (keys.some((k) => k.startsWith("sound") || k === "haptics" || k === "music")) audio.applyMix();
    // (the voices off: the line being said stopped — its subtitle stays its reading time)
    if (keys.includes("voice") && !settings.voice) voice.cut();
    if (keys.includes("subtitles") && !settings.subtitles) subtitles.hide();
    if (scene) touch();
    if (resized) resize();
    syncButtons();
    scheduleUrlSave();
  }

  /** the scene applied last (the panel and the gallery show it) */
  let currentScene: string | null = null;
  /** the scene's clock when it was applied [M] */
  let sceneStart = 0;
  // (PLAN-REGLAGES-MACHINES EW4, D31 — the volunteers' machine sheet: one action, the Labo's ⋯, __bh.machine.measureSheet and TARS's
  // machine_sheet call it — quality/machine-sheet.ts)
  // (the profiles the player applied from the Kerr Bench — quality/local-profile.ts —, taken by the machine's state from the start)
  machineNow.setLocal(cleanLocal(store.getJSON<unknown>(LOCAL_KEY, null)));
  /** the bench's « Apply » / « Remove » (made with the bench, below) */
  let localProfile: LocalProfileAction | null = null;
  const machineSheet = new MachineSheetAction({
    probe: {
      now: () => performance.now(),
      // (a hidden page has no animation frame: the measure goes on by the clock, the frames counted as hidden)
      frame: () =>
        new Promise((res) => {
          const id = setTimeout(res, 250);
          requestAnimationFrame(() => {
            clearTimeout(id);
            res(null);
          });
        }),
      completedFrames: () => renderer.frameTelemetry.completedFrames,
      gpuDurations: () => renderer.frameTelemetry.durationsMs,
      disturbance: () => (document.hidden ? "hidden" : (session.holder() ?? (renderer.stage0Now ? "stage-0" : null))),
      env: () => envTracker.state.id,
    },
    machine: () => ({ ...machineNow.state, budgetMs: renderer.frameBudget(settings) }),
    tier: () => ({ level: renderer.tier.level, label: renderer.tier.label }),
    settings: () => ({
      quality: settings.quality,
      dynamicResolution: settings.dynamicResolution,
      realtimeSubsampling: settings.realtimeSubsampling,
      pixelRatio: settings.pixelRatio,
      realtimeBudget: settings.realtimeBudget,
    }),
    compileReport: () => renderer.compileReport(),
    build: () => (appVersion === "dev" ? null : appVersion),
    browser: () => browserOf(navigator as Parameters<typeof browserOf>[0]),
    date: () => new Date(),
  });
  machineSheet.deliver = deliverSheet;
  // (PLAN-REGLAGES-MACHINES B4 and C1 — the loads' one action: the register A1, the wait state and the calibration's notice read
  // together, and the calibration's stop — the compile meter's button, the Labo's « Loads », __bh.loads and TARS's `loads` call it;
  // load/loads-summary.ts)
  const loadsAction = new LoadsAction({
    now: () => performance.now(),
    report: () => loadRegister.report(),
    running: (now) => loadRegister.running(now),
    wait: () => waitTracker.state,
    // (the renderer not made yet — the Labo built before the GPU —: no calibration)
    notice: (now) =>
      renderer
        ? calibrator.notice(renderer, now)
        : { phase: "idle", shown: false, reason: "asked", total: 0, ready: 0, left: 0, etaS: null },
    stop: (now, by) => (renderer ? calibrator.stop(renderer, now, by) : 0),
  });
  /** the Labo's « Loads » group (Render tab), refreshed with the meters while it is shown */
  const labLoads = new LabLoadsView();
  // (the Labo's loads debugger — ui/loads-debug.ts: the trace's timeline and the systems' cards. Its sources read here, ten times a
  // second while it is open; the window made at its first opening — the Labo's ⋯, ⇧F10, __bh.loads.debug, TARS's interface.open:loads)
  // (the GPU's memory: the page's one census — bench/vram.ts, installed by load/trace-boot.ts)
  const gpuMemoryNow = (): GpuMemory | null => {
    const v = vram();
    return v && { mib: v.mib, peakMiB: v.peakMiB, gpuWrittenMiB: v.gpuWrittenMiB, top: vramCensus(12) ?? [] };
  };
  const loadsDebugSources = (): DebugSources => {
    const now = performance.now();
    const r = renderer as Renderer | undefined;
    let scale: number | null = null;
    try {
      scale = governor.renderScale;
    } catch {
      /* (before the governor is made: unknown) */
    }
    return {
      now,
      budgetMs: r ? r.frameBudget(settings) : 0,
      gpuMs: r?.lastGpuMs ?? 0,
      scale,
      frames: loadTrace.frameStats(10, now),
      compiles: r
        ? {
            running: r.compilingNow,
            pending: r.compilesPending,
            heldQuiet: r.compilesHeldQuiet,
            etaS: r.sceneCompileEta(),
            report: r.compileReport(),
          }
        : null,
      anticipation: r ? r.anticipation.report() : null,
      calibration: loadsAction.notice(),
      wait: waitTracker.state,
      tiles: r?.earthTiles ? { pending: r.earthTiles.pending, pages: r.earthTiles.pages.size } : null,
      ktx: ktxQueue(),
      lanes: loadTrace.laneCounts(),
      running: loadTrace.running(),
      passes: r ? r.prof.table(60).map((p) => ({ label: p.label, ms: p.ms })) : [],
      memory: gpuMemoryNow(),
    };
  };
  const loadsTraceDump = () => ({ ...loadTrace.dump(), memory: gpuMemoryNow() });
  let loadsDebugWin: LoadsDebugWindow | null = null;
  const loadsDebug = () => (loadsDebugWin ??= new LoadsDebugWindow({ trace: loadTrace, sources: loadsDebugSources, dump: loadsTraceDump }));
  /** the sheet made for the player (the Labo's, TARS's): measured, downloaded and copied; what to tell him */
  const machineSheetForPlayer = async () => {
    const s = await machineSheet.run(SHEET_SECONDS, { deliver: true });
    const d = machineSheet.state().delivered;
    const m = s.measure;
    const fig = m
      ? `${m.fps} ${tr({ fr: "images/s", en: "images/s" })}, p95 ${m.p95Ms} ms${m.disturbed ? tr({ fr: " (mesure perturbée)", en: " (measure disturbed)" }) : ""}`
      : "";
    const where = d?.downloaded
      ? `${tr({ fr: "téléchargée", en: "downloaded" })} (${d.file})${d.copied ? tr({ fr: " et copiée", en: " and copied" }) : ""}`
      : d?.copied
        ? tr({ fr: "copiée", en: "copied" })
        : tr({ fr: "prête (__bh.machine.sheet())", en: "ready (__bh.machine.sheet())" });
    return `${tr({ fr: "Fiche machine :", en: "Machine sheet:" })} ${fig} — ${where}. ${tr({ fr: "Renvoyez-la-nous.", en: "Send it to us." })}`;
  };
  const panel = new SettingsPanel($("panel"), {
    settings,
    defaults: defaultSettings,
    onChange: onSettingsChange,
    applyPreset: (name) => applyPreset(name),
    presetNames: Object.keys(presets),
    currentScene: () => currentScene,
    openScenes: (q) => scenes.open(q),
    loadImage: () => fileInput.click(),
    connectController: HidPads.supported ? () => connectController() : undefined,
    shareUrl: () => tools.shareLink(),
    machineSheet: machineSheetForPlayer,
    loadsDebug: () => loadsDebug().toggle(true),
    sectionExtra: (section) => {
      if (section !== "render") return null;
      labLoads.update(loadsAction.summary());
      return labLoads.el;
    },
    // (under "TARS's ear": his Deepgram key — pasted, tried, changed, forgotten)
    controlExtra: (key) =>
      key === "tarsEar"
        ? earKeyLine({ testid: "settings-ear-key", changed: () => tarsPanel?.refresh() })
        : key === "verifyWatch"
          ? verifyLine(() => camera)
          : null,
  });
  // (the Earth's sources as the game draws them now: the offline zones' URLs follow them, the landing zone's asked ahead too)
  const earthSources = (): ZoneSources => ({
    ortho: settings.earthOrtho,
    relief: settings.earthIgnRelief,
    hlod: settings.earthIgnSilhouettes,
    span: (TILE_REACH[earthDetailFor(settings, renderer.tier).reach] ?? TILE_REACH.normal).span,
    // (the world scenery as this device draws it: its trees and buildings flown over offline too)
    scenery: (() => {
      const d = earthDetailFor(settings, renderer.tier);
      return d.scenery === "off"
        ? null
        : {
            mode: d.scenery,
            satellite: settings.earthSurface !== "off",
            reach: DETAIL_REACH[d.reach] ?? 1,
            overture: settings.earthOverture,
          };
    })(),
  });
  let navWarmAt = Number.NEGATIVE_INFINITY;
  // (the landing zone asked ahead while the entry autopilot brings the craft down to a runway — system/arrival-prefetch.ts)
  const arrival = new ArrivalPrefetch(renderer.earthTiles, earthSources);
  renderer.arrival = arrival;
  // the offline cache and the install (PLAN-MONDE M1): off on the dev server's hot reload
  const pwa = installPwa({ toast: (m) => panel.toast(m), dev: DEV && !/[?&]sw=1/.test(location.search) });
  // (the offline zones — I8a —, once the worker is in: their downloads after the game's own tiles)
  void pwa.ready().then((ok) => {
    if (!ok) return;
    pwa.zones = createZones({
      talk: pwa.talk,
      // (a zone's building cells prepared once its tiles are in — PLAN-J8 J8-6)
      cells: zoneCellsIO,
      // (PLAN-J8 J8-A: a zone on the coast holds RGE ALTI at the LiDAR's levels — the ground's relief, over the ellipsoid (max(H, 0) + N),
      // less the geoid's N: the sea within half a metre of it — not a river's or a lake's water; unknown without the geoid's grid)
      seaAt: (lat, lon) => {
        if (!geoidMap()) return null;
        const h = groundRelief("earth", bodyFixedOf("earth", lat, lon, 0));
        return Number.isFinite(h) ? h - geoidDeg(lat, lon) - seaTide() <= 0.5 : null;
      },
      // (the e2e harness's alone: its data from the e2e's disk — the WMS-R's spacing lifted; never a player's)
      wmsSpacingLifted: () => (globalThis as { __e2eWmsSpacingLifted?: boolean }).__e2eWmsSpacingLifted === true,
      busy: () => renderer.earthTiles.pending > 0 || renderer.earthTiles.orthoPending > 0,
      // (and the GIS image layers shown now: kept with the zone, their tiles in it — PLAN-GIS-VIEWER-AAA G3)
      sources: () => {
        const gisLayers = gis.imageLayers().flatMap((l) => {
          const s = gis.sources.get(l.sourceId);
          return s?.state === "ready" && l.image ? [{ spec: l.image, name: l.name, access: s.access }] : [];
        });
        return { ...earthSources(), ...(gisLayers.length ? { gis: gisLayers } : {}) };
      },
    });
    // (offline, within a zone: the game's levels at most the zones' there — the finer in none, each request failing)
    renderer.earthTiles.held = (lat, lon) => (navigator.onLine ? null : (pwa.zones?.heldAt(lat, lon) ?? null));
  });
  // (the flight's jolts felt by the camera too — Cinemachine's impulses: controller/camrig.ts)
  haptics.onImpulse = (kind, k) => {
    const J = {
      wheel: [0.35, 0.25, 12],
      joint: [0.08, 0.15, 14],
      boom: [0.6, 0.5, 7],
      transonic: [0.45, 0.8, 9],
      dock: [0.4, 0.4, 8],
      undock: [0.25, 0.3, 8],
      crash: [1, 0.9, 6],
    }[kind];
    if (J) camera.camImpulse(J[0]! * k, J[1], J[2]);
  };
  const audio = new SoundDirector(settings);
  // the voices (PLAN-TARS T1): who speaks in what order, the system's speech, the subtitles, the radio heard
  // round mission control's lines
  const subtitles = new Subtitles();
  const callouts = new Callouts();
  // mission control (PLAN-TARS T3): Houston and the tower on the flight's moments, the light's delay from the
  // Earth (measured every 2 s), the blackout's static; the last landing's grade for its word
  const capcom = new Capcom();
  let lastGrade: string | null = null;
  let lastReport: import("./game/report").FlightReport | null = null;
  let earthLight = { s: 0, at: -1e9 };

  // the score (PLAN-TARS T4): silence, but at the flight's great moments
  const score = new ScoreDirector();
  const music = new Music(() => sound.musicOut());
  /** the music's cue this frame (the flight's moment, context and intensity — set where they are known) */
  let musicCue: { m: Moment | null; context: Context | null; intensity: number } = { m: null, context: null, intensity: 0.5 };
  // TARS (PLAN-TARS T5b): asked by F6, answering from the flight's state; his remarks unasked
  const tarsFuelRate = new FuelRate();
  const tars = new Tars(Math.floor(Math.random() * 2 ** 31));
  let tarsView: TarsState | null = null;
  let tarsMoment: string | null = null;
  let tarsFuelLow = false;
  let tarsDocked = false;
  let tarsLook = performance.now();
  const tarsPersonality = () => ({ honesty: settings.tarsHonesty, humour: settings.tarsHumour });
  // (through OpenRouter — T6 —: the player's own key; his remarks decided by Jev; the model of the setting)
  const openRouter = new OpenRouter(undefined, undefined, () => settings.tarsModel);
  // (his model withdrawn by OpenRouter: the default for the session, said — audit TA-20)
  const modelName = (id: string) => AGENT_MODELS.find((m) => m.id === id)?.name ?? id;
  openRouter.onModelGone = (gone, used) =>
    panel.toast(
      tf(
        "OpenRouter no longer offers TARS's model {0}: {1} instead (his console's settings to choose another)",
        modelName(gone),
        modelName(used),
      ),
    );
  const tarsOnline = new TarsOnline(openRouter);
  let tarsBusy = false;
  // (what he knows in every mode: the flight while one is flown, the mode's own situation always — PLAN-MODES-AAA M2)
  const tarsNow = (): TarsState => ({
    ...((camera.piloting ? tarsView : null) ?? {
      body: null,
      altKm: null,
      status: null,
      landed: false,
      docked: false,
      speed: null,
      fuel: null,
      dv: null,
      target: null,
      next: null,
      stage: null,
      auto: camera.pilot.auto,
      dtau: null,
    }),
    ...tarsSituation(),
  });
  /** The mode's situation for TARS: on foot the place, the free camera where it is and what it looks at, the photo
   *  mode and a render running. */
  function tarsSituation(): Partial<TarsState> {
    const mode = gameMode();
    const r1 = (v: number, k = 1) => Math.round(v * 10 ** k) / 10 ** k;
    const out: Partial<TarsState> = { mode, foot: null, view: null, photo: null };
    const p = camera.character.place();
    if (p) {
      const g = wayAboard();
      out.foot = {
        body: p.body,
        lat: r1(p.lat, 5),
        lon: r1(p.lon, 5),
        altM: Math.round(p.altM),
        aglM: r1(p.aglM),
        viewDeg: Math.round(p.viewDeg),
        speedMs: r1(p.speedMs),
        craft: g ? { distM: Math.round(g.m), bearingDeg: Math.round(g.deg) } : null,
      };
    } else if (mode !== "ship") {
      const vc = camera.viewController();
      const vs = camera.viewSettings();
      const w = vc.rigWorld();
      const n = w ? vc.rigNearest(w.ours, w.X, vc.nowTime()) : null;
      const mPerUnit = w?.ours ? M_METRES : 1476.625 * settings.massSolar;
      out.view = {
        near: n ? (BODY_NAMES[n.id as Target] ?? n.id) : null,
        altKm: n && w ? r1(((Math.hypot(w.X[0] - n.C[0], w.X[1] - n.C[1], w.X[2] - n.C[2]) - n.R) * mPerUnit) / 1e3, 1) : null,
        target: BODY_NAMES[vs.target] ?? vs.target,
        lookAt: vs.lookAt,
        telescope: vs.telescope,
        fovDeg: r1(vs.fov),
        cinematic: camera.cinematic ?? null,
        spectator: camera.spectating,
      };
    }
    const video = renderDialog.videoState();
    const live = liveCapture.state();
    if (mode === "photo" || renderer.offlineActive || video || live)
      out.photo = {
        open: mode === "photo",
        over: mode === "photo" ? baseMode(modeState()) : null,
        render:
          renderer.offlineActive && lastOffline && !video
            ? { progress: r1(lastOffline.progress, 3), width: lastOffline.width, height: lastOffline.height, done: lastOffline.done }
            : null,
        video: video
          ? {
              shot: video.shot,
              draft: video.draft,
              frame: video.frame + 1,
              frames: video.frames,
              leftS: Number.isFinite(video.etaS) ? Math.round(video.etaS) : null,
            }
          : null,
        live,
      };
    return out;
  }
  /** the offline render's last status (the render dialog's; TARS's) */
  let lastOffline: OfflineStatus | null = null;
  const online = () => settings.tarsOnline && !!openRouterKey.get() && navigator.onLine !== false;
  // TARS the agent (PLAN-TARS-AGENT): the whole game as his tools (built once everything is declared, below),
  // his memory kept in this browser
  let tarsTools: Tool[] = [];
  const tarsMemory = new TarsMemory({
    get: () => store.getJSON<MemoryData | null>(TARS_MEMORY_KEY, null),
    set: (d) => store.setJSON(TARS_MEMORY_KEY, d),
    clear: () => store.remove(TARS_MEMORY_KEY),
  });
  // his wakings (PLAN-TARS-AGENT B1): his reflexes and his rules, kept with his memory; his budget an hour
  const tarsTriggers = new Triggers({
    get: () => store.getJSON<Trigger[] | null>(TARS_TRIGGERS_KEY, null),
    set: (t) => store.setJSON(TARS_TRIGGERS_KEY, t),
    clear: () => store.remove(TARS_TRIGGERS_KEY),
  });
  const tarsBudget = new Budget(() => settings.tarsBudget);
  /** what OpenRouter cost since the last look: the budget's */
  let tarsSpentSeen = 0;
  const tarsCount = () => {
    tarsBudget.add(openRouter.spent - tarsSpentSeen);
    tarsSpentSeen = openRouter.spent;
  };
  // (his own channels — the attitude, the commands —, sampled twice a second while flying: his charts — B2)
  const tarsSampler = new AttitudeSampler();
  setInterval(() => camera.piloting && tarsSampler.sample(sim.time * 4.925490947e-6 * settings.massSolar, camera), 500);
  // his mode (C3) and the pilot's skills (C5), kept in this browser
  let tarsMode: Mode = (["act", "plan", "watch"] as const).find((m) => m === store.get(TARS_MODE_KEY)) ?? "act";
  const tarsSkills: Skill[] = store.getJSON<Skill[]>(TARS_SKILLS_KEY, []);
  const saveSkill = (name: string, description: string, prompt: string) => {
    const i = tarsSkills.findIndex((k) => k.name === name);
    const k = { name, description, prompt, at: Date.now() };
    if (i >= 0) tarsSkills[i] = k;
    else tarsSkills.push(k);
    store.setJSON(TARS_SKILLS_KEY, tarsSkills);
  };
  const tarsAgent = new TarsAgent({
    or: openRouter,
    mode: () => tarsMode,
    tools: () => tarsTools,
    // (his tools by context — TA-04: an aircraft flown its own, on foot the world's, the photo mode the sky's; the others by more_tools)
    context: () => {
      const m = gameMode();
      return [
        ...(isAircraft(settings.vessel) ? (["aircraft"] as const) : []),
        ...(m === "foot" ? (["world"] as const) : []),
        ...(m === "photo" ? (["sky"] as const) : []),
      ];
    },
    memory: tarsMemory,
    personality: () => tarsPersonality(),
    lang: () => lang,
    flight: () => tarsNow(),
    say: (text) => voice.say({ text, speaker: "tars", priority: 2 }),
    onCall: (tool, args) => {
      tarsPanel.begin(tool, args);
      tarsPanel.setState("acting");
    },
    onAction: (result, ok, full, tool) => {
      tarsPanel.action(result, ok, full, tool);
      if (tarsBusy) tarsPanel.setState("thinking");
    },
    onBusy: (b) => {
      tarsBusy = b;
      tarsPanel.setState(b ? "thinking" : voice.queue.current?.speaker === "tars" ? "speaking" : "idle");
      tarsPanel.refresh();
    },
  });
  // what TARS shows (PLAN-TARS-AGENT A8): his cards over the view; the live ones redrawn a few times a second
  const tarsDisplay = new TarsDisplay();
  setInterval(() => tarsDisplay.count && tarsDisplay.update(performance.now()), 250);
  /** a plan he proposed, answered: accepted, he carries it out; refused, it is dropped */
  const tarsAnswer = (yes: boolean) => {
    const p = tarsAgent.pending;
    if (!p) return;
    tarsAgent.pending = null;
    tarsPanel.propose(null);
    if (yes) return tarsPanelAsk(TarsAgent.acceptance(p, lang), `✓ ${tr({ fr: "Plan accepté", en: "Plan accepted" })} : ${p.title}`);
    const text = tr({ fr: "Compris. Plan abandonné.", en: "Understood. Plan dropped." });
    tarsMemory.add({
      at: Date.now(),
      user: tr({ fr: `Je refuse le plan « ${p.title} ».`, en: `I refuse the plan "${p.title}".` }),
      tars: text,
    });
    tarsPanel.answer(text);
    voice.say({ text, speaker: "tars", priority: 2 });
  };
  // what TARS started — an autopilot, a plan — followed to its end, its live line on his console and
  // presence, its outcome said (PLAN-TARS-AGENT A7)
  let tarsFollow: { auto: string; at: number } | null = null;
  const tarsFollowStart = () => {
    const a = camera.pilot.auto;
    // (the same autopilot still flying: followed since it began)
    tarsFollow = a === "none" ? null : tarsFollow?.auto === a ? tarsFollow : { auto: a, at: performance.now() };
    if (tarsFollow) tarsPanel.setState("acting");
  };
  setInterval(() => {
    if (!tarsFollow || tarsBusy) return;
    const a = camera.pilot.auto;
    const st = tools.status();
    if (a !== "none") {
      const s = Math.round((performance.now() - tarsFollow.at) / 1000);
      tarsPanel.progress(
        `${AUTO_NAMES[a as Auto] ?? a} · ${st.soiName} · ${t(st.label)} · ${st.altKm < 100 ? st.altKm.toFixed(2) : Math.round(st.altKm).toLocaleString(numLocale())} km · ${Math.round(st.speed).toLocaleString(numLocale())} m/s · ${s} s`,
      );
      if (tarsPanel.currentState === "idle") tarsPanel.setState("acting");
      return;
    }
    // (done: what came of it, in a word)
    tarsFollow = null;
    tarsPanel.progress(null);
    const said = camera.docked
      ? tr({ fr: "Amarrés.", en: "Docked." })
      : camera.landed
        ? tr({ fr: `Posés. ${st.soiName}.`, en: `Down. ${st.soiName}.` })
        : st.status === "orbit" && st.orbit
          ? tr({
              fr: `En orbite autour de ${st.soiName} : ${Math.round(st.orbit.peKm)} par ${Math.round(st.orbit.apKm)} km.`,
              en: `In orbit about ${st.soiName}: ${Math.round(st.orbit.peKm)} by ${Math.round(st.orbit.apKm)} km.`,
            })
          : tr({ fr: "Autopilote terminé.", en: "Autopilot done." });
    if (tarsPanel.currentState === "acting") tarsPanel.setState("idle");
    // (online, his reflex says it in his own words — B1)
    if (tarsWakesOn() && tarsTriggers.match({ kind: "autopilot", to: "none" }).length) return;
    tarsPanel.answer(said);
    voice.say({ text: said, speaker: "tars", priority: 2 });
  }, 1000);
  // his wakings (B1): the game's changes heard each second, the rules they wake, his timed rules; each waking
  // one turn of his own initiative — when online, the wakings on, his budget not spent, no turn running
  const tarsWakesOn = () => online() && settings.tarsWake;
  // (one waking per event, every rule it woke in it; a waking left waiting more than 90 s let go: stale)
  const tarsWakeQueue: { rules: Trigger[]; e: GameEvent | null; at: number }[] = [];
  camera.character.contact = () => (settings.earthTerrain && renderer.earthScenery.supported ? renderer.earthScenery.contact : null);
  // (the same scenery for a tripod's stand: controller/rig.ts)
  setSceneryContact(() => camera.character.contact());
  // (the air's bending as the frame draws it, for the telescope's aim)
  setDrawnRefractivity(() => (settings.refraction ? renderer.refractivity(camera.viewSettings()) : 0));
  camera.character.terrainRevision = () => renderer.walkedStamp;
  camera.character.surface = (body, q) =>
    // (Edmunds: into its near sea as far as he stands; where none is drawn its water bears him, as before)
    body === "edmunds"
      ? !renderer.nearSea?.drawn ||
        renderer.nearSea.world.id !== "edmunds" ||
        renderer.wadeAt(q, body) ||
        renderer.strandSink(q, body) < 0.05
      : body !== "earth" || renderer.wadeAt(q) || renderer.earthLandAt(q);
  camera.character.sink = (q, body) => renderer.strandSink(q, body);
  camera.character.hullBounds = () => renderer.ship.hullBound(settings.vessel);
  camera.character.obstacles = (q, r) => renderer.characterRenderer.stoneBlocks(q, r);
  camera.character.onEvent = (to, detail) => tarsEvent({ kind: "character", to, detail });
  const tarsEvent = (e: GameEvent) => {
    const rules = tarsTriggers.match(e);
    if (!rules.length) return;
    tarsWakeQueue.push({ rules, e, at: performance.now() });
    tarsWakeQueue.splice(0, Math.max(0, tarsWakeQueue.length - 6));
  };
  let tarsSeen: {
    auto: string;
    entry: string;
    hub: string;
    alerts: Set<string>;
    soi: string;
    landed: boolean;
    docked: boolean;
    off: string;
    papi: string;
    eclipse: string;
    surface: string;
    scenery: string;
    grass: string;
  } | null = null;
  let tarsMapSeen: string | null = null;
  let tarsModeSeen: GameMode | null = null;
  let tarsRenderSeen = "";
  /** the last video ended with its file (not stopped): its end told as done */
  let tarsVideoDone = false;
  /** the last video Render › Video made (__bh.studio.rec reads it) */
  let lastVideoDone: import("./renderdialog").VideoDone | null = null;
  setInterval(() => {
    tarsCount();
    const mapKey = `${flightHud.mapView}:${flightHud.ground.localMap.zoom}`;
    if (tarsMapSeen !== null && mapKey !== tarsMapSeen) tarsEvent({ kind: "map", from: tarsMapSeen, to: mapKey });
    tarsMapSeen = mapKey;
    // (every mode: the mode's changes, a render's end — PLAN-MODES-AAA M2)
    const modeNow = gameMode();
    if (tarsModeSeen !== null && modeNow !== tarsModeSeen) tarsEvent({ kind: "mode", from: tarsModeSeen, to: modeNow });
    tarsModeSeen = modeNow;
    // (a video's frames are renders each: its end alone is told — "video" to "done" or "stopped")
    const renderNow = renderDialog.videoState() ? "video" : renderer.offlineActive ? (lastOffline?.done ? "done" : "running") : "";
    if (tarsRenderSeen === "running" && renderNow !== "running")
      tarsEvent({ kind: "render", from: "running", to: renderNow === "done" || lastOffline?.done ? "done" : "stopped" });
    else if (tarsRenderSeen === "video" && renderNow !== "video")
      tarsEvent({ kind: "render", from: "video", to: tarsVideoDone ? "done" : "stopped" });
    if (renderNow === "video") tarsVideoDone = false;
    tarsRenderSeen = renderNow;
    // (the flight's own, while one is flown)
    if (!camera.piloting) {
      // (his console's hub card cleared once the flight is left)
      if (tarsSeen) tarsPanel.follow(null);
      tarsSeen = null;
    } else {
      const st = tools.status();
      // (what he follows — B4: the hub's card mirrored on his console)
      const hub = camera.hubInfo?.() ?? null;
      tarsPanel.follow(
        hub
          ? {
              title: hub.title,
              step: hub.phase,
              progress: hub.bar,
              rows: hub.rows as [string, string, string?][],
              next: hub.next,
              callout: hub.say?.length ? hub.say.join(" · ") : null,
              verdict: hub.graph?.state ?? null,
              fix: hub.graph?.fix,
            }
          : null,
      );
      const now = {
        auto: camera.pilot.auto,
        entry: camera.entryRun?.phase ?? "",
        hub: hub?.phase ?? "",
        alerts: new Set(alarms.alerts.map((a) => `${a.level}:${a.id}`)),
        soi: st.soi,
        landed: camera.landed && !camera.rolling,
        docked: camera.docked,
        surface: `${renderer.earthSurface.stats().region ?? "none"}:${renderer.earthSurface.stats().status}`,
        grass: renderer.characterRenderer.stats().reason,
        scenery: `${renderer.earthScenery.stats().lat ?? "none"}:${renderer.earthScenery.stats().lon ?? "none"}:${renderer.earthScenery.stats().status}:${settings.earthSceneryShadows}`,
        // (the deviations: the hub's graph out of its corridor, the entry out of its own, the approach's PAPI all
        // white or all red on final)
        off: hub?.graph?.state === "off" ? `${hub.graph.kind}` : camera.entryRun?.inCorr === false ? "entry" : "",
        papi: (() => {
          const r = camera.runwayView?.();
          return r?.final && (r.papi === 0 || r.papi === 4) ? (r.papi === 0 ? "low" : "high") : "";
        })(),
        // (an eclipse at the camera's place: its phase — PLAN-CIEL C11)
        eclipse:
          // (the eclipse's phase alone: the layered refraction's report left out — 7.5 ms a second on kerr-mini, 14 Nov 2026)
          (camera as unknown as { skyInfo?: (o?: { layered?: boolean }) => { eclipse?: { phase: string } } | null })
            .skyInfo?.({ layered: false })
            ?.eclipse?.phase.replace("none", "") ?? "",
      };
      const was = tarsSeen;
      tarsSeen = now;
      if (was) {
        if (now.auto !== was.auto) tarsEvent({ kind: "autopilot", from: was.auto, to: now.auto });
        if (now.entry !== was.entry && now.entry) tarsEvent({ kind: "entry_phase", from: was.entry, to: now.entry });
        if (now.hub !== was.hub && now.hub) tarsEvent({ kind: "hub_step", from: was.hub, to: now.hub, detail: hub?.title });
        for (const a of now.alerts) if (!was.alerts.has(a)) tarsEvent({ kind: "alert", to: a.split(":")[0], detail: a.split(":")[1] });
        if (now.soi !== was.soi) tarsEvent({ kind: "soi", from: was.soi, to: now.soi });
        if (now.landed && !was.landed) tarsEvent({ kind: "landed", to: st.soi });
        if (now.docked && !was.docked) tarsEvent({ kind: "docked" });
        if (now.surface !== was.surface) tarsEvent({ kind: "surface", from: was.surface, to: now.surface });
        if (now.grass !== was.grass) tarsEvent({ kind: "grass", from: was.grass, to: now.grass });
        if (now.scenery !== was.scenery) tarsEvent({ kind: "scenery", from: was.scenery, to: now.scenery });
        if (now.off && now.off !== was.off) tarsEvent({ kind: "deviation", to: now.off, detail: hub?.graph?.fix ?? hub?.graph?.about });
        if (now.eclipse !== was.eclipse)
          tarsEvent({
            kind: "eclipse",
            from: was.eclipse || "none",
            to: now.eclipse || "end",
            detail: now.eclipse ? `an eclipse phase here: ${now.eclipse}` : `the eclipse here is over (${was.eclipse})`,
          });
        if (now.papi && now.papi !== was.papi)
          tarsEvent({
            kind: "deviation",
            to: "approach",
            detail: `PAPI ${now.papi === "low" ? "all red: too low" : "all white: too high"}`,
          });
      }
    }
    // (no waking while the game is out of view or held by a pause of its own — audit TA-06: a timed rule woke him, tab
    // forgotten, game paused, and spent with no player; a rule due meanwhile wakes him at the return)
    const held = document.hidden || !!document.querySelector(".pz-root:not(.live)");
    for (const r of held ? [] : tarsTriggers.due(sim.time * 4.925490947e-6 * settings.massSolar))
      if (!tarsWakeQueue.some((q) => q.rules.includes(r))) {
        // (fired as queued: not due again meanwhile)
        tarsTriggers.fired(r.id);
        tarsWakeQueue.push({ rules: [r], e: null, at: performance.now() });
      }
    while (tarsWakeQueue.length && performance.now() - tarsWakeQueue[0]!.at > 90_000) tarsWakeQueue.shift();
    tarsPanel.budget(
      tarsWakesOn() ? `${tarsBudget.lastHour().toFixed(3)} / ${settings.tarsBudget.toFixed(2)} $·h` : null,
      tarsBudget.why() === "budget",
    );
    if (held || !tarsWakeQueue.length || !tarsWakesOn() || tarsAgent.busy || !tarsBudget.canWake()) return;
    const { rules, e } = tarsWakeQueue.shift()!;
    if (e) for (const r of rules) tarsTriggers.fired(r.id);
    tarsBudget.woke();
    void tarsWakeTurn(rules, e);
  }, 1000);
  /** A turn of his own initiative: shown as such, said unless he chose silence ("—"). */
  async function tarsWakeTurn(rules: Trigger[], e: GameEvent | null) {
    const r = rules[0]!;
    const label = `⚡ ${rules.every((x) => x.reflex) ? tr({ fr: "Réflexe", en: "Reflex" }) : tr({ fr: "Réveil", en: "Waking" })} · ${e ? `${e.kind}${e.to ? ` → ${e.to}` : ""}` : r.on.kind}`;
    tarsPanel.exchange(wakeText(rules, e), label);
    // (a waking's few steps, the hour's budget looked at before each — this turn's spending counted: audit TA-06)
    const spent0 = openRouter.spent,
      hour0 = tarsBudget.lastHour();
    const a = await tarsAgent.ask(wakeText(rules, e), {
      wake: { left: () => settings.tarsBudget - hour0 - (openRouter.spent - spent0) },
    });
    if (!a || a.trim() === "—" || a.trim() === "-") return tarsPanel.answer("—");
    tarsPanel.answer(a);
    voice.say({ text: a, speaker: "tars", priority: 3, ttl: 30_000 });
    tarsFollowStart();
  }
  const tarsPanelAsk = (q: string, shown?: string) => void tarsAsk(q, shown);
  const tarsPanelHost: TarsPanelHost = {
    ask: (q) => tarsPanelAsk(q),
    // (his settings' tab: the settings panel's own values, set through it)
    settingsTab: {
      settings,
      set: (key, value) => panel.setValue(key, value),
      tryVoice: async (who) => {
        const text =
          who === "tars"
            ? tr({
                fr: "Ici TARS. Honnêteté à quatre-vingt-dix pour cent, Cooper.",
                en: "This is TARS. Honesty setting ninety percent, Cooper.",
              })
            : tr({ fr: "Ranger, ici Houston. Nous vous recevons cinq sur cinq.", en: "Ranger, Houston. We read you loud and clear." });
        voice.say({
          id: `try-${who}-${Date.now()}`,
          text,
          speaker: who === "tars" ? "tars" : "mission",
          priority: 1,
          radio: who === "radio",
        });
        return voiceNow(who);
      },
      voiceNow: (who) => voiceNow(who),
      mics: async () =>
        (await navigator.mediaDevices.enumerateDevices())
          .filter((d) => d.kind === "audioinput" && d.deviceId !== "default")
          .map((d) => ({ id: d.deviceId, label: d.label })),
      mic: () => store.get(MIC_KEY) ?? "",
      setMic: (id) => (id ? store.set(MIC_KEY, id) : store.remove(MIC_KEY)),
      testEar: (h) => earTest(h),
    },
    complete: (input) =>
      complete(input, {
        lang,
        models: AGENT_MODELS.map((m) => ({ id: m.id, name: m.name })),
        screens: SCREENS,
        bodies: tools.targets().map((id) => ({ id, name: (BODY_NAMES as Record<string, string>)[id] ?? id })),
        sites: SITES.map((x) => ({ name: x.name, body: x.body })),
        settings: SCHEMA.map((d) => ({ key: d.key, label: t(d.label) })),
        notes: tarsMemory.notes,
        skills: tarsSkills,
        game: tarsGameCtx(),
      }),
    mode: () => tarsMode,
    cycleMode: () => {
      tarsMode = MODES[(MODES.indexOf(tarsMode) + 1) % MODES.length]!;
      store.set(TARS_MODE_KEY, tarsMode);
    },
    link: () => ({
      hint: openRouterKey.hint(),
      online: settings.tarsOnline,
      spent: openRouter.spent,
      busy: tarsBusy,
      model: AGENT_MODELS.find((m) => m.id === settings.tarsModel)?.name ?? settings.tarsModel,
    }),
    connect: () =>
      void orConnect().then((k) => {
        tarsPanel.refresh(k ? t("Connected: TARS speaks through OpenRouter.") : t("Not connected."));
        if (k) voice.say({ text: t("Connected. I'm told I'll be smarter now. We'll see."), speaker: "tars", priority: 2 });
      }),
    paste: (k) => openRouterKey.set(k),
    disconnect: () => openRouterKey.clear(),
    memory: () => ({ turns: tarsMemory.turns.length, notes: tarsMemory.notes.length }),
    clearMemory: () => {
      tarsMemory.clear();
      tarsTriggers.clear();
    },
    wakes: () => ({
      rules: tarsTriggers.list().map((r) => ({
        id: r.id,
        kind: r.on.kind,
        to: r.on.to,
        minutes: r.on.minutes,
        prompt: r.prompt,
        enabled: r.enabled,
        reflex: r.reflex,
        fired: r.fired,
        firedAt: r.firedAt,
      })),
      on: settings.tarsWake,
      spent: tarsBudget.lastHour(),
      perHour: settings.tarsBudget,
      why: tarsBudget.why(),
    }),
    wakeToggle: (id, on) => void tarsTriggers.enable(id, on),
    wakeRemove: (id) => void tarsTriggers.remove(id),
    wakeAll: (on) => {
      settings.tarsWake = on;
      onSettingsChange(["tarsWake"]);
      refreshGui();
    },
    memoryContents: () => ({ notes: tarsMemory.notes, summary: tarsMemory.summary, turns: tarsMemory.turns }),
    forget: (note) => void tarsMemory.forget(note),
    stop: () => tarsAgent.stop(),
    talk: PushToTalk.supported ? () => (tarsTalk.listening ? tarsTalk.stop() : tarsTalk.start()) : null,
    talkKey: (e) => tarsKey(e),
  };
  const tarsPanel = new TarsPanel(tarsPanelHost);
  tarsSettingsChanged = () => tarsPanel.settingsChanged();
  // (the system's voices, listed by the browser late: the choice of TARS's filled with them — the language's first)
  const fillSystemVoices = () => {
    if (typeof speechSynthesis === "undefined") return;
    const list = speechSynthesis.getVoices().filter((v) => /^(fr|en)/i.test(v.lang));
    if (!list.length) return;
    const mine = (v: SpeechSynthesisVoice) => (v.lang.toLowerCase().startsWith(lang) ? 0 : 1);
    list.sort((a, b) => mine(a) - mine(b) || voiceScore(b, lang) - voiceScore(a, lang) || a.name.localeCompare(b.name));
    const def = SCHEMA_BY_KEY.get("tarsSystemVoice") as ChoiceDef | undefined;
    if (!def) return;
    def.options = [
      { value: "", label: "Automatic", hint: "The best for the language" },
      ...list.map((v) => ({ value: v.name, label: v.name, hint: v.lang })),
    ];
    tarsPanel.redrawSettings();
    panel.redraw();
  };
  if (typeof speechSynthesis !== "undefined") {
    fillSystemVoices();
    speechSynthesis.addEventListener?.("voiceschanged", fillSystemVoices);
  }
  // (his ear's way known early: the dev server's relay, said in his console)
  void probeRelay().then((r) => r && tarsPanel.refresh());
  /** A question to TARS (typed, or spoken): the agent online; offline the orders, else his written answers. */
  async function tarsAsk(q: string, shown?: string) {
    // (the words "stop": the turn running stopped, nothing else)
    if (tarsAgent.busy && TarsAgent.isStop(q)) {
      tarsAgent.stop();
      return;
    }
    // (a plan proposed: "yes" carries it out, "no" drops it — anything else is a new question)
    if (tarsAgent.pending && (TarsAgent.isYes(q) || TarsAgent.isNo(q))) return tarsAnswer(TarsAgent.isYes(q));
    // (a "/" command, or one of the pilot's skills — C1, C5)
    const cmd = parseCommand(q, tarsSkills);
    if (cmd) return tarsCommand(cmd, q);
    // (a game command: his tool run at once, no model — C6)
    const g = q.startsWith("/")
      ? gameCall(
          q,
          tarsTools,
          SITES.map((x) => x.name),
        )
      : null;
    if (g) return void tarsGameCommand(g, q);
    if (q.startsWith("/")) {
      tarsPanel.exchange(q);
      return tarsPanel.answer(tr({ fr: "Commande inconnue — /help les liste.", en: "Unknown command — /help lists them." }));
    }
    // (the @mentions made plain for him — C2; shown as typed)
    shown ??= q;
    q = unmention(q);
    if (!q.startsWith("[")) tarsLastAsked = q;
    tarsPanel.exchange(q, shown);
    const st = tarsNow();
    const r = tars.answer(q, st, tarsPersonality());
    // (his settings said aloud: his own, at once — not the model's to decide)
    if (r.set) {
      if (r.set.honesty !== undefined) settings.tarsHonesty = r.set.honesty;
      if (r.set.humour !== undefined) settings.tarsHumour = r.set.humour;
      onSettingsChange(["tarsHonesty", "tarsHumour"]);
      refreshGui();
      tarsPanel.exchange(q, shown);
      tarsPanel.answer(r.text);
      voice.say({ text: r.text, speaker: "tars", priority: 2 });
      return;
    }
    let text: string | null = null;
    let fromAgent = false;
    if (online()) {
      // (his sentences said as he writes them — audit TA-04 —; the rest once his answer is whole)
      const a = await tarsAgent.ask(q, { sentence: (s) => voice.say({ text: s, speaker: "tars", priority: 2 }) });
      fromAgent = a !== null;
      // ("": stopped — nothing to say; null: the model failed — the orders understood offline, his written line)
      if (a === "") return;
      text = a;
    }
    if (text === null) {
      // (offline: the common orders run by the same tools — PLAN-TARS-AGENT A4)
      const orders = parseOrders(q);
      if (orders.length) {
        const done = await runOrders(
          orders,
          tarsTools,
          (result, ok, full, tool) => tarsPanel.action(result, ok, full, tool),
          (tool, args) => tarsPanel.begin(tool, args),
        );
        text = orderReply(lang, done);
        tarsMemory.add({ at: Date.now(), user: q, tars: text, did: done.map((d) => `${d.tool} → ${d.ok ? "done" : d.error}`) });
      }
      // (why the model did not answer — its key, its credit, the network —: said, the offline answer kept — audit TA-05)
      const why = online() ? tarsAgent.failure : null;
      if (why) text = text ? `${text} (${why})` : why.charAt(0).toUpperCase() + why.slice(1);
    }
    refreshGui();
    tarsPanel.answer(text ?? r.text);
    const rest = fromAgent && text !== null ? tarsAgent.unspoken(text) : (text ?? r.text);
    if (rest) voice.say({ text: rest, speaker: "tars", priority: 2 });
    // (an autopilot he engaged, or a plan: followed to its end)
    tarsFollowStart();
  }
  // the game's "/" commands (C6: ai/game-commands.ts): their values, their run
  const tarsGameCtx = (): GameCtx => ({
    bodies: tools.targets().map((id) => {
      const name = (BODY_NAMES as Record<string, string>)[id] ?? id;
      return { value: name, hint: name === id ? undefined : id };
    }),
    sites: SITES.map((x) => ({ value: x.name, hint: x.body })),
    mounts: mountKeys().map((m) => ({ value: m, hint: MOUNTS[m].short })),
    screens: [...SCREENS],
    scenes: Object.keys(presets),
    saves: tools.saves().map((x) => x.name),
    settings: SCHEMA.map((d) => ({
      key: d.key,
      label: t(d.label),
      values: d.type === "choice" ? d.options.map((o) => String(o.value)) : d.type === "toggle" ? ["true", "false"] : undefined,
    })),
    sky: [...CONSTELLATIONS.map((c) => c.name), ...NAMED_STARS.map((x) => x.name)],
    keys: keyCatalog().map((k) => ({ value: k.id, hint: k.key })),
    tools: tarsTools,
  });
  const tarsGameCommand = async (g: { tool: string; args: Record<string, unknown> } | { error: string }, typed: string) => {
    tarsPanel.exchange(typed);
    if ("error" in g) return tarsPanel.answer(g.error);
    const tool = tarsTools.find((x) => x.name === g.tool);
    if (!tool) return tarsPanel.answer(g.tool);
    tarsPanel.begin(g.tool, g.args);
    const chk = checkArgs(tool, g.args);
    let a: Action;
    if (!chk.ok) a = { tool: g.tool, args: g.args, ok: false, result: chk.error };
    else
      try {
        a = { tool: g.tool, args: chk.args, ok: true, result: (await tool.run(chk.args, new AbortController().signal)) ?? "done" };
      } catch (e) {
        a = { tool: g.tool, args: chk.args, ok: false, result: e instanceof Error ? e.message : String(e) };
      }
    const short = resultShort(a);
    tarsPanel.action(short, a.ok, actionLine(a), a.tool);
    tarsPanel.answer(a.ok ? short || tr({ fr: "Fait.", en: "Done." }) : String(a.result));
    // (a reading: its result on a card)
    if (a.ok && READ_TOOLS.has(a.tool) && a.result && typeof a.result === "object") {
      const rows = (Array.isArray(a.result) ? a.result : Object.entries(a.result as object).map(([k, v]) => ({ k, v })))
        .slice(0, 16)
        .map((r: Record<string, unknown>) =>
          "k" in r
            ? { label: String(r.k), value: typeof r.v === "object" ? JSON.stringify(r.v) : String(r.v) }
            : {
                label: String(r.name ?? r.id ?? Object.values(r)[0]),
                value: Object.entries(r)
                  .filter(([k]) => k !== "name")
                  .map(([k, v]) => `${k} ${typeof v === "object" ? JSON.stringify(v) : v}`)
                  .join(" · "),
              },
        );
      tarsDisplay.show({ kind: "data", title: typed, rows });
    }
    refreshGui();
    tarsFollowStart();
  };
  // the "/" commands (C1, C5: ai/tars-commands.ts)
  let tarsLastAsked = "";
  const tarsCommand = (c: { name: string; arg: string; skill?: Skill }, typed: string) => {
    tarsPanel.exchange(typed);
    void runCommand(
      {
        lang: () => lang,
        settings,
        camera,
        tools,
        or: openRouter,
        memory: tarsMemory,
        agentTools: () => tarsTools,
        skills: tarsSkills,
        saveSkills: () => store.setJSON(TARS_SKILLS_KEY, tarsSkills),
        lastAsked: () => tarsLastAsked,
        mode: () => tarsMode,
        setMode: (m) => {
          tarsMode = m;
          store.set(TARS_MODE_KEY, m);
          tarsPanel.syncMode();
        },
        budget: tarsBudget,
        changed: (keys) => {
          onSettingsChange(keys);
          refreshGui();
        },
        say: (text) => tarsPanel.answer(text),
        card: (title, rows, note) => tarsDisplay.show({ kind: "data", title, rows, note }),
        ask: (q, shown) => tarsPanelAsk(q, shown),
        stop: () => tarsAgent.stop(),
        tab: (x) => tarsPanel.setTab(x),
        history: () => tarsPanel.drawHistory(),
        dock: () => tarsPanel.setLook({ dock: true } as never),
        connect: () => tarsPanelHost.connect(),
        pasteKey: (which) => tarsPanel.pasteMode(which),
        refresh: () => tarsPanel.refresh(),
      },
      c,
      typed,
    ).catch((e) => tarsPanel.answer(e instanceof Error ? e.message : String(e)));
  };
  // (his orb moves with the voices: listening, the microphone's level (Deepgram's ear; the browser's own gives
  // none); speaking, the robot's own measured on the voice bus; a system voice's unknown)
  let micLevel = 0;
  let micAt = -1e9;
  tarsPanel.levels(
    () => {
      if (tarsPanel.currentState === "listening") return performance.now() - micAt < 400 ? Math.min(1, micLevel * 2.2) : null;
      if (tarsPanel.currentState !== "speaking" || lang !== "en" || !settings.voice) return null;
      const db = sound.busLevels().voice ?? -Infinity;
      return Number.isFinite(db) ? Math.min(1, Math.max(0, (db + 52) / 36)) : 0;
    },
    () => settings.reduceMotion || matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  // his voices by Deepgram (Aura-2) and the microphone chosen for his ear (this browser's)
  const deepgramVoice = new DeepgramVoice();
  const MIC_KEY = "kerr.tars.mic";
  // speaking to TARS (PLAN-TARS-AGENT A5): his key held listens, released sends; a tap is his field
  // (the microphone's grant, followed: our ear may then open at the key's down)
  let micGranted = false;
  void navigator.permissions
    ?.query({ name: "microphone" as PermissionName })
    .then((p) => {
      micGranted = p.state === "granted";
      p.onchange = () => void (micGranted = p.state === "granted");
    })
    .catch(() => {});
  const tarsTalk = new PushToTalk(
    {
      lang: () => lang,
      hearing: (text) => tarsPanel.hearing(text),
      level: (v) => {
        micLevel = v;
        micAt = performance.now();
      },
      heard: (text) => {
        if (!text) return tarsPanel.refresh(t("Nothing heard."));
        tarsPanel.hearing("");
        tarsPanelAsk(text);
      },
      failed: (why, code) => (
        console.warn("[TARS microphone]", why, code, tarsTalk.trail.join(" · ")),
        tarsPanel.refresh(
          why === "denied"
            ? t("The microphone is not allowed (the browser's site settings).")
            : code === "unsupported"
              ? t("No speech recognition in this browser: paste a Deepgram key (/deepgram), or use Chrome or Safari.")
              : code === "deepgram-none"
                ? t("TARS's ear is set to Deepgram: paste a Deepgram key (/deepgram).")
                : code === "deepgram-key"
                  ? t("Deepgram refused the key (/deepgram to paste another).")
                  : why === "network"
                    ? t(
                        "This browser's speech recognition does not work (Arc, Brave, Opera): paste a Deepgram key (/deepgram), or use Chrome or Safari.",
                      )
                    : why === "none"
                      ? t("Nothing heard.")
                      : `${t("Speech recognition failed.")}${code ? ` (${code})` : ""}`,
        )
      ),
      state: (on) => {
        // (the pilot speaking: the rest lowered further, TARS's line being said cut — audit TA-13)
        sound.duck(on, "ear");
        if (on && voice.queue.current?.speaker === "tars") voice.cut();
        tarsPanel.listening(on);
        tarsPanel.setState(on ? "listening" : tarsBusy ? "thinking" : "idle");
      },
    },
    undefined,
    undefined,
    // (Deepgram's ear when it is within reach: a key pasted, or the dev server's relay)
    async () => {
      if (settings.tarsEar === "browser") return null;
      const target = await earTarget({ lang, model: settings.tarsEarModel, language: settings.tarsEarLang });
      if (!target && settings.tarsEar === "deepgram") throw new Error("deepgram-none");
      return target ? new DeepgramEar(target, store.get(MIC_KEY) ?? "") : null;
    },
    // (our ear opened at the key's down once the microphone is granted — no prompt on a tap —: the first words kept, audit TA-22)
    () => settings.tarsEar !== "browser" && micGranted,
  );
  /** his key (F6, or as bound) pressed: held, it listens; tapped, his field — or (the setting) pressed to start
   *  listening and again to end */
  function tarsKey(e: KeyboardEvent) {
    // (a controller's button — no key up to wait for —, or no recognition here: the field)
    if (!e.code || !PushToTalk.supported) return tarsPanel.toggle();
    if (e.repeat) return;
    if (settings.tarsTalkMode === "toggle") return void (tarsTalk.listening ? tarsTalk.stop() : tarsTalk.start());
    tarsTalk.down();
    const code = e.code;
    const up = (u: KeyboardEvent) => {
      if (u.code !== code) return;
      removeEventListener("keyup", up, true);
      if (tarsTalk.up()) tarsPanel.toggle();
    };
    addEventListener("keyup", up, true);
  }
  // (a phone's way back from OpenRouter's sign-in: the code in the fragment)
  void finishFromFragment().then((k) => k && panel.toast(t("Connected: TARS speaks through OpenRouter.")));
  const voice = new Speech({
    lang: () => lang,
    // (the mixer's word — audio/mixer.ts —: the browser's voices pass through no audio graph, they follow it all the same)
    volume: () => sound.outsideVoice(),
    // (a test's page — ?e2e= —: silent, its lines timed and subtitled as without voices: a suite on a machine
    // with speakers does not talk through it; the sound off: the subtitles alone too)
    enabled: () => settings.voice && sound.outsideVoice() > 0 && !/[?&]e2e=/.test(location.search),
    onStart: (l) => {
      // (his words already on his console when it is open: not subtitled twice)
      subtitles.show(l, settings.subtitles && !(l.speaker === "tars" && tarsPanel.open));
      if (l.speaker === "tars") tarsPanel.setState("speaking");
      if (l.radio) sound.radio(true);
      // (a line said heard over the engines: they, the ambience and the music lowered under it — audit TA-13; the voices
      // off — subtitles alone —: nothing to hear over them)
      if (settings.voice) sound.duck(true, "voice");
    },
    onEnd: (l) => {
      subtitles.end(l);
      if (l.speaker === "tars" && tarsPanel.currentState === "speaking")
        tarsPanel.setState(tarsBusy ? "thinking" : tarsFollow ? "acting" : "idle");
      if (l.radio) sound.radio(false);
      sound.duck(false, "voice");
    },
    // (the game's own voices, played by its audio: Deepgram's Aura-2 — TARS's through his grit, the radio's
    // through its band —, or TARS's robot in English — PLAN-TARS T5a; null: the system's speaks it)
    robot: (l) => ownVoice(l),
    stopRobot: () => sound.stopRobot(),
    // (TARS's system voice as chosen, its pace and pitch)
    systemVoice: (l) =>
      l.speaker === "tars"
        ? { name: settings.tarsSystemVoice || undefined, rate: settings.tarsVoiceRate, pitch: settings.tarsVoicePitch }
        : roleSystemVoice(l.speaker, l.lang ?? lang, l.voiceKey),
  });
  const leftBehind = new LeftBehind(voice, alarms);
  // (the sound off, its volume or the voices' at 0: the line being said stops, its subtitle stays its reading time)
  sound.onMuted = () => voice.cut();
  // (the onboard computer's own sound — its Linux's /dev/dsp —: the flight computer's channel, muted with the rest)
  obc.audioOut = () => (settings.sound ? sound.input("beeps") : null);
  /** the radio's roles' system voices (I4): another of the language's voices for each, when there are several — its natural ones, never
   *  a novelty one (radioVoices: the airliners' crews in English were said by macOS's « Bubbles », Sam 4 Dec 2026); a crew (`key`: its
   *  airliner) the same voice for all its lines */
  function roleSystemVoice(sp: string, want: "fr" | "en" = lang, key?: string): { name?: string } | null {
    const k = ["wingman", "awacs", "mother", "lso", "tanker", "pilot", "launch"].indexOf(sp);
    if (k < 0 || typeof speechSynthesis === "undefined") return null;
    const vs = radioVoices(speechSynthesis.getVoices(), want);
    return vs.length > 1 ? { name: vs[(key ? voiceHash(key) : k + 1) % vs.length]!.name } : null;
  }
  /** what speaks a line, of the game's own (null: the system's): Deepgram when chosen and within reach, the robot (English) */
  function ownVoice(l: import("./audio/voice").VoiceLine): Promise<void> | null {
    // (nothing to hear: no voice made, none asked of Deepgram — the line lasts its reading time)
    if (!settings.voice || sound.outsideVoice() === 0) return null;
    const inside = settings.shipMount === "cockpit" || settings.shipMount === "cabin";
    // (an e2e page never reaches Deepgram — no network, no key —: its robot voice speaks, as a player's offline)
    const reach = earState().by !== "browser" && !/[?&]e2e=/.test(location.search);
    if (l.speaker === "tars") {
      const e = settings.tarsVoiceEngine;
      if (e === "deepgram" || (e === "auto" && reach))
        return deepgramSay(l.text, lang === "fr" ? settings.tarsVoiceFr : settings.tarsVoiceEn, inside, settings.tarsVoiceEffect, () =>
          lang === "en" ? sound.playRobot(synthesize(phonemes(l.text)), 22050, inside) : null,
        );
      if ((e === "robot" || e === "auto") && lang === "en") return sound.playRobot(synthesize(phonemes(l.text)), 22050, inside);
      return null;
    }
    if (l.speaker === "mission" || l.speaker === "tower") {
      const e = settings.radioVoiceEngine;
      // (the line's own language — the airport's radio in French or English —, else the interface's)
      const L = l.lang ?? lang;
      if (e === "deepgram" || (e === "auto" && reach))
        return deepgramSay(l.text, L === "fr" ? settings.radioVoiceFr : settings.radioVoiceEn, false, "radio", () => null);
    }
    // (the airliners' crews on the airport's frequency: Aura's voices, one per airliner, like the tower's)
    if (l.speaker === "pilot" && l.voiceKey) {
      const e = settings.radioVoiceEngine;
      const pool = CREW_VOICES[l.lang ?? lang];
      if (e === "deepgram" || (e === "auto" && reach))
        return deepgramSay(l.text, pool[voiceHash(l.voiceKey) % pool.length]!, false, "radio", () => null);
    }
    // (the radio's roles — I4 —: a voice of their own each)
    if (l.speaker in ROLE_VOICE) {
      const e = settings.radioVoiceEngine;
      const V = ROLE_VOICE[l.speaker as keyof typeof ROLE_VOICE];
      if (e === "deepgram" || (e === "auto" && reach)) return deepgramSay(l.text, V[lang], false, "radio", () => null);
    }
    return null;
  }
  /** a line said by a Deepgram voice (its sound asked, then played by the game's audio); out of reach or
   *  refused: the fallback's, else said silently (its subtitle) */
  /** What speaks his lines now (or the radio's), in words — the settings' tab. */
  function voiceNow(who: "tars" | "radio"): string {
    const reach = earState().by !== "browser";
    const aura = (id: string) => AURA_VOICES.find((v) => v.id === id)?.name ?? id;
    if (who === "radio") {
      const e = settings.radioVoiceEngine;
      return e === "deepgram" || (e === "auto" && reach)
        ? tf("Deepgram · {0} · radio", aura(lang === "fr" ? settings.radioVoiceFr : settings.radioVoiceEn))
        : t("The system's voice, by radio");
    }
    const e = settings.tarsVoiceEngine;
    if (e === "deepgram" || (e === "auto" && reach)) {
      const fx = { robot: t("Robot"), clean: t("Clean"), radio: t("Radio") }[settings.tarsVoiceEffect];
      return reach
        ? tf("Deepgram · {0} · {1}", aura(lang === "fr" ? settings.tarsVoiceFr : settings.tarsVoiceEn), fx)
        : t("Deepgram is out of reach: paste a key below");
    }
    if ((e === "robot" || e === "auto") && lang === "en") return t("The game's robot");
    const sys = typeof speechSynthesis !== "undefined" ? speechSynthesis.getVoices() : [];
    const name = settings.tarsSystemVoice || [...sys].sort((a, b) => voiceScore(b, lang) - voiceScore(a, lang))[0]?.name || "—";
    return tf("System voice · {0}", name);
  }
  /** His ear tried (the settings' tab): Deepgram's, the level and the words as they come, 6 s at most. */
  function earTest(h: { level(v: number): void; words(text: string): void; done(note: string): void }): () => void {
    let ear: DeepgramEar | null = null;
    let finals = "",
      over = false;
    const finish = (note: string) => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      void ear?.end().then(() => h.done(note || (finals ? "" : t("Nothing heard."))));
      if (!ear) h.done(note);
    };
    const timer = setTimeout(() => finish(""), 6000);
    void (async () => {
      const target =
        settings.tarsEar === "browser" ? null : await earTarget({ lang, model: settings.tarsEarModel, language: settings.tarsEarLang });
      if (over) return;
      if (!target) return finish(t("The test listens through Deepgram: paste a key (or hold F6 to try the browser's ear)."));
      ear = new DeepgramEar(target, store.get(MIC_KEY) ?? "");
      await ear.start({
        level: h.level,
        interim: (x) => h.words(`${finals}${x}`.trim()),
        final: (x) => {
          finals += `${x} `;
          h.words(finals.trim());
        },
        error: (code) =>
          finish(
            code === "not-allowed" ? t("The microphone is not allowed (the browser's site settings).") : tf("The ear failed ({0}).", code),
          ),
      });
    })();
    return () => finish("");
  }
  async function deepgramSay(
    text: string,
    model: string,
    inside: boolean,
    effect: "robot" | "clean" | "radio",
    fallback: () => Promise<void> | null,
  ): Promise<void> {
    // (played as its sound comes: the first words ≈ 0.8 s after asking, not after the whole line — up to 6.8 s; audit TA-22)
    const st = sound.playStream(VOICE_RATE, inside, effect);
    let any = false;
    const pcm = await deepgramVoice.synth(
      text,
      model,
      st
        ? (part) => {
            any = true;
            st.push(part);
          }
        : undefined,
    );
    if (st) {
      st.end();
      if (any) return st.done;
    }
    if (!pcm) return (await fallback()) ?? undefined;
    return (await sound.playRobot(pcm, VOICE_RATE, inside, effect)) ?? undefined;
  }
  const scenes = new SceneGallery({
    names: Object.keys(presets),
    apply: (name) => panel.applyScene(name),
    current: () => currentScene,
    // (B3, Sam's D36: the scenes shown compiled ahead while the gallery is open — the most likely first, as many as a calibration)
    ahead: (names) => void renderer.menuAhead(renderer.sceneKeysAhead(names).slice(0, CALIBRATION_MAX)),
    aheadStop: () => void renderer.menuAheadStop(),
  });
  panel.holdToasts = splash.gone.then(() => void (panel.holdToasts = null));
  const refreshGui = () => {
    panel.refresh();
    syncButtons();
  };

  /**
   * A scene's look turned onto a body as the camera sees it (its mount and the aberration whatever they
   * are): a few frames of correction — the body's bearing and elevation in the image taken off the look
   * — then the scene's offset [yaw, pitch]° added (the ship keeps its attitude).
   */
  // (the aims under way: a newer aim, a view chosen — setMount — or a craft placed — placeShip — makes them stale; 12 Nov 2026: a
  // scene's aim, a frame late, turned the free flight's cockpit straight down onto the seat after the title had set it ahead)
  let aimGen = 0;
  async function aimAt(id: string | null, off: [number, number]) {
    const gen = ++aimGen;
    const deg = 180 / Math.PI;
    const dot = (a: number[], b: number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
    const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)));
    await frame();
    if (gen !== aimGen) return;
    // (the camera's frame and the body's place are computed, not rendered: no frame to wait for)
    for (let i = 0; id && i < 12; i++) {
      const cam = cameraFrame(settings);
      const L = bodyLook(settings, cam, id as Body, sim.time).look;
      const b = Math.atan2(dot(L, cam.right), dot(L, cam.fwd)) * deg;
      const e = Math.asin(Math.max(-1, Math.min(1, dot(L, cam.up)))) * deg;
      camera.setLook(settings.shipLookYaw + b, settings.shipLookPitch + e);
      if (Math.abs(b) < 0.005 && Math.abs(e) < 0.005) break;
    }
    camera.setLook(settings.shipLookYaw + off[0], settings.shipLookPitch + off[1]);
  }

  /**
   * The Moon's and the Sun's discs in the image this frame (renderer.skyDiscs — TERRE-UNREAL U8: drawn at one ray a pixel over
   * the raster's sky, not by its sparse rays): their centres [ndc] and radii [ndc of the height], from the ephemerides with
   * the light's time and the refraction (targeting.ts bodyDisc), in front of the camera; none off our side (from an orbit, another
   * world: drawn so while the sky's rays are a block apart — renderer.dispatchTrace).
   */
  // (the worlds near enough to hide a disc — two degrees across and more —, looked for 4 times a second: 27 of them, 0.35 ms)
  let hiders: { id: Body; gas: boolean }[] = [];
  let hidersAt = 0;
  function skyDiscsNow(): { x: number; y: number; r: number; moon: boolean }[] {
    const view = camera.viewSettings();
    const cam = cameraFrame(view);
    const tanH = Math.tan((view.fov * Math.PI) / 360);
    const aspect = canvas.width / Math.max(canvas.height, 1);
    const dot = (a: number[], b: number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
    const out: { x: number; y: number; r: number; moon: boolean }[] = [];
    const moon = bodyDisc(view, cam, "moon", sim.time),
      sun = bodyDisc(view, cam, "sun", sim.time);
    // (the Moon near the Sun's disc — an eclipse, from its first contact's approach —: the Sun's rectangle out to 4 of its
    // radii, its corona there at one ray a pixel; beyond, faint, the sky's)
    const eclipse = !!moon && !!sun && Math.acos(Math.min(1, dot(moon.look, sun.look))) < 1.5 * (moon.radius + sun.radius);
    const now = performance.now();
    if (now - hidersAt > 250) {
      hidersAt = now;
      hiders = SOLAR_BODIES.filter((b) => b.id !== "sun" && (bodyDisc(view, cam, b.id as Body, sim.time)?.radius ?? 0) > 0.017).map(
        (b) => ({
          id: b.id as Body,
          gas: b.surface === "gas",
        }),
      );
    }
    const worlds = hiders.map((w) => ({ ...w, disc: bodyDisc(view, cam, w.id, sim.time) }));
    for (const [id, d] of [
      ["moon", moon],
      ["sun", sun],
    ] as const) {
      if (!d) continue;
      // (behind the world by the camera: nothing of it to draw)
      if (worlds.some((w) => w.id !== id && w.disc && discBehind(d, w.disc, w.gas))) continue;
      const f = dot(d.look, cam.fwd);
      if (f <= 0.05) continue;
      out.push({
        x: dot(d.look, cam.right) / f / (tanH * aspect),
        y: dot(d.look, cam.up) / f / tanH,
        r: (Math.tan(d.radius) / tanH / f) * (id === "sun" && eclipse ? 4 : 1),
        moon: id === "moon",
      });
    }
    return out;
  }

  /**
   * The worlds with measured heights the view looks at (renderer.looked — PLAN-REFRACTION-HORIZONS H1b: the relief alone of the
   * one looked at from afar, the Moon at the telescope): each its maps' name, its distance in its radii, its disc in the image,
   * or within half a field of it. From the view's own pose (bodyDisc: the light's time, the refraction), 4 times a second.
   */
  let lookedAt = 0;
  let lookedList: { map: MapName; dN: number; inView: boolean; nearView: boolean }[] = [];
  function lookedBodiesNow() {
    const now = performance.now();
    if (now - lookedAt < 250) return lookedList;
    lookedAt = now;
    const view = camera.viewSettings();
    const cam = cameraFrame(view);
    const tanH = Math.tan((view.fov * Math.PI) / 360);
    const aspect = canvas.width / Math.max(canvas.height, 1);
    const half = Math.atan(tanH * Math.hypot(1, aspect));
    const out: typeof lookedList = [];
    for (const b of SOLAR_BODIES) {
      if (!b.map || !reliefOnly(b.map as MapName)) continue;
      const d = bodyDisc(view, cam, b.id as Body, sim.time);
      if (!d) continue;
      const off = Math.acos(Math.max(-1, Math.min(1, d.look[0] * cam.fwd[0] + d.look[1] * cam.fwd[1] + d.look[2] * cam.fwd[2])));
      out.push({
        map: b.map as MapName,
        dN: 1 / Math.max(Math.sin(d.radius), 1e-12),
        inView: off < half + d.radius,
        nearView: off < 1.5 * half + d.radius,
      });
    }
    lookedList = out;
    return out;
  }

  /**
   * The catalogue's ICRS directions to the camera's axes this frame (renderer.starMatrix — trace.wgsl shadeStars, TERRE-UNREAL
   * U8): three columns — right, up, forward of each ICRS axis — from the home frame's J2000 ecliptic (realSky's obliquity)
   * through ourLook (the mouth's frame, the aberration); none off the raster's Earth or off our side.
   */
  function starMatrixNow(): Float32Array<ArrayBuffer> | null {
    if (!renderer.rasterPrimaryNow) return null;
    const view = camera.viewSettings();
    const cam = cameraFrame(view);
    if (!onOurSide(view, cam)) return null;
    const dot = (a: number[], b: number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
    // (ICRS → J2000 ecliptic: the rows of realSky's RX, RY, RZ — the obliquity ε = 84 381.448″)
    const rows: [number, number, number][] = [
      [1, 0, 0],
      [0, 0.91748206, -0.39777716],
      [0, 0.39777716, 0.91748206],
    ];
    const m = new Float32Array(12);
    rows.forEach((d, j) => {
      const L = ourLook(view, cam, d);
      const l = Math.hypot(...L) || 1;
      m.set([dot(L, cam.right) / l, dot(L, cam.up) / l, dot(L, cam.fwd) / l, 0], 4 * j);
    });
    return m;
  }

  // (a preset exposed for our side — sunlit Saturn, ~21 EV above the disk — does not pass its exposure on)
  let exposedForOurSide = false;
  /** the docking's own cameras, or the aft station (controller/rdvcine.ts) */
  const dockFilmKey = () => {
    panel.toast(dockFilm(camera));
    refreshGui();
  };
  /** the optical alignment sight: the eye behind it; there already: put out */
  const sightKey = (at: SightMount) => {
    panel.toast(sightLook(camera, sighting(camera) && camera.arm.sight.mount === at ? "off" : at));
    refreshGui();
  };
  /** our craft held while another player is followed (the room's session, made below) */
  let toolsHeld: GameContext["held"];
  function applyPreset(name: string) {
    // (SOHO's scene is its visit: the game set aside, the visit begun — soho/api.ts —; its own host asks the scene itself)
    if (name === SOHO_SCENE && !sohoEntering) {
      void sohoTour.start().then((why) => why && panel.toast(why));
      return;
    }
    // (another player followed: the scene is our own flight's)
    toolsHeld?.back();
    currentScene = presets[name] && name !== GAME_WORLD ? name : null;
    if (camera.spectating) setSpectator(false);
    // (a craft lost before it: over with, its screen too — it stayed over the view, « CRAFT LOST » on a planet looked at)
    if (ownLoss.placed()) camera.airFlight.failure = null;
    renderer.resetTemporal(); // (another scene: no history carried into it)
    const { time, mission: withMission, pose, issDistance, issOffset, issDay, fall, ...preset } = presets[name] ?? {};
    const kept = exposedForOurSide ? KEEP_ON_PRESET.filter((k) => k !== "exposure" && k !== "bgIntensity") : KEEP_ON_PRESET;
    const keep = Object.fromEntries(kept.map((k) => [k, settings[k]]));
    exposedForOurSide = pose !== undefined;
    // (a scene is a cut: its view placed as it is, not turned to from the one before, by its own world)
    camera.sceneCut();
    mission.stop();
    // (a scene without the ship: the view is placed, not falling)
    if (!(preset.ship ?? settings.ship) && (camera.piloting || camera.gravity)) camera.setPilot(false);
    Object.assign(settings, defaultSettings(), keep, preset);
    // (a scene looked at says how its camera is held: held so, the last one's turn and fall ended)
    if (!settings.ship && settings.rotation !== "orbit") camera.setRotation(settings.rotation);
    // (the craft the scene flies: its attach points — fleetStart below places the others)
    fleet.active = settings.vessel;
    camera.craftMounts(settings.vessel);
    camera.settleMount();
    camera.newFlight();
    // (the last scene's voices let go, its callouts armed again)
    voice.stop();
    callouts.reset();
    capcom.reset();
    score.reset();
    music.stop();
    lastGrade = null;
    camera.setOurLanded(null);
    // (a scene on one of Gargantua's worlds' ground: the craft set down there, at rest on it — as placeAt does —, not left
    // to the flight to find from the pose: a few hundredths of a second off at a third of light's speed, it met Miller's sea
    // at 346 m/s, or broke up — PLAN-PLANETES-AAA P3)
    let landedAt: { body: string; xi: [number, number, number] } | null = null;
    if (typeof pose === "object" && universeOf(pose.body ?? "earth") === "gargantua" && pose.at) {
      // Specific site on one of Gargantua's worlds (e.g. Brand's Camp, Canyon Oasis, Turquoise Coast — free camera or craft)
      const altM = pose.altKm !== undefined ? pose.altKm * 1000 : (pose.standM ?? 35);
      const p = theirSitePose(
        pose.body!,
        pose.at[0],
        pose.at[1],
        altM,
        pose.heading ?? 0,
        time ?? sim.time,
        settings.spin,
        settings.massSolar,
      );
      landedAt = p.localLanded ?? null;
      settings.shipLookYaw = settings.shipLookPitch = 0;
      setHolePose(settings, p.X, p.fwd, p.up, p.vel);
      settings.motion = "geodesic";
      if (!settings.ship && settings.rotation !== "tripod") {
        settings.rotation = "tripod";
        camera.setRotation("tripod");
      }
      void aimAt(null, pose.off ?? [0, 0]);
    } else if (typeof pose === "object" && universeOf(pose.body ?? "earth") === "gargantua" && pose.altKm === undefined) {
      // on the ground of one of Gargantua's worlds, Gargantua above the horizon: the nose level towards
      // it, the look raised to it (as the map has it: its light bent, the ship's speed, move it on the sky)
      const el = pose.holeEl ?? 20;
      const p = theirGroundPose(pose.body!, el, pose.holeAz ?? 0, time ?? sim.time, settings.spin, settings.massSolar);
      landedAt = p.localLanded ?? null;
      settings.shipLookYaw = settings.shipLookPitch = 0;
      setHolePose(settings, p.X, p.fwd, p.up, p.vel);
      settings.motion = "geodesic";
      const off = pose.off ?? [0, 0];
      void aimAt(null, [off[0], off[1] + el]);
    } else if (typeof pose === "object" && universeOf(pose.body ?? "earth") === "gargantua") {
      // a view of one of Gargantua's worlds: on an orbit about it, looking straight down, the way it
      // goes at the top of the image, then the look turned off it
      const at = { body: pose.body!, altKm: pose.altKm, nu: pose.nu, inc: pose.inc };
      settings.shipLookYaw = settings.shipLookPitch = 0;
      const off = pose.off ?? [0, 0];
      // (the ship flown, low in a world's air: in level flight there — an orbit's speed in the air broke
      // it up at once —, the look turned to the same view: off the nadir by the tilt, then by off)
      const fly = settings.ship ? theirFlightPose(at, time ?? sim.time, settings.spin, settings.massSolar) : null;
      if (fly) {
        setHolePose(settings, fly.X, fly.fwd, fly.up, fly.vel);
        settings.motion = "geodesic";
        void aimAt(null, [off[0], off[1] + (pose.tilt ?? 0) - 90]);
      } else {
        const p = theirOrbitPose(at, time ?? sim.time, settings.spin, settings.massSolar);
        const [fwd, up] = tiltAway([-p.up[0], -p.up[1], -p.up[2]], p.fwd, pose.tilt ?? 0);
        setHolePose(settings, p.X, fwd, up, p.vel);
        settings.motion = "geodesic";
        void aimAt(null, [off[0], off[1] + (pose.tilt ?? 0)]);
      }
    } else if (typeof pose === "object") {
      // a view of one of our bodies: placed, the look turned towards a body
      // (the camera placed along the ship's axes — the ship's attitude is the camera's less the look —
      // then the look turned)
      const v = bodyView(time ?? sim.time, pose);
      settings.shipLookYaw = settings.shipLookPitch = 0;
      setHomePose(settings, v.X, v.fwd, v.up, v.vel);
      settings.motion = "geodesic";
      camera.setOurLanded(v.landed ?? null);
      // (on the ground without the ship: the camera on its tripod there — the rotation a scene keeps,
      // "around" by default, circled the target: the Sun, the Earth left behind at 30 km/s)
      if (v.landed && !settings.ship && settings.rotation !== "tripod") {
        settings.rotation = "tripod";
        camera.setRotation("tripod");
      }
      // (the tripod raised over the roofs, as the scene asks: the rig holds it that high over the ground)
      camera.viewController().rig.standH = v.landed && !settings.ship ? pose.standM : undefined;
      // (and on the ground place the scene gives — not where the camera will have drifted to by the tripod's first frame)
      camera.viewController().rig.pin = v.landed && !settings.ship ? { body: v.landed.body, q: [...v.landed.q] as Vec3, steps: 30 } : null;
      // (and fixed there now: a still page — frozen, a test's — steps no rig before its view is drawn, the camera's drift kept)
      if (v.landed && !settings.ship) camera.viewController().rig.fixed = [...v.landed.q] as Vec3;
      void aimAt(pose.look ?? null, pose.off ?? [0, 0]);
    } else if (pose && pose !== "enduranceHole") {
      // (the station: at the real time now, unless the scene has its own)
      const now = pose === "iss" || pose === "fleet" || pose === "fleetSpin";
      const real = now ? gameTimeOf(dateNow()) : sim.time;
      const t = time ?? (issDay && pose === "iss" ? issMorning(real) : real);
      if (now && time === undefined) sim.setTime(t);
      const d =
        pose === "earthGround" || pose === "launchPad"
          ? earthGround(t)
          : pose === "iss"
            ? (issStart(t, issDistance, issOffset, VESSELS[settings.vessel].ports[0]) ?? earthStart(t, 400))
            : pose === "hubble"
              ? earthStart(t, 560, false, -1.3)
              : pose === "earth" || pose === "earthMoon" || pose === "fleet" || pose === "fleetSpin"
                ? earthStart(t, 400, pose === "earthMoon")
                : saturnDeparture(t);
      setHomePose(settings, d.X, d.fwd, d.up, d.vel);
      settings.motion = "geodesic";
      camera.setOurLanded(pose === "earthGround" ? (d as ReturnType<typeof earthGround>).landed : null);
    }
    if (time !== undefined) sim.setTime(time);
    camera.setCinematic(null);
    camera.sync();
    // (a scene that falls — Apollo 11's Earthrise —: the camera alone in free fall from its pose, on the orbit it gives; the
    // view « fall » of the camera panel, the same command)
    if (fall && !settings.ship) camera.setGravity(true);
    if (settings.ship) camera.setPilot(true); // the Ranger starts afresh (on a circular orbit near the hole)
    if (settings.ship && landedAt) {
      const F = planetFrame(landedAt.body, sim.time, settings.spin, settings.massSolar);
      camera.local = { F, L: { xi: [...landedAt.xi], w: [0, 0, 0], landed: true }, key: camera.poseKeyNow() };
      camera.landed = true;
      camera.gearDown = true;
    }
    // the fleet near the Earth (fleet.ts): the Endurance 800 km up, the Lander 500 km up; the craft flown
    // where the scene puts it — or, "fleet", where the fleet's start has it
    camera.craftMounts(settings.vessel);
    const starts = pose === "fleetSpin" ? fleetSpinStart(sim.time) : fleetStart(sim.time, settings.vessel);
    if ((pose === "fleet" || pose === "fleetSpin") && settings.ship && isSpacecraft(settings.vessel))
      camera.flyFrom(starts[settings.vessel]);
    // (the Shuttle begun in orbit: its payload bay open, as its crew opens it within two hours of the launch)
    if ((pose === "fleet" || pose === "iss" || pose === "hubble") && settings.vessel === "shuttle") camera.shuttleBay = true;
    // (by the station, by Hubble: its attitude held on the orbit, as theirs)
    if ((pose === "iss" || pose === "hubble") && settings.vessel === "shuttle") camera.shuttleProp.dap.lvlh = true;
    // (by Gargantua, the Ranger beside the Endurance: 150 m off its fore port — controller/holeendurance.ts)
    if (pose === "enduranceHole" && settings.ship) {
      camera.placeByHoleEndurance(150, sim.time);
      // (again two frames on, on the view's clock: the scene's first frames settle the flight's clock — a few
      // hundredths of a second off it are thousands of km at a quarter of light's speed)
      requestAnimationFrame(() => requestAnimationFrame(() => camera.placeByHoleEndurance(150)));
      const rpm = 60 / (settings.enduranceSpin * M_SECONDS);
      panel.toast(
        rpm > 0.5
          ? tf("The Endurance tumbles at {0} rpm: match its turn about its hub's axis, then dock (B: auto-dock)", rpm.toFixed(0))
          : t("By Gargantua, 150 m off the Endurance's fore port: dock to it — its ports on the HUD's docking panel"),
      );
    }
    // (the Shuttle's stack on its launch pad — controller/launchpad.ts —, its crew's arm and its vent hood against it: seen from outside)
    if (pose === "launchPad" && settings.ship) {
      const said = camera.padPlace("lc39a");
      if (!camera.pads.on) panel.toast(said);
    }
    if ((pose === "iss" || pose === "hubble") && settings.ship) {
      // (the station's start gives the ship's own axes — its nose to the port's axis — not the view's:
      // the camera then where its mount is)
      const p = repPose(settings);
      camera.placeShipRep(p.l, p.n, p.vel, p.fwd, p.up);
    }
    // (Hubble let go over the bay, a little ahead and aside: the ship brought under it, then the arm)
    if (pose === "hubble" && settings.vessel === "shuttle") camera.armFit("free", [1.5, 20, -3]);

    if (withMission) mission.start();
    if (name === "game:artemis") {
      panel.toast(
        t("Artemis II · 400 km above the Earth, the Moon targeted. O: the planner → Free return → PLAN → EXECUTE (map M: the path)"),
      );
    }
    if (pose === "fleetSpin") {
      panel.toast(
        t(
          "The Endurance tumbles at 3 rpm, 300 km up: match its turn and dock to its hub (B: auto-dock) · then stop the turn (SAS) · then fly the Endurance ([ ]) up to a 400 km orbit",
        ),
      );
    }
    if (name === "game:interstellar") {
      panel.toast(
        t(
          "2067 · Kennedy Space Center. U: take off to orbit · then Saturn — the wormhole waits 0.7 AU behind it (map M, a click: target · 0: approach)",
        ),
      );
    }
    // (the scene's own start: the time panel's "start of the scene")
    sceneStart = sim.time;
    refreshGui();
    touch();
    touchDisplay();
    scheduleUrlSave();
  }

  // -------------------------------------------------------------------- toolbar & keys
  const toggleUi = () => {
    // (hidden: nothing on screen says how to come back — a word, before it goes)
    if (!document.body.classList.contains("hide-ui")) panel.toast(t("⇧H: the interface back"));
    document.body.classList.toggle("hide-ui");
  };
  const fullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());
  const toggle = (key: "animate" | "shadowGuide" | "jet" | "cinematic" | "ship") => {
    settings[key] = !settings[key];
    refreshGui();
    if (key !== "shadowGuide") touch();
    syncButtons();
    scheduleUrlSave();
  };
  const actions: Record<string, () => void> = {
    "btn-tools": () => DEV_TOOLS && toolsWin.toggle(),
    "btn-scenes": () => scenes.toggle(),
    "btn-sound": () => toggleSound(),
    "btn-music": () => musicPanel.toggle(),
    "btn-mixer": () => soundPanel.toggle(),
    "btn-camera": () => {
      camPanel!.toggle();
      syncCameraButton();
    },
    "btn-guide": () => toggle("shadowGuide"),
    "btn-sky": () => {
      skyPanel.toggle();
      syncButtons();
    },
    "btn-jet": () => toggle("jet"),
    "btn-ship": () => {
      // (taken on the spot: one that flies there — game/modes.ts craftHere)
      if (!settings.ship) {
        settings.vessel = fleet.active = craftHere(settings.vessel, camera.geoNow()?.alt ?? null);
        camera.craftMounts(settings.vessel);
      }
      toggle("ship");
      panel.toast(
        settings.ship
          ? `${VESSELS[settings.vessel].name} · ${MOUNTS[settings.shipMount as Mount]?.label ?? ""}`
          : t("No craft: the free camera"),
      );
    },
    "btn-cinema": () => {
      toggle("cinematic");
      if (settings.cinematic && !settings.wormhole)
        panel.toast(
          t(
            "Cinematic mode: the liquid surface is on the wormhole's throat — turn the wormhole on, or pick “Cinematic: the liquid wormhole”",
          ),
        );
      else panel.toast(settings.cinematic ? t("Cinematic mode: liquid wormhole") : t("Cinematic mode off"));
    },
    "btn-shot": () => savePNG(),
    "btn-full": () => fullscreen(),
    "btn-hide": () => toggleUi(),
    "hud-toggle": () => setHudOpen(!$("hud").classList.contains("open")),
    "btn-help": () => panel.showShortcuts(),
    "btn-render": () => renderDialog.toggle(),
  };
  // (the dock's buttons — ui: Camera, Scenes, Sky, Photo, Help; the other actions are keys, the wheel's
  // sectors and the settings)
  for (const [id, fn] of Object.entries(actions)) document.getElementById(id)?.addEventListener("click", fn);
  /** Next / previous target, named in a toast (or why there is nothing else to pick). */
  /** A fight's trigger's answer said (controller/combat.ts). */
  function combatSay(s: string | null) {
    if (s) panel.toast(s);
  }

  function nextTarget(dir: 1 | -1) {
    const vc = camera.viewController();
    const list = vc.availableTargets();
    if (list.length < 2) {
      panel.toast(tf("Only {0} here — turn on the companion star or the wormhole, or pick a scene", BODY_NAMES[vc.s.target]));
      return;
    }
    vc.cycleTarget(dir);
    camera.pad.rumble(0.1, 0.3, 50);
    panel.toast(tf("Target: {0}  ({1} / {2})", BODY_NAMES[vc.s.target], list.indexOf(vc.s.target) + 1, list.length));
  }
  // ---- the camera: its view (a placement, falling freely), the look, the cinematics — one set of commands
  // for the camera panel, the keys and the controller
  /** The camera's view without the ship: its placement, or falling freely. */
  const view = (): View => (camera.gravity ? "fall" : settings.rotation);
  /** Sets the view, from where the camera is (none of them moves it). */
  function setView(v: View, say = true) {
    if (settings.ship) return;
    if (v === "fall") {
      if (!camera.gravity) camera.setGravity(true);
    } else {
      if (camera.gravity) camera.setGravity(false);
      camera.setRotation(v);
    }
    // (a view chosen starts afresh, looking ahead: no lock on the target — around one, its own aim —, and on or near
    // a ground the gaze laid level on the horizon the way it faces)
    if (v !== "orbit" && settings.lookAt) camera.setLookAt(false);
    if (v === "free" || v === "tripod") camera.lookAheadLevel();
    if (say)
      panel.toast(
        tf("Camera: {0} — {1}", VIEW_LABEL[v], VIEW_HELP[v]) +
          (v === "fall" && !settings.animate ? ` ${t("(paused: Space runs time)")}` : ""),
      );
    refreshGui();
    touch();
  }
  /** The next view (V): the ship's attach points, else the placements. */
  function nextView(dir: 1 | -1) {
    if (settings.ship) {
      const keys = mountKeys();
      return setMount(keys[(keys.indexOf(settings.shipMount as Mount) + dir + keys.length) % keys.length]!);
    }
    setView(VIEWS[(VIEWS.indexOf(view()) + dir + VIEWS.length) % VIEWS.length]!);
  }
  /** A cinematic on or off (the dive and the journey are the free camera's). */
  function cinematic(c: "orbit" | "dive" | "journey") {
    if (settings.ship && c !== "orbit") return panel.toast(t("The dive and the journey are the free camera's — K puts the Ranger away"));
    camera.setCinematic(camera.cinematic === c ? null : c);
    if (camera.cinematic && !settings.animate) panel.toast(t("Cinematics run with the time — Space runs it"));
    refreshGui();
    touch();
  }
  // (the view's own: a spectator's — the tripod, the free camera while a ship flies on — has its target, its lock and
  // its lens; they were the ship's, the tripod's Y and C turning the ship's view the player did not see)
  function toggleLookAt() {
    const vc = camera.viewController();
    vc.setLookAt(!vc.s.lookAt);
    panel.toast(vc.s.lookAt ? tf("View locked on {0}", BODY_NAMES[vc.s.target]) : t("View free"));
    refreshGui();
    touch();
  }
  function toggleTelescope() {
    // (on foot: the tripod set where he stands, at his eyes, then the telescope on it)
    if (camera.character.active && !camera.viewController().s.telescope) {
      const why = tripodHere();
      if (why) return void panel.toast(why);
    }
    const vc = camera.viewController();
    vc.rig.star = null;
    vc.setTelescope(!vc.s.telescope);
    panel.toast(
      vc.s.telescope ? tf("Telescope on {0} — the wheel zooms (to a 0.02° field), Y leaves", BODY_NAMES[vc.s.target]) : t("Telescope off"),
    );
    refreshGui();
    touch();
  }
  /**
   * Takes the free camera to a body — anywhere in the world, through the wormhole too: in orbit around
   * it (a planet, a moon: a few radii up), around it. Why it cannot, or null.
   */
  /**
   * The view travelled to a goal (controller/travel.ts) — the spectator's, or the free camera's, placed at once
   * when it cannot (another universe) —, then around it.
   */
  /** A spectator placed elsewhere (a tripod, a travel, a place on the Atlas): no longer following the ship —
   *  else the next frame put it back at the ship and its offset. */
  function releaseFollow() {
    if (camera.spectating && camera.spectatorFollow) camera.setSpectatorFollow(false);
  }

  function travelTo(goal: (time: number) => TravelGoal, then: () => void, name = "", target = ""): string | null {
    releaseFollow();
    const S = camera.viewSettings();
    const C = viewCamera();
    C.setCinematic(null);
    if (C.gravity) C.setGravity(false);
    C.setOurLanded(null);
    const finish = () => {
      S.motion = "geodesic";
      C.setOurLanded(null);
      C.sync();
      S.rotation = "orbit";
      then();
      refreshGui();
      touch();
    };
    // (the relativistic voyage — camera/voyager.ts —, the spectator's too; the kinematic travel where it cannot go)
    // (⇧G: the cinematic voyage — camera/cinevoyage.ts —, its low passes over the worlds left and reached)
    const cine = cineNext;
    cineNext = null;
    C.onCut = () => camProbe.mark("cut");
    // (CM3: a goal low over the Earth — its maps and relief asked from the voyage's start, the craft there when it ends)
    {
      const g0 = goal(sim.time);
      const q = toBodyFixed("earth", g0.X, sim.time);
      const R = solarBody("earth")!.radius;
      // (its height over WGS84 — audit NET-28's rule: |q| − R, a sphere of the equator's radius, said 58 km for 70 over Paris)
      const altKm = (cartToGeodetic(R, WGS84_F, q).h * M_METRES) / 1e3;
      departure =
        referenceBody(g0.X, sim.time) === "earth" && altKm < 60
          ? { by: "voyage", c: q.map((x) => x / R) as [number, number, number], altKm }
          : departure?.by === "voyage"
            ? null
            : departure;
    }
    // (and the kernel of the world it ends by compiled from its start — renderer.prewarmNear; the voyage's 20 s its head start)
    renderer.prewarmNear(referenceBody(goal(sim.time).X, sim.time));
    if (cine && C.startCineVoyage(goal, finish, name, target, cine)) {
      touch();
      return null;
    }
    if (C.startVoyage(goal, finish, name) || (!camera.spectating && C.startTravel(goal, finish))) {
      touch();
      return null;
    }
    const g = goal(sim.time);
    setHomePose(S, g.X, g.fwd, g.up, g.V);
    finish();
    return null;
  }

  /** The framing before a mouth of the wormhole (a voyage's goal): ours — eight throat radii off, at rest by it, the
   *  home frame —, or the far one — out of its gluing sphere on its side away from the hole, moving with it. */
  function mouthGoal(S: Settings, ours: boolean): (time: number) => TravelGoal {
    return (time) => {
      if (ours) {
        const p = ourMouthPose(S, time, 8 * mouth(S).w.rho);
        return { X: p.X, fwd: p.fwd, up: p.up, V: [0, 0, 0], C: [0, 0, 0] };
      }
      const m = mouth(S, time);
      const d = 1.3 * m.rGlue;
      const X = [0, 1, 2].map((k) => m.C[k]! - m.ex[k]! * d) as Vec3;
      return { X, fwd: m.ex, up: m.ez, V: m.V, C: m.C };
    };
  }

  function goTo(b: Target): string | null {
    // (a craft flown: the observer goes — the free camera out, the craft flying on, F1 back to it —, or the craft itself
    // when the voyage is the ship's (settings.voyageWho): it rides the voyage's worldline, its mission going on, PLAN-CAMERA-AAA)
    if (settings.ship && !camera.spectating && settings.voyageWho === "ship" && camera.piloting) return shipVoyage(b);
    if (settings.ship && !camera.spectating) {
      setGameMode("free", true);
      if (!camera.spectating) return t("The Ranger flies there: the planner (O), the autopilot (0: approach)");
      camera.viewSettings().target = b;
    }
    releaseFollow();
    // (a spectator out: it goes, the ship flies on — the view's settings and controller)
    const S = camera.viewSettings();
    const C = viewCamera();
    if (b === "wormhole" && S.wormhole) {
      // (a voyage to the mouth on the view's side — ours, eight throat radii off; the far one, out of its gluing
      // sphere —, around it)
      return travelTo(
        mouthGoal(S, onOurSide(S, cameraFrame(S))),
        () => {
          C.selectTarget("wormhole", { focus: true });
          panel.toast(tf("Camera: around {0}", BODY_NAMES.wormhole));
        },
        BODY_NAMES.wormhole,
      );
    }
    // (a goal on the wormhole's other side: a voyage to the mouth, through its throat, and on to it)
    if (S.system === "gargantua" && S.wormhole && b !== "wormhole") {
      const id = b === "hole" ? "gargantua" : b;
      const goalOurs = isCraftLike(b) || isCraft(b) || universeOf(id) === "ours";
      const viewOurs = onOurSide(S, cameraFrame(S));
      if (goalOurs !== viewOurs && (goalOurs || universeOf(id) === "gargantua")) {
        const on = () => {
          const e = goTo(b);
          if (e) panel.toast(e);
        };
        // (by the mouth already: down its throat at once)
        const m = mouth(S),
          l = repPose(S).l;
        if (
          (viewOurs ? l > -(m.w.a + 12 * m.w.rho) : l < 2 * m.lGlue) &&
          C.startThroat(on, viewOurs ? t("Gargantua side") : t("our side"))
        ) {
          releaseFollow();
          touch();
          return null;
        }
        return travelTo(
          mouthGoal(S, viewOurs),
          () => {
            if (!C.startThroat(on, viewOurs ? t("Gargantua side") : t("our side"))) panel.toast(t("The throat: no way through from here"));
          },
          BODY_NAMES.wormhole,
        );
      }
    }
    if (isCraft(b)) {
      // a craft of the fleet: the C a few of its sizes off it — behind, to its side, above —, moving
      // with it, around it
      if (!(S.system === "gargantua" && S.wormhole))
        return t("The craft fly in our universe (through the wormhole of the Gargantua-system scenes)");
      if (!fleet.pose(b, sim.time)) return tf("The {0}: not known now", BODY_NAMES[b]);
      const R = craftRadius(b);
      const o = [1.1 * R, 0.8 * R, -1.9 * R];
      const goal = (time: number): TravelGoal => {
        const p = fleet.pose(b, time) ?? fleet.pose(b, sim.time)!;
        const X = [0, 1, 2].map((k) => p.X[k]! + (p.ax[0][k]! * o[0]! + p.ax[1][k]! * o[1]! + p.ax[2][k]! * o[2]!) / M_METRES) as Vec3;
        const d = [p.X[0] - X[0], p.X[1] - X[1], p.X[2] - X[2]];
        const l = Math.hypot(...d);
        return { X, fwd: [d[0]! / l, d[1]! / l, d[2]! / l], up: p.ax[1], V: p.V, C: p.X };
      };
      return travelTo(
        goal,
        () => {
          C.selectTarget(b, { focus: true });
          panel.toast(tf("Camera: around the {0}", BODY_NAMES[b]));
        },
        BODY_NAMES[b],
      );
    }
    if (b === "iss") {
      // the space station: the C 110 m off it — behind, to starboard, above —, moving with it,
      // around it
      if (!(S.system === "gargantua" && S.wormhole && S.iss))
        return t("The space station flies in our universe (through the wormhole of the Gargantua-system scenes)");
      if (!issTrack.peek(sim.time)) return t("The space station: no orbit known at this date");
      const o = [-70, 60, -55];
      const goal = (time: number): TravelGoal => {
        const st = issTrack.peek(time) ?? issTrack.peek(sim.time)!;
        const A = issAxes(st.X, st.V, time);
        const X = [0, 1, 2].map((k) => st.X[k]! + (A[0][k]! * o[0]! + A[1][k]! * o[1]! + A[2][k]! * o[2]!) / M_METRES) as Vec3;
        const d = [st.X[0] - X[0], st.X[1] - X[1], st.X[2] - X[2]];
        const l = Math.hypot(...d);
        return { X, fwd: [d[0]! / l, d[1]! / l, d[2]! / l], up: [-A[2]![0]!, -A[2]![1]!, -A[2]![2]!], V: st.V, C: st.X };
      };
      return travelTo(
        goal,
        () => {
          C.selectTarget("iss", { focus: true });
          panel.toast(t("Camera: around the ISS"));
        },
        BODY_NAMES.iss,
      );
    }
    if (isProbe(b)) {
      const P = PROBES[b];
      if (!(S.system === "gargantua" && S.wormhole && S[b]))
        return tf("{0} orbits {1} in our universe (Gargantua-system scenes)", P.name, t(P.place));
      if (!P.track.peek(sim.time)) return tf("{0}: not in flight at this date", P.name);
      const goal = (time: number): TravelGoal => {
        const q = P.start(time, P.startM) ?? P.start(sim.time, P.startM)!;
        const st = P.track.peek(time) ?? P.track.peek(sim.time)!;
        return { X: q.X, fwd: q.fwd, up: q.up, V: st.V, C: st.X };
      };
      return travelTo(
        goal,
        () => {
          C.selectTarget(b, { focus: true });
          panel.toast(tf("Camera: around {0} ({1})", P.name, t(P.place)));
        },
        BODY_NAMES[b],
      );
    }
    if (isLagrangeId(b)) {
      if (!(S.system === "gargantua" && S.wormhole)) return t("Lagrange points lie in our universe (Gargantua-system scenes)");
      const L0 = lagrangeState(String(b), sim.time);
      if (!L0) return tf("{0}: unavailable", BODY_NAMES[b] ?? String(b));
      const azM = defaultHaloAzM(String(b), sim.time);
      const goal = (time: number): TravelGoal => {
        const L = lagrangeState(String(b), time) ?? L0;
        const h = haloState(String(b), time, { azM, branch: -1, phase0: 0 });
        const X = h ? h.pos : ([L.pos[0] + azM / M_METRES, L.pos[1], L.pos[2]] as Vec3);
        const V = h ? h.vel : L.vel;
        const d = [L.pos[0] - X[0], L.pos[1] - X[1], L.pos[2] - X[2]];
        const l = Math.hypot(...d) || 1;
        return { X, fwd: [d[0]! / l, d[1]! / l, d[2]! / l], up: L.frame.ez, V, C: L.pos };
      };
      return travelTo(
        goal,
        () => {
          C.selectTarget(b, { focus: true });
          panel.toast(tf("Camera: around {0}", BODY_NAMES[b] ?? String(b)));
        },
        BODY_NAMES[b] ?? String(b),
      );
    }
    const id = b === "hole" ? "gargantua" : b;
    const u = universeOf(id);
    C.setCinematic(null);
    if (!u || (u === "gargantua" && id !== "gargantua" && S.system !== "gargantua")) {
      if (!C.availableTargets().includes(b)) return tf("{0} is not in this world", BODY_NAMES[b]);
      setView("orbit", false);
      C.selectTarget(b, { frame: true });
      return null;
    }
    if (u === "ours" && !(S.system === "gargantua" && S.wormhole))
      return t("The solar system lies through the wormhole of the Gargantua-system scenes");
    try {
      const sb = u === "ours" ? solarBody(id) : null;
      const alt = sb ? Math.max(defaultAltKm(id), (2.2 * sb.radius * M_METRES) / 1e3) : undefined;
      const p =
        u === "ours"
          ? ourOrbitPose({ body: id, altKm: alt }, sim.time)
          : theirOrbitPose(
              { body: id, rM: id === "gargantua" ? 40 : undefined, altKm: id === "gargantua" ? undefined : 20000 },
              sim.time,
              S.spin,
              S.massSolar,
            );
      if (C.gravity) C.setGravity(false);
      // (our worlds: travelled to — controller/travel.ts —, Gargantua's: placed)
      if (p.frame === "ours" && u === "ours") {
        const goal = (time: number): TravelGoal => {
          const q = ourOrbitPose({ body: id, altKm: alt }, time);
          return { X: q.X, fwd: q.fwd, up: q.up, V: q.vel, C: ourState(id, time).pos };
        };
        return travelTo(
          goal,
          () => {
            C.selectTarget(b, { focus: true });
            panel.toast(tf("Camera: around {0}", BODY_NAMES[b]));
          },
          BODY_NAMES[b],
          b,
        );
      }
      // (Gargantua's worlds and the hole: the voyage there too — camera/voyager.ts —, the hole approached from the side
      // the view is on)
      if (p.frame === "hole" && u === "gargantua") {
        const w = C.rigWorld();
        const nu = id === "gargantua" && w && !w.ours ? (Math.atan2(w.X[1], w.X[0]) * 180) / Math.PI : undefined;
        const at = (time: number) =>
          theirOrbitPose(
            { body: id, rM: id === "gargantua" ? 40 : undefined, altKm: id === "gargantua" ? undefined : 20000, nu },
            time,
            S.spin,
            S.massSolar,
          );
        const goal = (time: number): TravelGoal => {
          const q = at(time);
          const c = id === "gargantua" ? null : C.rigBody(b as never, false, time);
          return { X: q.X, fwd: q.fwd, up: q.up, V: q.vel, C: c?.C ?? [0, 0, 0] };
        };
        const ok = C.startVoyage(
          goal,
          () => {
            S.motion = "geodesic";
            C.sync();
            S.rotation = "orbit";
            C.selectTarget(b, { focus: true });
            panel.toast(tf("Camera: around {0}", BODY_NAMES[b]));
            refreshGui();
            touch();
          },
          BODY_NAMES[b],
        );
        if (ok) {
          touch();
          return null;
        }
      }
      if (p.frame === "ours") setHomePose(S, p.X, p.fwd, p.up, p.vel);
      else setHolePose(S, p.X, p.fwd, p.up, p.vel);
      S.motion = "geodesic";
      C.setOurLanded(null);
      C.sync();
      S.rotation = "orbit";
      C.selectTarget(b, { focus: true });
      panel.toast(tf("Camera: around {0}", BODY_NAMES[b]));
      refreshGui();
      touch();
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  }
  /** An itinerary (__bh.tour): its stops voyaged to one after the other — across the wormhole where one lies beyond
   *  it —, a hold at each (the view's wall seconds) before the next. */
  let tour: { stops: Target[]; i: number; hold: number; since: number } | null = null;
  function startTour(stops: Target[], hold = 2.5): string | null {
    if (!stops.length) return t("No stop");
    tour = { stops, i: 0, hold, since: -Infinity };
    tourStep();
    return null;
  }
  function tourStep() {
    if (!tour) return;
    const C = viewCamera();
    if (C.voyage || C.cineVoyage || C.travel) {
      tour.since = C.playedWall;
      return;
    }
    if (C.playedWall - tour.since < tour.hold) return;
    if (tour.i >= tour.stops.length) {
      tour = null;
      return;
    }
    const b = tour.stops[tour.i++]!;
    camera.viewSettings().target = b;
    const e = goTo(b);
    if (e) {
      panel.toast(e);
      tour = null;
    }
  }
  /** The flown craft's own voyage to a target of our side (its framing's place, at rest with it); null: begun. */
  function shipVoyage(b: Target): string | null {
    const S = settings;
    const w = camera.rigWorld();
    if (!w?.ours) return t("The craft's voyage runs in our universe (the free camera's goes anywhere)");
    let C: ((time: number) => Vec3) | null = null,
      R = 0;
    if (isOurBody(b) && solarBody(b)) {
      C = (time) => ourState(b, time).pos;
      R = Math.max(solarBody(b)!.radius * M_METRES + defaultAltKm(b) * 1e3, 2.2 * solarBody(b)!.radius * M_METRES) / M_METRES;
    } else if (b === "iss" && issTrack.peek(sim.time)) {
      C = (time) => (issTrack.peek(time) ?? issTrack.peek(sim.time)!).X;
      R = 400 / M_METRES;
    } else if (isProbe(b) && PROBES[b].track.peek(sim.time)) {
      const P = PROBES[b];
      C = (time) => (P.track.peek(time) ?? P.track.peek(sim.time)!).X;
      R = P.standoffM / M_METRES;
    } else if (isLagrangeId(b) && lagrangeState(String(b), sim.time)) {
      const id = String(b);
      const azM = defaultHaloAzM(id, sim.time);
      C = (time) => haloState(id, time, { azM, branch: -1, phase0: 0 })?.pos ?? lagrangeState(id, time)!.pos;
      R = 5_000e3 / M_METRES;
    } else if (isCraft(b) && fleet.pose(b, sim.time)) {
      C = (time) => (fleet.pose(b, time) ?? fleet.pose(b, sim.time)!).X;
      R = (4 * craftRadius(b)) / M_METRES;
    }
    if (!C) return tf("{0}: no voyage there", BODY_NAMES[b] ?? b);
    const at = C;
    const goal = (time: number): TravelGoal => {
      const c = at(time);
      return { X: [c[0] + R, c[1], c[2]], fwd: [-1, 0, 0], up: [0, 0, 1], V: [0, 0, 0], C: c };
    };
    const ok = camera.startVoyage(
      goal,
      () => {
        S.target = b;
        panel.toast(tf("The {0} has arrived: {1}", BODY_NAMES[S.vessel as Target] ?? t("craft"), BODY_NAMES[b] ?? b));
        refreshGui();
        touch();
      },
      BODY_NAMES[b],
    );
    if (!ok) return t("The craft's voyage runs in our universe (the free camera's goes anywhere)");
    touch();
    return null;
  }
  /** (a film's subjects — __bh.film.subject, PLAN-VIDEOS-PROMO PV4 —: the craft followed below, their places in ECEF metres, at the
   *  simulation's step) */
  // (PLAN-DRONE-AAA D2: the drone of the GIS track played — gis/track-playback.ts, made with the GIS below —: its pose now, and
  // its playback stopped by ⌫; bound once the GIS is made)
  let droneNow: () => ReturnType<TrackPlayback["pose"]> = () => null;
  let droneStop = () => {};
  let subjectsEcef: () => Map<
    string,
    { p: readonly number[]; v: readonly number[]; fwd: readonly number[]; up: readonly number[]; len: number; name: string }
  > = () => new Map();
  // the craft one can follow with the camera beyond the fleet (PLAN-CAMERA-AAA CAM8): the traffic's airliners, the
  // ships at sea, the wingmen — those near now, their places from the Earth's axes (ECEF metres) into the home frame
  {
    type Ecef = { p: readonly number[]; v: readonly number[]; fwd: readonly number[]; up: readonly number[]; len: number; name: string };
    const now = (): Map<string, Ecef> => {
      const m = new Map<string, Ecef>();
      for (const c of camera.trafficNow())
        m.set(`trf:${c.id}`, { p: c.p, v: c.v, fwd: c.fwd, up: c.up, len: c.len, name: c.cs || c.reg || c.id.toUpperCase() });
      for (const c of camera.seaNow()) m.set(`ais:${c.id}`, { p: c.p, v: c.v, fwd: c.fwd, up: c.up, len: c.len, name: c.name || c.id });
      for (const w of camera.wing?.list ?? [])
        if (w.alive || fallingW(w)) {
          const P = poseOf(w);
          m.set(`wing:${w.k}`, { p: P.p, v: P.v, fwd: P.fwd, up: P.up, len: 16, name: nameOf(w.k) });
        }
      // (a fight's aircraft and its missiles in flight — W6's films —: the bandits, the drones, each missile, from the world's frame)
      const CW = camera.combat?.status === "run" ? camera.combat.world : null;
      if (CW) {
        for (const q of CW.targets) {
          if (q.peer !== undefined || q.proxy) continue;
          // (the ground's units and the ships too — W7's films: the convoys, the guns, the frigates —, on the relief, a wreck while it burns)
          const air = q.kind === "fighter" || q.kind === "drone" || q.kind === "airliner";
          // (an aircraft shot down: its wreck while it falls, burning, to the ground or the sea — PLAN-VIDEOS-PROMO PV4: the burst
          // filmed, then the wreck spinning down; gone once crashed)
          const falling = !!q.wreck && Number.isNaN(q.wreck.crashedAt);
          if (air ? !q.alive && !falling : !q.alive && CW.t - q.diedAt > 60) continue;
          if (!air) {
            m.set(`cbt:${q.id}`, {
              p: CW.earthOf(q.kind === "ship" ? q.p : [q.p[0], q.p[1], CW.groundExact(q.p[0], q.p[1])]),
              v: CW.earthDirOf(q.v, q.p),
              fwd: CW.earthDirOf(q.fwd, q.p),
              up: CW.earthDirOf([0, 0, 1], q.p),
              len: q.kind === "ship" ? 135 : q.kind === "bunker" ? 20 : 8,
              name: q.name,
            });
            continue;
          }
          m.set(`cbt:${q.id}`, {
            p: CW.earthOf(q.p),
            v: CW.earthDirOf(q.v, q.p),
            fwd: CW.earthDirOf(q.fwd, q.p),
            up: CW.earthDirOf(q.up, q.p),
            len: 16,
            name: q.name,
          });
        }
        for (const x of CW.missiles) {
          if (!x.alive || x.remote) continue;
          const f = Math.hypot(...x.v) > 1 ? x.v.map((c) => c / Math.hypot(...x.v)) : [0, 1, 0];
          const side = Math.abs(f[2]!) < 0.9 ? [0, 0, 1] : [1, 0, 0];
          const l = [f[1]! * side[2]! - f[2]! * side[1]!, f[2]! * side[0]! - f[0]! * side[2]!, f[0]! * side[1]! - f[1]! * side[0]!];
          const up = [l[1]! * f[2]! - l[2]! * f[1]!, l[2]! * f[0]! - l[0]! * f[2]!, l[0]! * f[1]! - l[1]! * f[0]!];
          m.set(`msl:${x.id}`, {
            p: CW.earthOf(x.p),
            v: CW.earthDirOf(x.v, x.p),
            fwd: CW.earthDirOf(f as [number, number, number], x.p),
            up: CW.earthDirOf(up as [number, number, number], x.p),
            len: 4,
            name: x.kind.toUpperCase(),
          });
        }
        // (the bombs falling — a JDAM's view to its target, PLAN-VIDEOS-PROMO PV4: `bmb:<id>`)
        for (const b of CW.bombs) {
          if (!b.alive) continue;
          const sp = Math.hypot(...b.v);
          const f = sp > 1 ? b.v.map((c) => c / sp) : [0, 0, -1];
          const side = Math.abs(f[2]!) < 0.9 ? [0, 0, 1] : [1, 0, 0];
          const l = [f[1]! * side[2]! - f[2]! * side[1]!, f[2]! * side[0]! - f[0]! * side[2]!, f[0]! * side[1]! - f[1]! * side[0]!];
          const up = [l[1]! * f[2]! - l[2]! * f[1]!, l[2]! * f[0]! - l[0]! * f[2]!, l[0]! * f[1]! - l[1]! * f[0]!];
          m.set(`bmb:${b.id}`, {
            p: CW.earthOf(b.p),
            v: CW.earthDirOf(b.v, b.p),
            fwd: CW.earthDirOf(f as [number, number, number], b.p),
            up: CW.earthDirOf(up as [number, number, number], b.p),
            len: 3.9,
            name: "GBU-31",
          });
        }
      }
      // (the pilot ejected — W5 —: under his canopy, followed by the free camera's subject views)
      const ej = camera.ejection?.E;
      if (ej) m.set("ejc:me", { p: ej.p, v: ej.v, fwd: ej.fwd, up: ej.up, len: ej.mainAt !== null ? 6 : 3, name: t("Pilot") });
      return m;
    };
    // (read once per step of the simulation, at its time: their places and the time they hold for together — keyed before on the GPU's
    // completed frames, read with the clock of the call: a frame's lag between the two, the craft followed jumped back and forth by a
    // frame's flight — 10 m at 200 m/s —, the spectator's chase shaking: Sam, 1 Dec 2026, « la vue spectateur quand elle suit un avion
    // tremble »)
    let cache: { at: number; m: Map<string, Ecef> } = { at: Number.NaN, m: new Map() };
    const fresh = () => {
      const f = sim.time;
      if (cache.at !== f) cache = { at: f, m: now() };
      return cache;
    };
    subjectsEcef = () => fresh().m;
    // (the drone of a GIS track played — `drn:<feature>` —: its pose the playback's own, stepped before the camera is placed — the
    // frame's instant —, put in the home frame at the time asked; its camera's axes and field for the gimbal's view; a 0.35 m
    // quadcopter framed as a 1.2 m one by the views about it)
    const droneIs = (id: unknown) => {
      const d = droneNow();
      return d && String(id) === droneSubject(d.id) ? d : null;
    };
    const droneState = (d: NonNullable<ReturnType<typeof droneNow>>, t: number) => {
      const A = bodyAxes(solarBody("earth")!, t);
      const home = (q: readonly number[]): Vec3 => [0, 1, 2].map((k) => q[0]! * A[0][k]! + q[1]! * A[1][k]! + q[2]! * A[2][k]!) as Vec3;
      const P = d.pose;
      const X = fromBodyFixed("earth", [P.p[0] / M_METRES, P.p[1] / M_METRES, P.p[2] / M_METRES], t);
      const g = groundVelocity("earth", X, t);
      // (its velocity as it moves now: the track's × the playback's rate — 0 paused: still)
      const v = home(P.v).map((x) => x * d.rate);
      const len = 0.35;
      return {
        pos: X,
        vel: [0, 1, 2].map((k) => g[k]! + v[k]! / C_MPS) as Vec3,
        ax: [home(P.ax[0]), home(P.ax[1]), home(P.ax[2])] as [Vec3, Vec3, Vec3],
        radius: (0.5 * len) / M_METRES,
        length: len,
        minLength: 1.2,
        eye: {
          ax: [home(P.cam[0]), home(P.cam[1]), home(P.cam[2])] as [Vec3, Vec3, Vec3],
          vfov: d.track.vfov ?? 42.9,
          aspect: d.track.aspect ?? 16 / 9,
        },
      };
    };
    craftSubjects.list = () => {
      const d = droneNow();
      return [...fresh().m.keys(), ...(d ? [droneSubject(d.id)] : [])] as Target[];
    };
    craftSubjects.name = (id) => droneIs(id)?.track.name ?? fresh().m.get(String(id))?.name ?? String(id);
    craftSubjects.state = (id, t) => {
      const d = droneIs(id);
      if (d) return droneState(d, t);
      const F = fresh();
      const c = F.m.get(String(id));
      if (!c) return null;
      // (known at the step's time: carried from it to t at its velocity — the traffic's clock is the wall's)
      const t0 = F.at;
      const A = bodyAxes(solarBody("earth")!, t0);
      const home = (q: readonly number[]): Vec3 => [0, 1, 2].map((k) => q[0]! * A[0][k]! + q[1]! * A[1][k]! + q[2]! * A[2][k]!) as Vec3;
      const X0 = fromBodyFixed("earth", [c.p[0]! / M_METRES, c.p[1]! / M_METRES, c.p[2]! / M_METRES], t0);
      const g = groundVelocity("earth", X0, t0);
      const v = home(c.v);
      const V = [0, 1, 2].map((k) => g[k]! + v[k]! / C_MPS) as Vec3;
      const nose = home(c.fwd),
        up = home(c.up);
      const left: Vec3 = [up[1] * nose[2] - up[2] * nose[1], up[2] * nose[0] - up[0] * nose[2], up[0] * nose[1] - up[1] * nose[0]];
      return {
        pos: [0, 1, 2].map((k) => X0[k]! + V[k]! * (t - t0)) as Vec3,
        vel: V,
        ax: [left, up, nose],
        radius: (0.5 * c.len) / M_METRES,
        length: c.len,
      };
    };
  }
  /** the next travel a cinematic voyage (⇧G, settings.voyageCine) */
  let cineNext: "sequence" | "montage" | null = null;
  /** G (⇧G: the cinematic one): the voyage to the target; under way, it stops there. */
  function voyageKey(cine: boolean) {
    const vc = camera.viewController();
    if (vc.voyage || vc.cineVoyage) {
      vc.stopCineVoyage();
      vc.endVoyage(false);
      panel.toast(t("Voyage stopped here"));
      return;
    }
    cineNext = cine ? settings.voyageCine : null;
    const why = goTo(camera.viewSettings().target);
    cineNext = null;
    if (why) panel.toast(why);
  }
  /** The camera set down on a world, on its tripod, looking at the horizon (⇧T; the camera panel). */
  function standOn(b?: Target): string | null {
    // (the spectator's camera stands where it is; the Ranger flown lands itself)
    if (settings.ship && !camera.spectating)
      return t("The Ranger lands itself (the autopilot: F7); landed, ⇧K takes you out on foot and ⇧T sets the tripod there");
    releaseFollow();
    const vc = camera.viewController();
    const why = vc.standOn(b as Parameters<typeof vc.standOn>[0]);
    if (why) return why;
    const on = vc.rigStatus()?.body;
    panel.toast(
      tf("Tripod on {0} — drag to look around, the keys walk it, V another view", on ? BODY_NAMES[on as Target] : t("the ground")),
    );
    refreshGui();
    touch();
    return null;
  }
  camPanel = new CameraPanel({
    settings,
    camera,
    view,
    setView: (v) => setView(v),
    setMount: (m) => setMount(m),
    issCameraView: (id) => issCameraView(id),
    issCameraOff: () => {
      renderer.issViewNow = null;
    },
    cinematic,
    goTo,
    standOn,
    changed: (keys) => onSettingsChange(keys),
    toast: (t) => panel.toast(t),
    spectate: (on) => setSpectator(on),
    toggleTelescope,
    // (the voyage as the settings would make it: straight to the target's framing, the worlds' bound left out)
    voyagePreview: (b) => {
      const vc = camera.viewController();
      const w = vc.rigWorld();
      if (!w) return null;
      const tb = vc.rigBody(b as never, w.ours, vc.nowTime());
      if (!tb) return null;
      const D = Math.max(Math.hypot(tb.C[0] - w.X[0], tb.C[1] - w.X[1], tb.C[2] - w.X[2]) - 2.2 * tb.R, 1e-12);
      const p = planVoyage({ A: () => [0, 0, 0], B: () => [D, 0, 0], bodies: [] }, voyageChoice(settings), 0, { k: 1e9, n: 200 });
      return { T: p.T * M_SECONDS, Tau: p.Tau * M_SECONDS, betaPeak: p.betaPeak, g: p.a / G_PER_M };
    },
  });

  // ------------------------------------------------------------------ the sky chart (skychart.ts)
  // our sky's constellations, named stars, grids — lines drawn by the renderer over the sky, words on the
  // overlay; rebuilt when the view, the time or the switches change
  const skyPanel = new SkyPanel({
    settings,
    changed: (keys) => {
      onSettingsChange(keys);
      panel.refresh();
    },
    where: () => {
      const cam = cameraFrame(settings);
      const ours = onOurSide(settings, cam);
      const hz = ours ? horizonAt(settings, cam, sim.time) : null;
      return { ours, horizon: hz ? (BODY_NAMES[hz.body as Body] ?? hz.body) : null };
    },
    goTo: (kind, index) => skyGoTo(kind, index),
  });
  /**
   * Turns the camera to a constellation or a named star in 0.9 s — level on a world's horizon —, the
   * view freed from the target (the "around" placement becomes the free one: it always faces its target).
   */
  function skyGoTo(kind: "constellation" | "star", index: number) {
    const name = kind === "star" ? NAMED_STARS[index]!.name : CONSTELLATIONS[index]!.name;
    let cam = cameraFrame(settings);
    if (!onOurSide(settings, cam)) return void panel.toast(t("Our constellations are on the other side of the wormhole"));
    const d = kind === "star" ? NAMED_STARS[index]!.v : CONSTELLATIONS[index]!.label;
    if (settings.ship) {
      // (the Ranger's views: its look turned — as onto a body, aimAt)
      if (settings.lookAt) toggleLookAt();
      const deg = 180 / Math.PI;
      for (let i = 0; i < 12; i++) {
        const c = cameraFrame(settings);
        const L = lookOf(settings, c, d);
        const b =
          Math.atan2(L[0] * c.right[0] + L[1] * c.right[1] + L[2] * c.right[2], L[0] * c.fwd[0] + L[1] * c.fwd[1] + L[2] * c.fwd[2]) * deg;
        const e = Math.asin(Math.max(-1, Math.min(1, L[0] * c.up[0] + L[1] * c.up[1] + L[2] * c.up[2]))) * deg;
        camera.setLook(settings.shipLookYaw + b, settings.shipLookPitch + e);
        if (Math.abs(b) < 0.01 && Math.abs(e) < 0.01) break;
      }
      touch();
      return void panel.toast(kind === "star" ? name : `${name} · ${CONSTELLATIONS[index]!.abbr}`);
    }
    if (settings.lookAt) toggleLookAt();
    if (settings.rotation === "orbit") setView("free");
    cam = cameraFrame(settings);
    const hz = horizonAt(settings, cam, sim.time);
    const to = aimAngles(settings, cam, d, hz?.zenith);
    const from = { yaw: settings.yaw, pitch: settings.pitch, roll: settings.roll };
    const wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;
    const t0 = performance.now();
    const step = () => {
      const u = Math.min(1, (performance.now() - t0) / 900);
      const e = u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2;
      settings.yaw = from.yaw + wrap(to.yaw - from.yaw) * e;
      settings.pitch = from.pitch + (to.pitch - from.pitch) * e;
      settings.roll = from.roll + wrap(to.roll - from.roll) * e;
      touch();
      if (u < 1) requestAnimationFrame(step);
      else refreshGui();
    };
    requestAnimationFrame(step);
    panel.toast(kind === "star" ? `${name}` : `${name} · ${CONSTELLATIONS[index]!.abbr}`);
  }
  let chart: ChartFrame | null = null;
  let chartKey = "";
  let chartHover = -1;
  /** the offline image's height on the page [CSS px] (letterboxed in the canvas) */
  const displayedHeight = (off: { width: number; height: number }) =>
    Math.min(canvas.clientHeight, (canvas.clientWidth * off.height) / off.width);
  /** Builds the chart for the image about to be drawn (the offline render's scene while one runs). */
  function updateChart(force = false) {
    const o = { ...chartOptions(settings, chartHover), refractivity: renderer.refractivity(settings) };
    const off = renderer.offlineScene;
    const s = off?.settings ?? camera.viewSettings();
    const t = off?.time ?? sim.time;
    const cam = cameraFrame(s);
    const aspect = off ? off.width / off.height : canvas.width / Math.max(canvas.height, 1);
    const key = chartOn(o)
      ? [
          cam.region,
          cam.ell,
          ...cam.n,
          ...cam.fwd,
          ...cam.up,
          ...cam.beta,
          s.fov,
          t,
          aspect,
          o.lines,
          o.names,
          o.stars,
          o.equatorial,
          o.horizontal,
          o.ecliptic,
          o.opacity,
          o.highlight,
          !!off,
        ].join()
      : "off";
    if (key === chartKey && !force) return;
    chartKey = key;
    chart = key === "off" ? null : buildChart(s, cam, t, o, aspect, off ? displayedHeight(off) : canvas.clientHeight);
    renderer.setChart(chart?.segs ?? null, chart?.count ?? 0);
  }
  // (an exported image — a PNG, a video's frame — carries the chart's words too, at its own scale: the
  // image's pixels per CSS pixel of it on the page)
  renderer.exportWords = (ctx, w, h) => {
    if (!chart) return;
    const off = renderer.offlineScene;
    const cssH = off ? displayedHeight(off) : canvas.clientHeight;
    drawChartLabels(ctx, chart.labels, w, h, h / Math.max(cssH, 1));
  };
  /** The sky under the pointer: the constellation lit up, the card of a star or a constellation. */
  canvas.addEventListener("pointermove", (e) => {
    if (e.buttons || !chart || renderer.offlineActive || document.body.classList.contains("hide-ui")) {
      if (!e.buttons) skyPanel.showCard(null);
      return;
    }
    const r = canvas.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 2 - 1,
      y = 1 - ((e.clientY - r.top) / r.height) * 2;
    const what = pickChart(chart, x, y, (2 * 14) / r.height, r.width / r.height, sim.time);
    const hover = settings.skyLines ? what.constellationIndex : -1;
    if (hover !== chartHover) chartHover = hover;
    skyPanel.showCard(what.star || (what.constellation && settings.skyLines) ? { x: e.clientX, y: e.clientY } : null, what);
  });
  canvas.addEventListener("pointerleave", () => {
    chartHover = -1;
    skyPanel.showCard(null);
  });
  canvas.addEventListener("pointerdown", () => skyPanel.showCard(null));
  /** N: the constellations (figures and names) on / off; ⇧N the stars' names. U: the grids in turn. */
  function toggleConstellations(stars = false) {
    if (stars) settings.starNames = !settings.starNames;
    else settings.skyLines = settings.skyNames = !(settings.skyLines || settings.skyNames);
    onSettingsChange(stars ? ["starNames"] : ["skyLines", "skyNames"]);
    panel.refresh();
    panel.toast(
      stars
        ? settings.starNames
          ? t("Star names on")
          : t("Star names off")
        : settings.skyLines
          ? t("Constellations on")
          : t("Constellations off"),
    );
  }
  function cycleGrids() {
    const states: [boolean, boolean][] = [
      [false, false],
      [true, false],
      [false, true],
      [true, true],
    ];
    const i = states.findIndex(([e, h]) => e === settings.gridEquatorial && h === settings.gridHorizontal);
    const [e, h] = states[(i + 1) % states.length]!;
    settings.gridEquatorial = e;
    settings.gridHorizontal = h;
    onSettingsChange(["gridEquatorial", "gridHorizontal"]);
    panel.refresh();
    const cam = cameraFrame(settings);
    const noHorizon = h && !horizonAt(settings, cam, sim.time);
    const grids = e && h ? t("Equatorial + Horizontal grids") : e ? t("Equatorial grid") : t("Horizontal grid");
    panel.toast(!e && !h ? t("Grids off") : `${grids}${noHorizon ? ` — ${t("no world under the camera")}` : ""}`);
  }

  /**
   * The spectator (controller/spectator.ts): a free camera away from the ship, anywhere, the ship flying
   * on — its autopilots, its plan; off: the view back on the ship as it was.
   */
  /**
   * A mission followed as a spectator (W11c — Sam: « les missions peuvent, en option, être suivies en spectateur, chaque avion étant en
   * "pilote automatique war" », « simuler la mission »): flown as usual, then — once begun — the war autopilot on (controller/warauto.ts),
   * the wingmen engaged, the director's cuts; `fast`: at the air's top speed (×4). A deck's start flown from the air over it (the
   * catapult not yet the autopilot's).
   */
  function watchMission(spec: MissionSpec, o: { fast?: boolean } = {}) {
    const s: MissionSpec = spec.start.carrier ? { ...spec, start: { ...spec.start, carrier: undefined, alt: 1500, speed: 200 } } : spec;
    warWatch = { id: s.id, fast: !!o.fast, at: performance.now() / 1000 };
    airMissions.fly(s);
  }
  let warWatch: { id: string; fast: boolean; at: number } | null = null;
  /** the spectator's director (W11c): a cut every 7 s on what matters — a missile's target, a wreck, the autopilot's target —, the craft's
   *  own chase or cockpit between */
  const warDir = { at: 0, n: 0 };
  function warWatchFrame() {
    const now = performance.now() / 1000;
    const M = camera.mission;
    if (warWatch && M?.run.spec.id === warWatch.id && camera.combat && !M.pending.length && M.run.status === "flying") {
      panel.toast(camera.warAutoSet(true, { spectate: true }));
      if (warWatch.fast) settings.timeSpeed = 4;
      warWatch = null;
      warDir.at = 0;
    } else if (warWatch && now - warWatch.at > 60) warWatch = null;
    const A = camera.warAuto;
    if (!A?.on || !A.spectate) return;
    if (!M || M.ended) {
      camera.warAutoSet(false);
      if (camera.spectating) setSpectator(false);
      settings.timeSpeed = 1;
      return;
    }
    if (now - warDir.at < 7) return;
    warDir.at = now;
    const F = camera.combatFocus();
    const W = camera.combat?.world;
    const target = F && F.id >= 0 ? `cbt:${F.id}` : A.target !== null && W?.target(A.target)?.alive ? `cbt:${A.target}` : null;
    const own = !target || warDir.n++ % 3 === 2;
    if (own) {
      if (camera.spectating) setSpectator(false);
      settings.shipMount = warDir.n % 2 ? "chase" : "cockpit";
      refreshGui();
      touch();
      return;
    }
    if (!camera.spectating) setSpectator(true);
    if (!camera.spectating) return;
    const vc = camera.viewController();
    settings.target = vc.s.target = target as typeof settings.target;
    // (the chase first — it takes the camera to the subject, 40 km off maybe —, then an orbit about it: a tank standing still has no way to
    // be chased along — its first cut looked at the horizon 8 km off, 2 Dec 2026 —; a missile's target chased)
    settings.subjectView = vc.s.subjectView = "chase";
    camera.setSpectatorFollow(false);
    if (F?.kind !== "missile")
      setTimeout(() => {
        if (vc.s.target === target && vc.s.subjectView === "chase") settings.subjectView = vc.s.subjectView = "around";
      }, 1500);
  }

  function setSpectator(on: boolean) {
    if (camera.character.active) {
      if (!on) {
        const err = camera.character.board();
        if (err) panel.toast(err);
      }
      return;
    }
    if (on === camera.spectating) return;
    if (on && !camera.startSpectator()) {
      panel.toast(t("The spectator leaves a ship flown: fly one first (K)"));
      return;
    }
    if (!on) camera.stopSpectator();
    // (no cut: the view glides out of the ship and is carried back onto it — controller/spectator.ts — the
    // image's history kept across)
    renderer.shipPlace = null;
    renderer.shipFocus = null;
    syncButtons();
    touch();
    panel.toast(
      on
        ? t("Spectator — a free camera: W A S D · Q E to move (⇧ faster), drag to turn; the ship flies on (F1 or V: back)")
        : t("Back on the ship"),
    );
  }

  /** The view's controller (the spectator's when one is out) — named apart: goTo shadows `camera`. */
  function viewCamera() {
    return camera.viewController();
  }

  /** The flown ship's body and its place on the body's axes [radii], its height [km] (the renderer keeps its ground streamed). */
  function shipFocus(c: CameraController = camera) {
    const p = c.activePoseNow();
    if (!p) return null;
    const id = referenceBody(p.X, sim.time);
    const b = solarBody(id);
    if (!b || b.kind === "star") return null;
    const q = toBodyFixed(id, p.X, sim.time);
    // (its height over the body's figure — WGS84 on the Earth, the giants' spheroids —: `|q| − radius`, a sphere of the equator's
    // radius, said −12 km on the ground at Paris, and kept the relief's "low" ship (renderer: < 60 km) 12 km too high there)
    const h = cartToGeodetic(b.radius, flatteningOf(id), q).h;
    return { body: id, c: q.map((x) => x / b.radius) as [number, number, number], altKm: (h * M_METRES) / 1e3 };
  }

  /** PLAN-J2 J2-2 (Sam, 12 Nov 2026): the craft the free camera follows — an airliner of the traffic, a ship, a wingman, another
   *  player's, a craft of the fleet not flown — on the Earth, as shipFocus gives the flown one (the renderer holds its ground too);
   *  null when the camera follows none. */
  function subjectFocus() {
    // (the free camera's own settings — the spectator's, or the camera's own with no craft flown (24 Nov 2026: an airliner
    // of the traffic followed with no craft at all) —: its target and its view about it, chosen in the camera panel)
    const vc = camera.viewController();
    const b = vc.s.target;
    if (camera.piloting && !camera.spectating) return null;
    if (!isCraftLike(b) || b === "iss" || (camera.piloting && isCraft(b as Body) && b === fleet.active)) return null;
    if (!vc.subjectActive() && vc.s.subjectView !== "around") return null;
    const X = ourTarget(vc.s, b as Body, sim.time).pos;
    if (referenceBody(X, sim.time) !== "earth") return null;
    const e = solarBody("earth")!;
    const q = toBodyFixed("earth", X, sim.time);
    // (its height over the WGS84 figure, as shipFocus's — `|q| − radius` put it up to 21 km off)
    const h = cartToGeodetic(e.radius, flatteningOf("earth"), q).h;
    return { body: "earth", c: q.map((x) => x / e.radius) as [number, number, number], altKm: (h * M_METRES) / 1e3 };
  }

  /** The autopilots: flying, or assisting (the pilot flies, the HUD's director shows their commands). */
  function toggleAssist() {
    camera.pilot.assist = !camera.pilot.assist;
    // (the throttle the pilot's from where the autopilot left it)
    if (camera.pilot.assist) camera.pilot.throttle = camera.pilot.engineNow;
    // (the autopilot flying again: it points the nose — the pilot's hold off)
    else if (camera.pilot.auto !== "none") camera.pilot.hold = "none";
    panel.toast(
      camera.pilot.assist
        ? t("Assisted: you fly — the director (the ring) shows where to point, the throttle to set; ⇧F4: the autopilot flies")
        : t("The autopilots fly again (⇧F4: assisted)"),
    );
  }

  /** Next attach point of the camera on the Ranger (turns the ship on). */
  function nextMount() {
    if (!settings.ship) {
      settings.ship = true;
      syncButtons();
    }
    // (the craft's own views: audit FX-08)
    const keys = mountKeys();
    setMount(keys[(keys.indexOf(settings.shipMount as Mount) + 1) % keys.length]!);
    touch();
  }
  /** The toolbar's camera button: the view and the target. */
  function syncCameraButton() {
    const btn = $("btn-camera");
    const v = settings.ship
      ? (MOUNTS[settings.shipMount as Mount]?.short ?? "Ranger")
      : camera.cinematic
        ? { orbit: t("Auto-orbit"), dive: t("Dive"), journey: t("Journey") }[camera.cinematic]
        : VIEW_LABEL[view()];
    btn.querySelector(".cam-mode")!.textContent = `${v}${settings.telescope ? " · 🔭" : ""}`;
    const tgt = btn.querySelector<HTMLElement>(".cam-target")!;
    tgt.textContent = BODY_NAMES[settings.target];
    tgt.hidden = !targetShown(settings);
    btn.classList.toggle("locked", settings.lookAt || (!settings.ship && view() === "orbit"));
    btn.style.setProperty("--body", `rgb(${BODY_COLOURS[settings.target] ?? "200, 200, 200"})`);
    btn.classList.toggle("active", camPanel?.open ?? false);
    previousTarget = settings.target;
  }
  function syncButtons() {
    transport?.update(true);
    $("btn-sky").classList.toggle(
      "active",
      settings.skyLines ||
        settings.skyNames ||
        settings.starNames ||
        settings.gridEquatorial ||
        settings.gridHorizontal ||
        settings.skyEcliptic,
    );
  }
  syncButtons();
  syncCameraButton();

  // -------------------------------------------------------------------- game controller
  // -------------------------------------------------------------------- piloting the Ranger
  // -------------------------------------------------------------------- time: play / pause, warp (every mode)
  /** Time warp one rung faster or slower (clock.ts: slow motion, real time's multiples, then the classic
   *  ladder — beyond 500 M/s the ship rides on rails). Paused, the warp is set for when time runs again. */
  function warp(dir: 1 | -1) {
    // (in a room, a faster warp asked by another: warping up accepts it — docs/PLAN-RESEAU.md R6)
    if (dir > 0 && netSession.acceptWarp()) {
      audio.cue("warp-up", 0);
      return;
    }
    if (autoWarpHeld()) return;
    const next = stepWarp(settings, dir);
    if (next !== settings.timeSpeed) audio.cue(dir > 0 ? "warp-up" : "warp-down", warpLadder(settings).indexOf(next));
    else audio.cue("error");
    setWarp(next);
  }
  /** A manoeuvre executing under auto warp: the warp is the autopilot's (the pilot's once AUTO is off). */
  function autoWarpHeld() {
    if (camera.pilot.auto !== "none" && settings.autoWarp && camera.hubWarpLimit !== null) {
      audio.cue("error");
      panel.toast(t("Warp managed by the hub — use WARP on its card to take control"));
      return true;
    }
    if (camera.nodeWarp !== "auto" || !settings.autoWarp) return false;
    audio.cue("error");
    panel.toast(t("Auto warp: the manoeuvre sets the warp — AUTO on the time bar gives it to you"));
    return true;
  }
  function setWarp(speed: number) {
    if (autoWarpHeld()) return;
    camera.requestWarp(speed);
    refreshGui();
    scheduleUrlSave();
    touch();
    panel.toast(
      `${tf("Time warp {0}", fmtWarp(settings, false))}${settings.animate ? "" : ` — ${t("paused (Space runs it)")}`} · ${+settings.timeSpeed.toPrecision(3)} M/s`,
    );
  }
  function toggleAutoWarp() {
    camera.setWarpAuthority(!settings.autoWarp);
    refreshGui();
    scheduleUrlSave();
    touch();
    panel.toast(settings.autoWarp ? t("Warp managed by the hub") : t("Warp managed by you — never above the hub's limit (, and .)"));
  }
  /** Real time: 1 s of the scene per second. */
  function realTime() {
    setWarp(realTimeSpeed(settings));
  }
  /** Runs or pauses time — in every mode (paused: nothing the time drives moves, the image converges). */
  function playPause(on = !settings.animate) {
    if (settings.animate === on) return;
    settings.animate = on;
    refreshGui();
    syncButtons();
    touch();
    scheduleUrlSave();
  }
  function toggleSound() {
    soundConsole.mute("master");
    panel.toast(settings.sound ? t("Sound on") : t("Sound off"));
  }
  function togglePathInView() {
    settings.pathInView = !settings.pathInView;
    refreshGui();
    touch();
    panel.toast(settings.pathInView ? t("Future path shown in the view") : t("Future path hidden in the view (the map keeps it)"));
  }
  // (the holds and the autopilots: the controller's own commands — controller/pilotcmd.ts, one guard for every input, V10)
  function pilotHold(h: Hold) {
    panel.toast(camera.pilotHoldCmd(h));
  }
  function pilotAuto(a: Auto) {
    const r = camera.pilotAutoCmd(a);
    panel.toast(r.said);
    return r.answer;
  }
  /** The flaps set to a position 0…1 — the A320's lever by its detents (0, 1, 2, 3, FULL: quarters, its CONF said), the
   *  others' up, half, full —: TARS's and the crew console's way (audit TA-10). What is said. */
  function setFlaps(pos: number): string {
    const cfg = camera.airFlight.cfg;
    let said: string;
    if (fleet.active === "a320") {
      const lever = Math.min(Math.max(Math.round(pos * 4), 0), 4);
      cfg.flaps = lever / 4;
      const ias = Math.sqrt((2 * (camera.airFlight.last?.out.q ?? 0)) / 1.225) * 1.9438;
      said = tf("Flaps {0}", CONF[confOf(lever, ias, !!camera.rolling || !!camera.ourLanded)]!.name);
    } else {
      const v = pos < 0.25 ? 0 : pos < 0.75 ? 0.5 : 1;
      cfg.flaps = v;
      said = v === 0 ? t("Flaps up") : v === 0.5 ? t("Flaps half") : t("Flaps full");
    }
    panel.toast(said);
    return said;
  }
  /** The landing gear commanded (G, the cockpit's lever, a controller — PLAN-COCKPIT K4b): down or up, but
   *  not up on the ground, not at all on the belly; said when the setting or an autopilot holds it. */
  function setGear(down: boolean) {
    if (camera.onBelly) return panel.toast(t("Landing gear jammed: the craft is on its belly"));
    // (hit — PLAN-GUERRE-AAA W4 —: jammed where it is; an A320's gear its systems' own — its gravity extension)
    if (fleet.active === "f35" && camera.damageFx().gearJammed && camera.gearDown !== down)
      return panel.toast(t("Landing gear damaged: jammed"));
    if (!down && (camera.rolling || camera.landed)) return panel.toast(t("Landing gear locked down on the ground"));
    const a = camera.pilot.auto;
    if (settings.autoGear || a === "entry" || a === "land" || a === "takeoff")
      return panel.toast(settings.autoGear ? t("Landing gear: by itself (the setting)") : t("Landing gear: the autopilot sets it"));
    if (camera.gearDown === down) return;
    camera.gearDown = down;
    panel.toast(down ? t("Gear down") : t("Gear up"));
  }
  function pilotSas() {
    camera.pilot.sas = !camera.pilot.sas;
    // (a spacecraft's level that imposes it: said so — Settings › Spacecraft)
    const lv = isSpacecraft(fleet.active) ? settings.spaceAssist : "realistic";
    if (lv === "manual") return panel.toast(t("Manual assistance: no SAS — the turn kept until stopped by hand (Settings › Spacecraft)"));
    if (lv === "assisted" || lv === "beginner") return panel.toast(t("SAS always on at this assistance (Settings › Spacecraft)"));
    panel.toast(camera.pilot.sas ? t("SAS on") : t("SAS off"));
  }
  function pilotRoll() {
    camera.pilot.rollAlign = !camera.pilot.rollAlign;
    panel.toast(camera.pilot.rollAlign ? t("Roll alignment on — wings in the orbital plane") : t("Roll alignment off"));
  }
  function setMount(m: Mount) {
    // (a scene's aim still under way: stale — the view chosen wins)
    aimGen++;
    // (a view on the ship: the spectator back)
    if (camera.spectating) setSpectator(false);
    // (a view chosen starts afresh, looking ahead — the same one chosen again too: its reset)
    const same = settings.shipMount === m;
    settings.shipMount = m;
    camera.viewReset();
    if (same) return void refreshGui();
    refreshGui();
    scheduleUrlSave();
    const help = m === "around" ? t("drag to turn around the ship") : m === "free" ? t("fly the camera, the ship flies on") : "";
    panel.toast(help ? tf("Camera: {0} — {1}", MOUNTS[m].label, help) : tf("Camera: {0}", MOUNTS[m].label));
  }
  // (read live: a tablet's keyboard docked or a touch screen emulated after the start — audit B5)
  const coarse = matchMedia("(pointer: coarse)");
  const touchFlight = new TouchFlight({
    input: camera.touchInput,
    // (a helicopter: the stick tilts it, the side buttons turn it; its lever sprung while its control system holds the height)
    hover: () => {
      const F = camera.flownHeli();
      if (F) return { sprung: F.afcs.mode === "gtc" };
      const R = camera.flownDrone() ? camera.droneRun : null;
      return R ? { sprung: droneSprung(R) } : null;
    },
    drone: () => {
      const S = camera.flownDrone() ? droneHandle.state() : null;
      return S
        ? { armed: S.armed, mode: S.photo ? tr(PHOTO_MODE_WORD[S.photo.mode]!) : S.altHold?.switch ? "ALT HOLD" : S.mode.toUpperCase() }
        : null;
    },
    droneDo: (what) => panel.toast(camera.droneSystem(what)),
    throttle: () => camera.pilot.throttle,
    setThrottle: (t) => {
      if (camera.pilot.auto !== "none") pilotAuto(camera.pilot.auto); // taking the throttle ends the autopilot
      camera.pilot.throttle = t;
    },
  });
  document.body.append(touchFlight.el);
  // the Ranger's cockpit screens (the cabin's shader shows them)
  const cockpitScreens = new CockpitScreens();
  // (the cockpit's chronometer: its CHRONO button)
  const cockpitChrono = new Chrono();
  const cockpitTravel = new ControlTravel();
  /** the F-35's moving parts, eased at their actuators' rates (src/f35/pose.ts) */
  const jetPoser = new JetPoser();
  /** the A320's moving parts (src/a320/pose.ts): FlightGear's properties its rig reads */
  const a320Poser = new A320Poser();
  const deckPoser = new DeckPoser();
  /** the Shuttle's flight deck (src/shuttle/deck.ts): its switches, what the flight shows on it */
  const shuttleDeck = new ShuttleDeck();
  const shuttlePages = new MedsPages();
  /** the A320's taxi guidance in the view (ui/taxiguide.ts) */
  const taxiGuide = new TaxiGuide();
  /** the A320's windshield (src/a320/glass.ts): its wipers as FlightGear moves them, the frost on it */
  const a320GlassSim = { wipers: [new Wiper(), new Wiper()] as [Wiper, Wiper], frost: new Frost() };
  /** a checklist item's control shown on the A320's deck (ui/a320page.ts): its place in the ship's frame, its ring */
  const deckMarker = {
    at: null as [number, number, number] | null,
    el: Object.assign(document.createElement("div"), { className: "deck-marker" }),
  };
  deckMarker.el.dataset.testid = "deck-marker";
  /** the A320's cabin window round a passenger's view (mounts.ts passenger: no cabin modelled — its frame implied) */
  const windowFrame = Object.assign(document.createElement("div"), { className: "a320-window", hidden: true });
  windowFrame.dataset.testid = "a320-window";
  document.body.append(windowFrame);
  /** the A320's sound (src/a320/sound: FlightGear's sound files on the systems' bag, its EGPWS warnings), made anew with
   *  its systems */
  const URL_NAME = new Map(Object.entries(SOUND_URL).map(([k, u]) => [u, k]));
  const a320Audio = {
    sys: null as unknown,
    model: new A320Sound(),
    inputs: new SoundInputs(),
    callouts: new A320Callouts(false),
    t: 0,
    /** the EGPWS's last warning: its words, until when it is on [s of `t`], its recording's stop */
    gpws: null as { text: string; until: number; stop: () => void } | null,
  };
  /** Its voices this frame (none: not the A320, its systems not running). */
  const a320Voices = (
    dt: number,
    inside: boolean,
    info: Parameters<typeof gpwsOf>[0],
    pose: { S: number[][]; t: number[] } | null | undefined,
    live: boolean,
  ): CraftVoice[] | null => {
    const P = camera.a320Props;
    const A = camera.a320;
    if (fleet.active !== "a320" || !camera.a320Sys || !A) return null;
    if (a320Audio.sys !== camera.a320Sys) {
      a320Audio.sys = camera.a320Sys;
      a320Audio.model = new A320Sound();
      a320Audio.inputs = new SoundInputs();
      a320Audio.callouts.reset();
      a320Audio.model.reset(P);
    }
    a320Audio.t += dt;
    const G = camera.a320Fmgc;
    const I = camera.a320FmgcIn;
    const agl = Number(P["position/gear-agl-ft"] ?? 0);
    a320Audio.inputs.step(P, dt, {
      inside,
      aglFt: agl,
      flapLever: Math.round((camera.airFlight.cfg.flaps ?? 0) * 4),
      flapNorm: A.surfaces.flap / 40,
      rain: renderer.rain && !renderer.rain.dust ? renderer.rain.rain : 0,
      minimums: G?.fms.dh ?? null,
      v1: G?.fms.v1 ?? null,
      takeoff: !!I?.onGround && (I?.detent ?? 0) >= 4,
      reversers: [A.engines[0].rev, A.engines[1].rev],
    });
    // (the ear in the ship's frame — its sounds' cones, FlightGear's directional engines —: −Sᵀ t)
    const ear = pose
      ? ([0, 1, 2].map((k) => -(pose.S[0]![k]! * pose.t[0]! + pose.S[1]![k]! * pose.t[1]! + pose.S[2]![k]! * pose.t[2]!)) as [
          number,
          number,
          number,
        ])
      : undefined;
    // (the alarms, the callouts and the clicks on their busses — the cockpit's beeps, the interface's —, the engines
    // and the air mixed under the game's other crafts: FlightGear's layers summed as OpenAL does, its listener's level)
    const voices = a320Audio.model.step(P, dt, { inside, ear }).map((v) => {
      const name = URL_NAME.get(v.url) ?? "";
      const kind = prefixOf(name);
      return kind ? { ...v, id: kind + v.id } : { ...v, gain: v.gain * (v.where === "outside" ? 0.45 : 0.6) };
    });
    // (the EGPWS's warnings — FlightGear's mk-viii's, said here: game/gpws.ts's ground ahead, the sink rate —)
    if (I && live) {
      const gp = gpwsOf(info, groundAlertsOf(settings.vessel, settings.groundAlerts));
      for (const w of a320Audio.callouts.step({
        ra: I.ra,
        vs: I.vs,
        onGround: I.onGround,
        ias: I.ias,
        v1: G?.fms.v1 ?? null,
        detent: I.detent,
        land: G?.lat === "LAND" || G?.lat === "FLARE" || G?.lat === "ROLL OUT",
        dh: G?.fms.dh ?? null,
        mda: G?.fms.mda ?? null,
        baroFt: I.alt,
        gearDown: camera.gearDown,
        flapLever: I.flapLever,
        gsDots: I.ils?.gs ?? null,
        bank: (((camera.attitudeNow() as { bank?: number }).bank ?? 0) * 180) / Math.PI,
        pullUp: gp.pullUp,
        sinkRate: gp.sinkRate,
        terrain: gp.terrain,
        t: a320Audio.t,
      })) {
        const url = SOUND_URL[`gpws-${w}`];
        a320Audio.gpws = {
          text: w.replaceAll("-", " ").toUpperCase(),
          until: a320Audio.t + GPWS_HOLD_S,
          stop: url && !alarms.board.quiet("a320-gpws") ? sound.playSample(url, { bus: "alerts", id: "a320-egpws" }) : () => {},
        };
      }
    }
    // (on from its first call to a moment after its last: its words written, the A320's other alarms held under it)
    if (a320Audio.gpws && a320Audio.t < a320Audio.gpws.until) alarms.raise("a320-gpws", { text: a320Audio.gpws.text });
    else a320Audio.gpws = null;
    return voices;
  };
  // (the player's silence: the A320's own buttons pressed — its red and amber lights out —, its EGPWS's recording stopped)
  alarms.onSilence = (ids) => {
    // (the Shuttle's master alarm: its buttons out)
    camera.orbiterSilence();
    if (ids.includes("a320-gpws")) a320Audio.gpws?.stop();
    if (ids.includes("a320-crc")) ecamPress(camera, "masterWarn");
    if (ids.includes("a320-chime")) ecamPress(camera, "masterCaut");
  };
  const alarmStrip = new AlarmStrip({ silence: () => alarms.silence() });
  document.body.append(deckMarker.el);
  // (one bag for the deck and the systems: its switches, the systems' buses, its displays — controller/a320.ts)
  deckPoser.props = Object.assign(camera.a320Props, deckPoser.props);
  /** the A320's displays (src/a320/du), made with the deck's first look */
  /** the F-35's flight controls' inputs this frame (the network sends its commands — ui/netsession.ts) */
  /** the F-35's panoramic cockpit display (src/f35/pcd.ts) */
  const jetPcd = new Pcd();
  // (EVA — V10: the page's part of going out on foot, whatever the way — the character calls it; the controller lets its own go)
  camera.onEva = (to) => {
    if (to !== "foot") return;
    jetPcd.eots.gaze = false;
    jetPcd.eots.hmd = false;
    if (renderer.issViewNow) {
      renderer.issViewNow = null;
      settings.issView = "off";
    }
  };
  /** the display's parts drawn, not yet sent to its texture; when it was last sent [ms] */
  /** its CPU cost each frame it is shown (__bh.pcd.stats): the data, the drawing, the upload */
  const pcdStats = {
    frames: 0,
    draws: 0,
    ms: 0,
    max: 0,
    /** of which the upload (the copy, the mips), the data read (the alerts, pcdData) */
    up: 0,
    read: 0,
    reset() {
      this.frames = this.draws = this.ms = this.max = this.up = this.read = 0;
    },
  };
  /** the mission's marks, and every carrier at sea */
  const chartMarks = () => {
    const marks = camera.missionMarks();
    for (const k of camera.carrierNow())
      if (!marks.some((m) => m.kind === "carrier" && Math.abs(m.lat - k.P.lat) < 1e-3))
        marks.push({ kind: "carrier", lat: k.P.lat, lon: k.P.lon, hdg: (k.sp.heading * 180) / Math.PI, label: k.sp.kind });
    return marks;
  };
  // on foot (PLAN-CARTES-AAA C7): the way walked, the place walked to — the chart's, the minimap's, the compass's
  const foot = {
    body: "",
    trail: [] as import("./controller/owntrack").TrackPoint[],
    goal: null as { lat: number; lon: number; name: string } | null,
  };
  /** Each frame on foot: a point of the trail every 2 m (a jump: afresh), the goal reached said and let go; off foot, all forgotten. */
  const footStep = () => {
    const p = camera.character.place();
    if (!p || p.body !== foot.body) {
      foot.trail = [];
      foot.goal = null;
      foot.body = p?.body ?? "";
    }
    if (!p) return;
    const last = foot.trail.at(-1);
    const moved = last ? greatCircle(last.lat, last.lon, p.lat, p.lon, p.radiusM).dist : Infinity;
    if (moved > 200) foot.trail = [];
    if (moved > 2) {
      foot.trail.push({ lat: p.lat, lon: p.lon, alt: p.altM, t: camera.trailT });
      if (foot.trail.length > 1500) foot.trail.splice(0, 300);
    }
    const g = foot.goal;
    if (g && greatCircle(p.lat, p.lon, g.lat, g.lon, p.radiusM).dist < 5) {
      foot.goal = null;
      panel.toast(tr({ fr: `Arrivé : ${g.name}`, en: `There: ${g.name}` }));
    }
  };
  const footChart = (): import("./ui/jetmap").JetMapData | null => {
    const p = camera.character.place();
    if (!p || !CHARTED.has(p.body)) return null;
    const craft = flightHud.ground.localPlace()?.vessel ?? null;
    return {
      ...(p.body === "miller" ? { tSec: planetFrame("miller", camera.nowTime(), settings.spin, settings.massSolar).tSec } : {}),
      ...{ radiusM: isTheirs(p.body) ? p.radiusM : undefined },
      ...{ body: p.body as ChartBody, lat: p.lat, lon: p.lon, alt: p.altM, agl: p.aglM, hdg: (p.viewDeg * Math.PI) / 180, gs: p.speedMs },
      ...{ foot: true, space: false, editable: false, pred: [], tracks: [], appr: null, team: [], trail: foot.trail },
      route: foot.goal ? [{ ...foot.goal, active: true }] : [],
      points: craft ? [{ ...craft, name: VESSELS[fleet.active].name, col: "#ffc85a" }] : [],
    };
  };
  const footPlace = (action: "walk" | "forget" | "stand", name: string, lat: number, lon: number) => {
    if (action === "stand") {
      const why = camera.character.start(camera.character.body, lat, lon);
      if (why) return void panel.toast(why);
      foot.trail = [];
      touch();
      return void panel.toast(name);
    }
    foot.goal = action === "walk" ? { lat, lon, name } : null;
    panel.toast(action === "walk" ? `${tr({ fr: "But", en: "Goal" })} · ${name}` : tr({ fr: "But oublié", en: "Goal forgotten" }));
  };
  const flightHud: FlightHud = new FlightHud(settings, {
    // (the tactical map — ui/jetmap.ts, PLAN-RADAR-AAA RD15: the craft over the Earth in its air, its trace, its path
    // ahead, its plan, the airfields, the picture)
    jetMap: (): import("./ui/jetmap").JetMapData | null => {
      if (camera.character.active) return footChart();
      // (a helicopter: on the ground too — it goes where its map says)
      const heli = camera.piloting ? camera.heliNow() : null;
      // (another player's craft looked at: placed, not flown — his place on the map all the same, not ours where we left it)
      // (PLAN-CARTES-AAA C3: any craft over the Earth — flying, rolling, parked, in orbit —; before, in its air alone)
      if (!camera.piloting) return null;
      const g = camera.geoNow();
      if (!g) {
        // (the Moon, Mars: their own chart — C7)
        const o = flightHud.chartOver();
        if (!o || o.body === "earth" || o.alt > 1e7) return null;
        return {
          ...{ radiusM: o.radiusM, tSec: o.tSec },
          ...{ body: o.body, lat: o.lat, lon: o.lon, alt: o.alt, agl: o.agl, hdg: o.hdg, gs: o.gs, space: true, editable: false },
          ...{ pred: [], tracks: [], route: [], appr: null, team: [] },
          trail: o.past.map((p, t) => ({ ...p, alt: 12_000, t })),
          orbit: { ahead: o.ahead, plan: o.plan, points: o.points },
        };
      }
      if (g.alt > 3e6) return null;
      const orbiting = !camera.airFlight.inAir && !heli && !camera.landed && !camera.ourLanded && !camera.rolling && g.alt > 60_000;
      const att = camera.attitudeNow() as { heading?: number };
      const N = camera.nav;
      const active = N.last.l?.active ?? -1;
      // (the path ahead: some 1.5 times the range's crossing, 30 s at least, 10 min at most)
      const R = flightHud.tacRangeKm() * 1000;
      const ahead = Math.min(600, Math.max(30, (1.5 * R) / Math.max(g.gs, 60)));
      return {
        lat: g.lat,
        lon: g.lon,
        alt: g.alt,
        hdg: att.heading !== undefined && Number.isFinite(att.heading) ? att.heading : g.track,
        gs: g.gs,
        trail: camera.ownTrack.pts,
        pred: orbiting || g.gs < 2 ? [] : camera.ownPrediction(ahead, ahead > 120 ? 10 : 5),
        vs: g.vs,
        orbit: orbiting ? flightHud.chartOver() : null,
        space: isSpacecraft(fleet.active),
        editable: !camera.followsOther && !heli?.to,
        marks: chartMarks(),
        tracks: camera.picture?.tracks ?? [],
        trailT: camera.trailT,
        // (W13e — the team and their targets: the map's lines, its track cards' buttons)
        team: camera.teamMembers().map((m) => ({ id: m.id, name: m.name, target: m.target?.target ?? null })),
        // (a helicopter flying itself: the place it goes to, or round)
        route: heli?.to ?? N.route.wps.map((p, k) => ({ lat: p.lat, lon: p.lon, name: p.name, active: k === active })),
        // (the A320's taxi route left — controller/a320taxi.ts)
        taxi: camera.a320Taxi?.route?.pts.slice(camera.a320Taxi.cue?.i ?? 0),
        // (the approach engaged or chosen — PLAN-APPROCHES AP4; drawn as the player's setting asks, AP8)
        appr: settings.approachPathOnMap ? camera.approachMapData() : null,
      };
    },
    // (the tactical map's approaches — PLAN-APPROCHES AP4: the same actions as the MCDU, TARS and the crew)
    approachAction: (action, field, arg) => {
      const said =
        action === "arm"
          ? camera.ilsStart(field)
          : camera.approachSelect(
              action === "choose"
                ? { field, approach: arg ?? "auto" }
                : action === "end"
                  ? { field, rwy: arg ?? "auto", approach: "auto" }
                  : action === "auto"
                    ? { field, rwy: "auto", approach: "auto" }
                    : { via: action === "vectors" ? "none" : "auto" },
              t("map"),
            );
      panel.toast(said);
    },
    // (a place of the tactical map — PLAN-CARTES-AAA C2 —: the mission map's « Fly to », or one point more at the plan's end)
    placeAction: (action, name, lat, lon) => {
      if (action === "walk" || action === "forget" || action === "stand") return footPlace(action, name, lat, lon);
      if (action === "go") return void panel.toast(camera.routeFlyTo(name, lat, lon));
      if (action === "land") {
        // (a spacecraft: the place its entry aims at, the computer's LAND page opened on it)
        const body = flightHud.chartOver()?.body ?? "earth";
        camera.entrySite = { body, name, lat, lon };
        flightHud.showTablet();
        tablet.setPage("computer");
        flightComputer.openTab("land");
        return void panel.toast(`${tr({ fr: "Site d'atterrissage", en: "Landing site" })} · ${name}`);
      }
      flightHud.tacMap.plan?.addPlace(lat, lon, name);
      panel.toast(tf("{0} added to the flight plan", name));
    },
    fieldCard: (f) => camera.approachCard(f),
    prefChanged: () => scheduleUrlSave(),
    selectTrack: (id) => {
      const said = camera.pictureSelect(id);
      if (said) panel.toast(said);
    },
    // (W13e — the tactical map's track card: the same calls as the PCD's TEAM page, the wheel's, TARS's)
    assignTarget: (member, target) => {
      const said = member === null ? (target === null ? camera.assignAuto() : camera.assignClear()) : camera.assignTarget(member, target);
      if (said) panel.toast(said);
    },
    // (an airfield's card on the tactical map: to the flight plan — the tool's add, by its code anywhere in the
    // world —, flown direct to it at once if asked)
    fieldAction: (action, f) => {
      const code = f.icao || f.ident;
      const P = flightHud.tacMap.plan;
      if (action === "add" && P) {
        P.add(fieldPoint(f));
        return void panel.toast(tf("{0} added to the flight plan", code));
      }
      const T = tarsTools.find((x) => x.name === "flight_plan");
      if (!T) return;
      const at = camera.nav.last.l?.active ?? 0;
      void Promise.resolve(T.run({ action: "add", query: code, index: at } as never, new AbortController().signal))
        .then(() => T.run({ action: "direct", index: at } as never, new AbortController().signal))
        .then(() => panel.toast(tf("Direct {0}", code)))
        .catch((e) => panel.toast(String((e as Error).message ?? e)));
    },
    hold: pilotHold,
    auto: pilotAuto,
    sas: pilotSas,
    warp,
    mount: setMount,
    spectator: () => setSpectator(!camera.spectating),
    assist: () => toggleAssist(),
    hubWarp: toggleAutoWarp,
    spectatorGoTo: (b: Target) => {
      camera.setSpectatorFollow(false);
      const why = goTo(b);
      if (why) panel.toast(why);
    },
    spectatorFollow: (on: boolean) => {
      camera.setSpectatorFollow(on);
      panel.toast(
        camera.spectatorFollow
          ? t("Following the ship: the camera carried with it")
          : t("Free: the camera stays where it is — away to the planets (the keys' speed grows with the distance)"),
      );
    },
    roll: pilotRoll,
    sound: () => toggleSound(),
    vessel: (id) => {
      settings.vessel = id;
      refreshGui();
      scheduleUrlSave();
    },
    // (13 Dec 2026, Sam: the drone flown — the bar's craft menu lists its models, its name the model's)
    droneModel: () => (camera.piloting && fleet.active === "drone" ? (camera.droneRun?.craft.dronePreset ?? null) : null),
    droneModelSet: (id) => panel.toast(droneModelTake(id)),
    camera: () => {
      camPanel!.toggle();
      syncCameraButton();
    },
    addNodeAt: (t) => {
      camera.addNode(Math.max(t - sim.time, 1e-3));
      touch();
    },
    speedMode: () => {
      camera.speedMode = camera.speedMode === "orbit" ? "target" : "orbit";
      panel.toast(camera.speedMode === "target" ? tf("Speed relative to {0}", BODY_NAMES[settings.target]) : t("Speed in orbit"));
    },
    select: (b) => {
      if (camera.selectTarget(b as Target, { focus: false })) panel.toast(tf("Target: {0}", BODY_NAMES[settings.target]));
    },
    lookAhead: () => {
      panel.toast(camera.resetShipView());
      refreshGui();
    },
    undock: () => camera.undock(),
    dockFilm: { on: () => (canFilm(camera) ? dockFilmed(camera) : null), toggle: () => dockFilmKey() },
    refuel: () => panel.toast(camera.refuelFromDocked()),
    throttle: (t) => {
      if (camera.pilot.auto !== "none") pilotAuto(camera.pilot.auto); // taking the throttle ends the autopilot
      camera.pilot.throttle = t;
    },
    planOur: (kind, arrival, altKm, retKm) => {
      panel.toast(t("Planning… (aiming the n-body paths)"));
      void camera.planOurs(kind, arrival, altKm, retKm).then((m) => m && panel.toast(m));
    },
    align: (goal) => panel.toast(camera.planAlign(goal)),
    addNode: () => camera.addNode(),
    nudge: (i, dv, dt) => camera.nudgeNode(i, dv, dt),
    deleteNode: (i) => camera.deleteNode(i),
    clearPlan: () => camera.clearPlan(),
    pathInView: togglePathInView,
    tools: () => toolsWin.toggle(),
    hudKind: () => keyActions.hudKind(new KeyboardEvent("keydown")),
    key: (a, arg) => keyActions[a]?.(new KeyboardEvent("keydown"), arg),
    execute: () => pilotAuto(camera.transfer || camera.pilot.auto === "transfer" ? "transfer" : "node"),
  });
  flightHud.ground.localPlace = () => {
    const ch = camera.character;
    const body = ch.active ? ch.body : (camera.ourLanded?.body ?? (camera.landed ? camera.local?.F.id : null));
    if (!body) return null;
    const geo = (q: [number, number, number]) => {
      const g = cartToGeodetic(WGS84_A, body === "earth" ? WGS84_F : 0, q);
      return { lat: (g.lat * 180) / Math.PI, lon: (g.lon * 180) / Math.PI };
    };
    const sb = solarBody(body);
    const frame = sb ? null : planetFrame(body, sim.time, settings.spin, settings.massSolar);
    const pose = camera.activePoseNow();
    const shipPlace = () =>
      pose && (camera.ourLanded?.body === body || camera.local?.F.id === body)
        ? geo(
            frame
              ? (toLocal(frame, pose.X, [0, 0, 0]).xi.map((v) => v * frame.mPerM) as [number, number, number])
              : (toBodyFixed(body, pose.X, sim.time).map((v) => v * M_METRES) as [number, number, number]),
          )
        : null;
    const radiusM = sb ? sb.radius * M_METRES : frame!.R * frame!.mPerM;
    const point = ch.active ? geo(ch.q) : (shipPlace() ?? (camera.local ? geo(camera.local.L.xi) : null));
    if (!point) return null;
    return {
      ...{ body, radiusM, ...point },
      // (on foot, the craft by its way aboard: where the compass leads; sought when a map asks)
      get vessel() {
        return ch.active ? (ch.access() ?? shipPlace()) : null;
      },
      contact: body === "earth" ? renderer.earthScenery.contact : null,
    };
  };
  /** On foot, the way back aboard; the craft's own place when it has none here. */
  const wayAboard = (): { m: number; deg: number } | null => {
    const A = camera.character.access();
    if (A) return A;
    const p = camera.character.place(),
      v = p && flightHud.ground.localPlace()?.vessel;
    if (!v) return null;
    const g = greatCircle(p.lat, p.lon, v.lat, v.lon, p.radiusM);
    return { m: g.dist, deg: g.bearingDeg };
  };
  let localMapAt = 0;
  // the flown drone's OSD (ui/drone-osd.ts, PLAN-DRONE-SIM-AAA DS2e): in place of the flight HUD while the drone is flown
  const droneOsd = new DroneOsd();
  // the on-foot HUD (ui/foothud.ts, PLAN-MODES-AAA M5): the compass, the place, the minimap
  const footHud = new FootHud({
    place: () => camera.character.place(),
    craft: wayAboard,
    marks: () => {
      const ch = camera.character;
      const out: CompassMark[] = [];
      const time = camera.nowTime();
      const sky = (id: string, label: string, col: string) => {
        if (id === ch.body || !solarBody(id)) return;
        const a = ch.skyAzEl(ourState(id, time).pos);
        if (a) out.push({ id, label, az: a.az, col, below: a.el < 0 });
      };
      sky("sun", t("SUN"), "#ffe08a");
      if (ch.body === "earth") sky("moon", t("MOON"), "#dfe6f0");
      if (settings.target !== "sun" && settings.target !== "moon")
        sky(settings.target, (BODY_NAMES[settings.target] ?? settings.target).toUpperCase(), "#7cd6ff");
      return out;
    },
    local: () => {
      const p = flightHud.ground.localPlace?.();
      return p ? { ...p, ...(p.body === "earth" && p.contact ? {} : flightHud.ground.atlas(p.body)) } : null;
    },
    chart: (cv, zoom) => {
      const d = footChart();
      return d ? flightHud.tacMap.mini(cv, d, zoom) : null;
    },
    goal: () => foot.goal,
    bodyName: (id) => BODY_NAMES[id as Target] ?? id,
    openMap: () => {
      if (!flightHud.mapView) flightHud.toggleMapView();
    },
  });

  // the flight computer, over the full-screen map (ui/fc/computer.ts)
  let openMissions = () => {};
  const flightComputer = new FlightComputer({
    air: () => airPrograms(camera),
    shut: () =>
      isSpacecraft(fleet.active)
        ? null
        : tf("{0}: no orbit to compute — this computer is a spacecraft's. It opens again aboard one.", VESSELS[fleet.active].name),
    context: () => camera.fcContext(),
    kerr: () => {
      if (!camera.piloting || camera.fcContext()) return null;
      const cam = cameraFrame(settings);
      return cam.region === "hole" ? { r: cam.r, target: settings.target } : null;
    },
    lowThrust: () => settings.engine === "crew",
    kerrPlan: (kind, r) => {
      camera.transfer = null;
      const note = camera.planTransfer(kind === "circular" ? "orbit" : kind === "target" ? "star" : "wormhole", r ?? 30);
      return { ok: !!camera.transfer, note };
    },
    flyTransfer: () => {
      if (camera.pilot.auto !== "transfer") pilotAuto("transfer");
    },
    kerrInfo: () => camera.fcKerrInfo(),
    kerrOp: (kind, x) => camera.fcKerrOp(kind, x),
    preview: (burns, note) => camera.fcPreview(burns, note),
    setPlan: (burns, note) => camera.fcSetPlan(burns, note),
    execute: () => camera.fcExecute(),
    clear: () => camera.fcClear(),
    plan: () => camera.fcPlan(),
    budget: () => camera.fcBudget(),
    sites: () => {
      const c = camera.fcContext();
      if (!c) return [];
      // (a place chosen on the chart: first, with the world's own)
      const own = sitesOf(c.body),
        at = camera.entrySite;
      return at && at.body === c.body && !own.some((q) => q.name === at.name) ? [at, ...own] : own;
    },
    site: () => camera.entrySite,
    siteTrack: (st) => camera.fcSiteTrack(st),
    setSite: (st) => (camera.entrySite = st),
    // (the hub's autopilots: engaged — never toggled off by a second engage —, the same code)
    engage: (a, now) => {
      // (circularize NOW: the trim where the ship is, not the burn at the next apsis)
      if (a === "circularize" && now) camera.ourCirc = { mode: "trim", spent0: camera.spent };
      if (camera.pilot.auto !== a) pilotAuto(a);
      return null;
    },
    disengage: () => {
      if (camera.pilot.auto !== "none") pilotAuto(camera.pilot.auto);
    },
    autoState: (a) => ({
      on: camera.pilot.auto === a || (a === "circularize" && camera.pilot.auto === "node" && !!camera.ourCirc),
      why: flightHud.autoWhy(a),
    }),
    launch: (altKm, incDeg) => {
      camera.launchGoal = { altKm, incDeg };
      if (camera.pilot.auto !== "takeoff") pilotAuto("takeoff");
      return null;
    },
    // (the Shuttle's own when none is asked: the orbit its guidance aims at)
    launchGoal: () => {
      const g = camera.launchGoal;
      return fleet.active === "shuttle" ? { altKm: g.altKm ?? ASCENT_GOAL.altKm, incDeg: g.incDeg ?? ASCENT_GOAL.incDeg } : { ...g };
    },
    missionTargets: () => camera.missionTargets(),
    missionPlan: (spec) => camera.missionPlan(spec),
    missionCommit: () => camera.missionCommit(),
    target: () => String(settings.target),
    say: (t) => panel.toast(t),
  });
  flightHud.attach(flightComputer.root);
  // (the map's bodies drawn on the tracer's GPU, with its maps)
  flightHud.mapGpu = renderer.mapGpuSource();
  // (made once a pass, kept in the frame recorded, the recording's while one is filmed — RV7: the film's runway aid was the live flight's)
  flightHud.future = (at) => recs.hudView("future", () => camera.futureView(at), at.join());
  flightHud.runway = () => recs.hudView("runway", () => camera.runwayView());
  flightHud.kerrApsides = () => {
    const k = camera.fcKerrInfo();
    return k && { rp: k.o.rp, ra: k.o.ra, fate: k.o.fate };
  };
  // (the planner — its key, its button —: the map, the flight computer's MISSION tab)
  flightHud.onPlanner = () => openMissions();
  openMissions = () => {
    if (!flightHud.mapView) flightHud.toggleMapView();
    flightComputer.show(true);
    flightHud.showTablet();
    tablet.setPage("computer");
    flightComputer.openTab("mission");
  };
  // the tablet (ui/tablet.ts): the map's left panel, the computer's and the ship's, the camera's, the
  // sky's and the log's pages
  // (an A320 failure happening — armed at V1, at the take-off, at random —: told; the ECAM shows it)
  // (its ground services and pushback's words — controller/a320ground.ts)
  camera.a320Said = (m) => panel.toast(m);
  camera.a320Failed = (id) => {
    const m = tf("Failure: {0}", t(failureById(id)?.name ?? id));
    panel.toast(m);
    gameLog.add("warn", m, sim.time);
  };
  const tablet = new Tablet(flightComputer.panel, {
    ship: () => rangerView(tools),
    // (a spacecraft's systems — ui/systemspage.ts, controller/systems.ts —; the A320's, its failures and checklists —
    // ui/a320page.ts)
    systems: () => {
      const space = new SystemsPage({
        info: () => camera.systemsInfo(),
        fix: (k) => camera.systemsFix(k),
        toast: (s) => panel.toast(s),
        ticks: camera.sysTicks,
      });
      const airliner = new A320Page({
        failures: () =>
          fleet.active === "a320" && camera.a320Fail
            ? {
                list: FAILURES.map((f) => ({ id: f.id, name: f.name, cat: f.cat })),
                active: [...camera.a320Fail.active],
                armed: [...camera.a320Fail.armed].map(([id, a]) => ({ id, when: (a.when.at ?? "now") as FailureWhen })),
              }
            : null,
        arm: (id, when) => {
          const F = camera.a320Fail;
          if (!F) return t("The A320's systems: fly the A320.");
          F.arm(id, when === "random" ? { at: "random", from: 30, to: 600 } : { at: when });
          return when === "now" ? tf("Failure: {0}", t(failureById(id)?.name ?? id)) : tf("Armed: {0}", t(failureById(id)?.name ?? id));
        },
        clear: (id) => {
          camera.a320Fail?.clear(camera.a320Props, id);
          return tf("Cleared: {0}", t(failureById(id)?.name ?? id));
        },
        clearAll: () => {
          camera.a320Fail?.clearAll(camera.a320Props);
          camera.a320Gravity = false;
          return t("Every failure cleared");
        },
        gravity: () => {
          camera.a320Gravity = true;
          return t("Gear gravity extension: the gear falls by its own weight");
        },
        marker: (p) => (deckMarker.at = p),
        setSdPage: (page) => {
          deckPoser.props["ecam/sd-page"] = page;
        },
        toast: (s) => panel.toast(s),
        // (on the ground: its services, its pushback — controller/a320ground.ts)
        ground: () =>
          fleet.active === "a320" && camera.a320 && (camera.rolling || camera.ourLanded)
            ? {
                on: [...(camera.a320Ground?.on ?? [])],
                fuel: camera.a320.fuel,
                target: camera.a320Ground?.fuelTarget ?? null,
                push: camera.a320Push?.phase ?? "idle",
              }
            : null,
        // (the fuel truck: to the FMS's block fuel, else full)
        service: (id) => camera.a320Service(id as ServiceId, camera.a320Fmgc?.fms.block ? camera.a320Fmgc.fms.block * 1000 : null),
        push: (c) => camera.a320PushCmd(c),
      });
      const root = document.createElement("div");
      return {
        el: root,
        live() {
          const v = fleet.active === "a320" ? airliner : space;
          if (root.firstChild !== v.el) root.replaceChildren(v.el);
          v.live();
        },
      };
    },
    camera: camPanel!,
    sky: skyPanel,
    log: gameLog,
    dateOf: (t) => fmtDate(t),
    // (the runway in reach, the craft on it; else the site the entry flies to, its end in service)
    approach: () => {
      const rw = camera.runwayView();
      if (rw) return { site: rw.site, craft: { along: rw.along, across: rw.across, agl: rw.agl } };
      const s = camera.entryRun?.site ?? camera.entrySite;
      return s ? { site: s.runway ? camera.runwayInUse(s) : s, craft: null } : null;
    },
  });
  // the top bar (ui/topbar.ts, PLAN-MODES-AAA M1): the app's one bar in every mode — the modes, the mode's
  // group (the ship's: the flight HUD's chips, clocks, craft and views), the time, the actions, TARS
  const topBar = new TopBar({ setMode: (m) => void setGameMode(m), tars: () => tarsPanel.toggle() });
  for (const e of topBar.orbs) tarsPanel.mirror(e);
  topBar.shipModes.append(flightHud.bar.modes);
  topBar.shipClocks.append(flightHud.bar.clocks);
  topBar.shipActs.append(flightHud.bar.acts);
  // the transport bar (ui/transport.ts): the time, in the top bar (compact flying: the HUD's clocks beside it)
  transport = new TransportBar({
    settings,
    time: () => sim.time,
    playPause: () => playPause(),
    warp,
    setWarp,
    realTime,
    record: () => toggleRecording(),
    recording: () => ({ on: recs.recorder.active, seconds: recs.recorder.seconds, frames: recs.recorder.count }),
    railsNote: () => camera.railsNote,
    nodeWarp: () => camera.nodeWarp || (camera.plan.nodes.length && settings.ship ? "plan" : ""),
    toggleAutoWarp,
    openTime: () => timePanel.open(),
  });
  transport.mount(topBar.time, false);
  // (an upright phone keeps only play on the bar: the date — whose window has the warp too — goes into ⋯ instead of out
  //  of reach; Sam's M8, PLAN-MENU-HAUT MH5. The live recording is not offered on a touch screen at all)
  {
    const el = transport.el.querySelector<HTMLElement>(`[data-testid="time-open"]`);
    if (el) topBar.yieldOnPhone({ id: "time-open", el, label: t("Date and time"), narrowPrio: 2 });
  }
  /** Starts or stops a recording (● on the time bar — PLAN-RENDU-VIDEO-AAA RV7, Sam's D6: « rec », « stop », then Render › Video films
   *  it at the quality chosen). */
  function toggleRecording() {
    if (renderer.offlineActive || studio.active) return panel.toast(t("A render is running"));
    if (recs.recorder.active) {
      void recs.stop().then(({ rec, saved, error }) => {
        renderDialog.takeChanged("recording");
        transport?.update(true);
        if (!rec) return panel.toast(t("Recording too short: nothing kept"));
        panel.toast(
          saved
            ? tf("Recording kept · {0} s — Render › Video films it", rec.seconds.toFixed(1))
            : tf("Recording kept for this session only · {0} s ({1})", rec.seconds.toFixed(1), error ?? ""),
        );
      });
    } else {
      recs.start();
      panel.toast(t("Recording — fly, look, change views as you like; ● again to stop"));
    }
    transport?.update(true);
  }
  // (the controller's news, onto the game's bus — game/events.ts — and from it to whoever shows them)
  camera.onPilotMessage = (text) => events.emit("pilotMessage", { text, t: sim.time });
  // (the flight's radio: a leader's orders heard, the wingmen's answers — F2, F3)
  // (its roles — I4 —: each in its voice, named in the subtitles — a wingman, Darkstar, Mother, Paddles —; ours about our
  // own craft heard by the room's pilots too)
  camera.onRadio = (text, role) => {
    // (a launch's calls are about its instant: with the time sped up, the ones it has left behind are not said)
    // (nor heard without a radio: the Shuttle's cut by its crew — src/shuttle/radios.ts)
    if (role === "mission" && !camera.houstonHears()) return;
    if (role === "launch" || role === "mission") return voice.say({ text, speaker: role, priority: 1, radio: true, ttl: 5000 });
    if (settings.f35RadioRoles === false) return voice.say({ text, speaker: "tower", priority: 2 });
    const r = role ? { role, text } : roleOfLine(text);
    // (a wingman's, Darkstar's in a fight: over with it)
    const fight = !!camera.combat && (r.role === "wingman" || r.role === "awacs");
    voice.say({
      ...{ text: r.text, speaker: r.role, priority: r.role === "lso" ? 1 : 2, radio: r.role !== "tower" },
      ...(fight ? { about: "fight" as const } : {}),
    });
    netSession.radio(r.role, r.text);
  };
  camera.onAirEntry = () => events.emit("airEntry", { t: sim.time });
  camera.onCraftLost = (why) => events.emit("craftLost", { why, t: sim.time });
  // (the flight's end graded — game/report.ts —: the HUD's card, a line in the journal)
  camera.onFlightReport = (r) => {
    // (earned by our craft held while another player is followed: its card at our return)
    if (r) ownLoss.show("report", tf("{0}: {1}/20", r.title, r.score.toFixed(1)), () => flightHud.showReport(r));
    else flightHud.showReport(null);
    if (r) {
      lastReport = r;
      tarsEvent({ kind: "report", to: r.letter, detail: `${r.title} — ${r.score.toFixed(1)}/20` });
    }
    lastGrade = r?.letter ?? null;
    // (TARS's word on the landing, sometimes)
    if (r && settings.tarsRemarks && (r.letter === "A" || r.letter === "F")) {
      const w = tars.remark(r.letter === "A" ? "landed-A" : "landed-F", performance.now(), tarsPersonality());
      if (w) voice.say({ text: w, speaker: "tars", priority: 3, ttl: 20_000 });
    }
    if (!r) return;
    gameLog.add("info", `${r.title} — ${r.letter} (${r.score.toFixed(1)} / 20)`, sim.time);
    // (told to the room — PLAN-VAISSEAUX N4: its board)
    netSession.shareReport(r);
  };
  events.on("pilotMessage", ({ text, t }) => {
    // (the journal's line the pilot's, below — not the toast's too)
    panel.toast(text, { log: false });
    cockpitScreens.message(text);
    gameLog.add(told(text) === "crashed" ? "warn" : "pilot", text, t);
  });
  // the keys that matter now (ui/keyhints.ts), from the flight's phase
  const keyHints = new KeyHints();
  // the flight's phase (game/phase.ts): its changes in the journal
  const phaseWatch = new PhaseWatcher((from, to) => events.emit("phase", { from, to, t: sim.time }));
  events.on("phase", ({ from, to, t }) => {
    if (from) gameLog.add("phase", phaseText(to), t, { from, to });
    if (from && to?.stage && from.stage !== to.stage)
      tarsEvent({ kind: "phase", from: from.stage ?? "", to: to.stage, detail: phaseText(to) });
    flightHud.phase = to;
  });
  // the automatic Interstellar mission (a preset starts it; Esc hands the controls back)
  let hudDensity: number | null = null;
  const mission = new Mission(settings, camera, (t) => panel.toast(t));
  sim.mission = mission;
  mission.onEnd = () => {
    if (hudDensity !== null) flightHud.setDensity(hudDensity);
    hudDensity = null;
  };
  mission.onStart = () => {
    hudDensity = flightHud.density;
    flightHud.setDensity(2); // clean: the view, the captions, the warnings
  };
  const flying = () => camera.piloting && !camera.cinematic && !renderer.offlineActive && !camera.character.active;
  // (flying, the panel leaves M — the map — and any key the flight binds: on QWERTY ⇧M is the NAV's, it both toggled the NAV and
  // opened the settings before 13 Nov 2026 — audit FX-13, Sam's choice: the flight first; on AZERTY ⇧M is free and opens them)
  panel.flightKeys = (e) =>
    ((flying() || camera.character.active) && (e.key === "m" || e.key === "M") && !e.shiftKey) ||
    (flying() && matchKey(e, true, false, effectiveBindings())?.layer === "flight");
  camera.mapPad = (pad, dt) => flightHud.padStep(pad, dt);
  camera.onPadAction = (a) => {
    if (renderer.offlineActive) return;
    if (camera.character.active) {
      if (a === "focus") camera.character.jump();
      else if (a === "rotation") {
        const error = camera.character.board();
        if (error) panel.toast(error);
      } else if (a === "settings") (pauseMenu ??= makePauseMenu()).open();
      else if (a === "recentre") camera.character.yaw = 0;
      else if (a === "dpadUp") camera.character.zoom(-120);
      else if (a === "dpadDown") camera.character.zoom(120);
      touch();
      return;
    }
    // (out of the craft only when one is flown and set down: a scene's tripod on the ground keeps a rest too — Y
    // turns its view there, as anywhere)
    if (a === "rotation" && camera.piloting && (camera.ourLanded || camera.landed)) {
      const error = camera.character.disembark();
      if (error) panel.toast(error);
      touch();
      return;
    }
    if (flying()) {
      // in the Ranger: A SAS, B cut the engine, X prograde, Y retrograde, R3 look ahead
      const pa: Partial<Record<typeof a, () => void>> = {
        focus: pilotSas,
        gravity: () => (camera.pilot.throttle = 0),
        auto: () => pilotHold("prograde"),
        rotation: () => pilotHold("retrograde"),
        recentre: () => camera.setLook(0, 0),
        dpadUp: () => setMount(mountKeys()[(mountKeys().indexOf(settings.shipMount as Mount) + 1) % mountKeys().length]!),
        dpadDown: () =>
          setMount(mountKeys()[(mountKeys().indexOf(settings.shipMount as Mount) + mountKeys().length - 1) % mountKeys().length]!),
      };
      if (pa[a]) {
        pa[a]!();
        touch();
        return;
      }
    }
    switch (a) {
      case "focus":
        // fly the view to the target (framed), like a double-click on it
        if (view() !== "orbit" && !camera.gravity) setView("orbit", false);
        camera.selectTarget(settings.target, { frame: !camera.gravity });
        break;
      case "gravity":
        setView(view() === "fall" ? "free" : "fall");
        break;
      case "auto":
        cinematic("orbit");
        break;
      case "rotation":
        nextView(1);
        break;
      case "prevTarget":
        nextTarget(-1);
        break;
      case "nextTarget":
        nextTarget(1);
        break;
      case "recentre":
        camera.resetView();
        break;
      case "time":
        playPause();
        break;
      case "settings":
        // (Start: the pause menu, as in any game — the settings are in it)
        (pauseMenu ??= makePauseMenu()).open();
        break;
    }
    touch();
  };
  // connection toasts only for real changes: Safari hands a pad over from one internal provider to
  // another (a disconnect immediately followed by a connect), which must not read as "disconnected"
  let padWas = camera.pad.connected;
  let padTimer = 0;
  const padChanged = () => {
    clearTimeout(padTimer);
    padTimer = window.setTimeout(() => {
      const now = camera.pad.connected;
      if (now === padWas) return;
      padWas = now;
      if (now) {
        const id = camera.pad.list()[0]?.id.replace(/\s*\(.*\)\s*$/, "") || t("gamepad");
        panel.toast(tf("Controller connected — {0} · ? for the buttons", id));
        camera.pad.rumble(0.2, 0.4, 120);
      } else panel.toast(t("Controller disconnected"));
      touch();
    }, 900);
  };
  addEventListener("gamepadconnected", padChanged);
  addEventListener("gamepaddisconnected", padChanged);
  camera.pad.hid.onChange = padChanged;
  async function connectController() {
    try {
      if (!(await camera.pad.hid.request())) panel.toast(t("No controller chosen"));
    } catch (e) {
      panel.toast(tf("Could not open the controller: {0}", (e as Error).message));
    }
  }

  // Unified strict release (Sam's decision A2 — Lots S1/S2/S3): Backspace / Pause / 3D AP OFF / TARS release
  // stops EVERY active automation, cinematic, voyage, recovery, and airport broadcast mode.
  // PLAN-SCANNER-AAA SC0 — the scanner (scanner/state.ts): its state, the key's gestures; its mode the setting's (one authority:
  // `settings.scannerMode`, written by the wheel, the Settings, `__bh.scanner` and TARS alike — scannerApi)
  const scanner = new Scanner();
  const scanGesture = new ScanGesture();
  const setScanMode = (m: ScanMode) => {
    scanner.setMode(m);
    if (settings.scannerMode === m) return;
    settings.scannerMode = m;
    onSettingsChange(["scannerMode"]);
    refreshGui();
    scheduleUrlSave();
  };
  /** the scanner's verbs — the key, the wheel, `__bh.scanner`, TARS: the same actions */
  // (SC7: the scanner's sounds — the key's, __bh's and TARS's alike; the setting's)
  const scanCue = (cue: "scan-pulse" | "scan-on" | "scan-off") => {
    if (settings.scannerSound) sound.play(cue, SCAN_MODES.indexOf(scanner.mode));
  };
  const scannerApi = {
    pulse(mode?: ScanMode) {
      if (mode) setScanMode(mode);
      scanner.pulse(performance.now(), settings.scannerMode);
      scanCue("scan-pulse");
    },
    hold(on: boolean, mode?: ScanMode) {
      if (mode) setScanMode(mode);
      const was = scanner.snapshot(performance.now()).held;
      scanner.hold(performance.now(), on, settings.scannerMode);
      if (on !== was) scanCue(on ? "scan-on" : "scan-off");
    },
    mode(m: ScanMode) {
      setScanMode(m);
    },
    stop() {
      scanner.stop(performance.now());
    },
    // (drawn: the renderer's pass dispatched at the last frame; ready: its pipeline compiled — SC1)
    state: () => ({
      ...scanner.snapshot(performance.now()),
      drawn: renderer?.scanDrawn ?? false,
      ready: renderer?.scanPass?.ready ?? false,
      // (SC3, SC6: the load mode's tiles counted, the space mode's figures — at their last frame)
      load: renderer?.scanLoad ?? null,
      space: renderer?.scanSpace ?? null,
      // (SC2, SC4, SC5: what its samples read back — the aimed point, the summits and buildings found; SC3, SC4: the strip's facts)
      ...scanReadout(),
    }),
    /** a lever of measure: the pulse held at k (its run's share) — repeatable captures; null: its clock */
    pose(k: number | null) {
      scanPose = k;
    },
  };
  let scanPose: number | null = null;
  const releaseControls = () => {
    // (another player followed: our own craft in our hands first — it is the one whose automatisms are cut)
    toolsHeld?.back();
    mission.stop(t("Mission stopped — you have the controls"));
    // (the scanner's held scan off too — Backspace cuts every automatism: PLAN-SCANNER-AAA §2)
    scannerApi.stop();
    // (the flight's part — the hold, the autopilot, the recoveries, an aircraft's own modes: controller/release.ts, every
    // craft, proved by the explorer — tests/verify/vessel-explore.test.ts, V6)
    const let_ = camera.releaseFlight();
    // (the camera's part — the cinematics, the voyages, the travel, the airport's director: controller/release.ts, proved by the
    // explorer — tests/verify/camera-release-explore.test.ts, V10 lot 12)
    camera.releaseCamera();
    // (a GIS track played — PLAN-DRONE-AAA D2 —: stopped, the camera left where it stands)
    droneStop();
    // (the on-board computer's programs: their commands refused until the pilot turns to it again — obc/authority.ts)
    pupitre.pilotTakes();
    if (obc.pilotTakes()) let_.push(t("the on-board computer's commands"));
    if (let_.length) panel.toast(tf("You have the controls — {0} off", let_.join(", ")));
  };
  // the controls screen (ui/controls-screen.ts): from the pause menu, back to it
  /** where the keys' screen goes back to: the pause, or the player's settings when opened from them */
  let controlsBack = () => (pauseMenu ??= makePauseMenu()).open();
  const controlsScreen: ControlsScreen = new ControlsScreen({
    help: () => actions["btn-help"]!(),
    pads: () => padsScreen.open(() => controlsScreen.open()),
    back: () => controlsBack(),
    toast: (t) => panel.toast(t),
  });
  // the player's settings (ui/settings/player.ts, PLAN-TITRE-AAA E9): the screen of the settings a player changes —
  // the panel's drawer, every control, is the Lab now (⇧M, its LAB ›, the search)
  // the Circuit Playground panel (src/pupitre, docs/PLAN-PUPITRE-CPX.md): nothing of it runs without a board, the settings' or the real one
  const pupitre = makePupitre({
    camera,
    settings,
    telemetry: () => obc.telemetry(),
    page: () => ({
      title: titleScreen.isOpen,
      // (its own screen open: what it shows is the game under it)
      menu: !pupitre.drawn && (playerSettings.isOpen || controlsScreen.isOpen || padsScreen.isOpen),
      paused: !pupitre.drawn && (!!pauseMenu?.isOpen || session.paused),
      photo: !!photoMode?.isOpen,
      inRoom: !!netPanel.net?.room,
      players: netPanel.net?.room?.members.length ?? 0,
    }),
    key: (a, arg) => keyActions[a]?.(new KeyboardEvent("keydown"), arg),
    cockpit: (id) => cockpitAct(cockpitDeps, id),
    menu: menuKey,
    tools: () => tarsTools,
    closed: () =>
      renderer.offlineActive
        ? t("An offline render is running: stop it first")
        : pupitre.drawn
          ? t("The game is paused: close the settings to fly")
          : null,
    toast: (s) => panel.toast(s),
    setBright: (v) => panel.setValue("pupitreBright", v),
  });
  if (settings.pupitre) void pupitre.resume();
  // Settings › Offline (I8b): the storage, the automatic cache, the zones — the position now its adding's default
  const offlineTab = new OfflineTab({
    pwa: () => (pwa.registration ? pwa : null),
    units: () => unitsFor(settings),
    here: () => {
      const g = camera.geoNow();
      return g && g.alt < 50_000 ? { lat: g.lat, lon: g.lon } : null;
    },
    showOnMap: (p) => {
      playerSettings.close();
      atlas.open({ body: "earth", place: { body: "earth", lat: p.lat, lon: p.lon, name: p.name } });
    },
    toast: (s) => panel.toast(s),
  });
  const playerSettings: PlayerSettings = new PlayerSettings({
    offline: offlineTab,
    settings,
    defaults: defaultSettings,
    set: (key, value) => panel.setValue(key, value),
    setQuality: (q) => panel.setQuality(q),
    quality: () => panel.qualityNow(),
    lab: (query) => panel.openLab(query),
    controls: () => {
      controlsBack = () => {
        controlsBack = () => (pauseMenu ??= makePauseMenu()).open();
        playerSettings.reopen("controls");
      };
      controlsScreen.open();
    },
    pads: () => padsScreen.open(() => playerSettings.reopen("controls")),
    connectController: HidPads.supported ? () => connectController() : undefined,
    // (DS6: the drone's profiles and Betaflight's diff — its handle, made later in this module)
    drone: () => droneHandle ?? null,
    pupitre,
    // (in a room the common clock does not stop: nothing held — the session's own rule, game/session.ts)
    hold: (on) => {
      session.holdPause("settings", on);
      touch();
    },
    toast: (s) => panel.toast(s),
  });
  panel.searchKey = () => {
    playerSettings.openSearch();
    return true;
  };
  // the language changed in place (PLAN-TITRE-AAA E9b): the menus redraw themselves, the Lab is built again; the HUD
  // and the panels built before keep the other one until the page's next load — said once the game is there
  onLangChange(() => {
    panel.relabel();
    if (firstFrame) panel.toast(t("The menus are in this language now; the HUD and the panels already built follow at the next load"));
  });
  // the controllers screen (ui/pads-screen.ts — PLAN-HOTAS H4): from the controls screen, back to it
  // (an FPV radio plugged in — input/radios.ts, DS3 —: its calibration the controllers' screen's, its reading the drone's below)
  const radios = new RadioControls();
  const padsScreen = new PadsScreen({
    pads: camera.padControls,
    radios,
    back: () => controlsScreen.open(),
    toast: (t) => panel.toast(t),
  });
  // (made at its first opening: the game's tools are built further down)
  let pauseMenu: PauseMenu | null = null;
  const makePauseMenu = () =>
    new PauseMenu({
      tools,
      hold: (on) => {
        session.holdPause("pause", on);
        touch();
      },
      engaged: () => mission.active || camera.pilot.hold !== "none" || camera.pilot.auto !== "none" || !!camera.cinematic,
      release: releaseControls,
      activeActivity: () => {
        if (camera.mission) return camera.mission.run.spec.title;
        if (camera.combat) return tr(camera.combat.def.title);
        if (camera.course) return tr({ fr: "Leçon de vol", en: "Flight lesson" });
        if (camera.spaceMission) return tr({ fr: "Mission spatiale", en: "Space mission" });
        if (camera.challengeHud(() => null)) return tr({ fr: "Défi aérien", en: "Air challenge" });
        if (camera.spaceChal) return tr({ fr: "Défi spatial", en: "Space challenge" });
        if (camera.spaceCourse) return tr({ fr: "Cours spatial", en: "Space lesson" });
        if (camera.qual) return tr({ fr: "Qualification porte-avions", en: "Carrier qualification" });
        if (camera.aero) return tr({ fr: "Voltige", en: "Aerobatics" });
        if (mission.active) return tr({ fr: "Mission", en: "Mission" });
        return null;
      },
      leaveActivity: () => {
        // ACTV-6 / WAR-7: every activity ended — the game's one table (controller/activity.ts), proved by the activities'
        // explorer (tests/verify/activities-explore.test.ts, ACT-2:LEAVE-ALL) —, then the page's own: the war's watch, the
        // traced flight's mission
        warWatch = null;
        leaveActivities(camera);
        if (mission.active) mission.stop();
        camera.instr = null;
        panel.toast(tr({ fr: "Activité quittée — retour au vol libre", en: "Activity ended — back to free flight" }));
        refreshGui();
      },
      settings: () => playerSettings.open(() => pauseMenu?.open()),
      lab: () => panel.openLab(),
      // (B3, Sam's D36: the saves' kernels compiled ahead while the load screen is shown)
      ahead: (keys) => void renderer.menuAhead(keys),
      aheadStop: () => void renderer.menuAheadStop(),
      help: () => actions["btn-help"]!(),
      controls: () => {
        controlsBack = () => (pauseMenu ??= makePauseMenu()).open();
        controlsScreen.open();
      },
      photo: () => void setGameMode("photo"),
      capture: () => {
        const why = renderDialog.capture();
        if (why) panel.toast(why);
      },
      render: () => renderDialog.toggle(true),
      atlas: () => atlas.open(),
      skyEvents: () => void skyEventsToggle(),
      multiExposure: () => openMultiExposure(),
      observe: () => openObserve(),
      network: () => openNetwork(),
      networkShown: () => settings.netMenu,
      networkState: () => {
        const r = netPanel.net?.room;
        return r ? tf("In room {0} · {1} aboard", r.code, r.members.length) : null;
      },
      place: () => placePanel.open(),
      time: () => timePanel.open(),
      weather: () => weatherPanel.open(),
      // (over the Earth, the worker there: the zone around the position now added from Settings › Offline)
      get keepOffline() {
        const g = camera.geoNow();
        return pwa.zones && g && g.alt < 50_000 ? () => playerSettings.openAddZone(() => pauseMenu?.open()) : null;
      },
      eclipses: () => eclipses.open(),
      views: () => openViews(viewsHost, () => pauseMenu?.open()),
      titleScreen: () => titleScreen?.open(),
      modes: (id) => titleScreen.openMode(id, () => pauseMenu?.open()),
      context: (): PauseContext => {
        const mode = gameMode();
        const u = unitsFor(settings);
        // the mission: an air mission flown (its objectives' states), or a space mission's scene (its list)
        const M = camera.mission;
        const space = MISSIONS.find((q) => q.scene === currentScene);
        const mission = M
          ? {
              title: M.run.spec.title,
              objectives: M.run.spec.objectives.map((o) => ({ text: o.text, state: M.run.state[o.id] ?? ("waiting" as const) })),
            }
          : space
            ? { title: tr(space.title), objectives: space.objectives.map((o) => ({ text: tr(o), state: "todo" as const })) }
            : null;
        const figures: [string, string][] = [];
        const walker = camera.character.place();
        if (mode === "foot" && walker)
          figures.push([
            tr({ fr: "Lieu", en: "Place" }),
            `${BODY_NAMES[walker.body as Target] ?? walker.body} · ${fmtLatLon(walker.lat, walker.lon, 3)}`,
          ]);
        else if (camera.piloting)
          try {
            const st = tools.status();
            // (a distance in the units shown, its thousands grouped: "400 km", "147 094 163 km")
            const far = (m: number) => `${Math.round(u.dist(m)).toLocaleString(lang)} ${u.distName.toLowerCase()}`;
            figures.push(
              [tr({ fr: "État", en: "Status" }), t(st.label)],
              [tr({ fr: "Altitude", en: "Altitude" }), st.altKm > 20 ? far(st.altKm * 1000) : u.fAlt(st.altKm * 1000)],
              [tr({ fr: "Vitesse", en: "Speed" }), u.fSpd(st.speed)],
            );
            if (st.target) figures.push([tr({ fr: "Cible", en: "Target" }), `${st.target.name} · ${far(st.target.distKm * 1000)}`]);
          } catch {
            // (no flight figures here: the line says where)
          }
        let line = "";
        try {
          line = tools.snapshot("now").summary;
        } catch {
          line = tools.date();
        }
        return {
          line,
          mode,
          mission,
          figures,
          played: playedMs,
          savedAt: tools.savedAt,
          room: netPanel.net?.room?.code ?? null,
          tips: mode === "ship" && isAircraft(settings.vessel) ? "jet" : mode,
        };
      },
      toast: (t) => panel.toast(t),
    });
  const quickSave = () => {
    try {
      panel.toast(tf("Quick save — {0}", tools.save("Quick save", { replace: true })));
    } catch (e) {
      panel.toast((e as Error).message);
    }
  };
  const quickLoad = () => {
    try {
      panel.toast(tf("Quick load — {0}", tools.load("Quick save")));
    } catch (e) {
      // (none, unreadable, or failing to load: each said as it is — before 13 Nov 2026 all were « none yet », audit AR-17)
      if (slots.unreadable().includes("Quick save"))
        panel.toast(t("The quick save cannot be read — F5 makes a new one (the old one is kept aside)"));
      else if (!slots.names().includes("Quick save")) panel.toast(t("No quick save yet — F5 makes one"));
      else panel.toast(tf("The quick save could not be loaded: {0}", (e as Error).message));
    }
  };

  // the keyboard: input/keymap.ts says which key does what (and draws the help); here, what it does
  /** An aircraft flown (the F-35, the A320): a rocket's functions (orbital holds, roll alignment, the orbital
   *  autopilots, the antigravity) are not its own — said, not done. */
  // (a spacecraft's function asked of a craft that has none: the F-35, the A320 — and the drone, flown by its own controller:
  // no holds, no orbital autopilots, no antigravity — PLAN-DRONE-SIM-AAA DS2e)
  const jetOnly = () => {
    if (!camera.piloting || isSpacecraft(fleet.active)) return false;
    panel.toast(
      fleet.active === "f35"
        ? t("Not on the F-35: a spacecraft's function")
        : fleet.active === "a320"
          ? t("Not on the A320: a spacecraft's function")
          : isHeli(fleet.active)
            ? t("Not on the helicopter: a spacecraft's function")
            : t("Not on the drone: a spacecraft's function"),
    );
    return true;
  };
  // (the drone's own keys — DS2e —: F its flight mode, U its arm switch, ⇧X its relaunch; none of the other crafts' there)
  const droneKey = (what: DroneAction) => {
    if (!camera.piloting || fleet.active !== "drone") return false;
    panel.toast(what === "relaunch" ? camera.droneRelaunchKey() : camera.droneSystem(what));
    return true;
  };
  /** (a helicopter's: F its control system's help, ⇧X set down again where it took off — controller/heliflight.ts) */
  const heliKey = (what: HeliAction) => {
    if (!camera.piloting || !isHeli(fleet.active)) return false;
    panel.toast(camera.heliSystem(what));
    return true;
  };
  /** (13 Dec 2026, Sam: « le menu top n'a pas les modèles de drones ») Another drone model flown — the bar's craft menu, [ ] while
   *  the drone is flown: the setting set (Paramètres' « Drone »), the drone set down again as it (⇧X's relaunch: where it was set
   *  down, disarmed, a fresh pack), said. */
  function droneModelTake(id: DronePresetId): string {
    if (settings.dronePreset !== id) {
      settings.dronePreset = id;
      onSettingsChange(["dronePreset"]);
      refreshGui();
    }
    return `${t(DRONE_PRESET_TEXT[id].label)} · ${camera.droneRelaunch()}`;
  }
  /** [ ] while the drone is flown: its next or previous model (the craft's own list — the bar's menu); false: no drone flown */
  const droneModelCycle = (dir: 1 | -1) => {
    if (!camera.piloting || fleet.active !== "drone" || !camera.droneRun) return false;
    const i = DRONE_PRESET_IDS.indexOf(camera.droneRun.craft.dronePreset);
    const n = DRONE_PRESET_IDS.length;
    panel.toast(droneModelTake(DRONE_PRESET_IDS[(i + dir + n) % n]!));
    return true;
  };
  // (DS13: the drone's tactical map full screen — M while the drone is flown; its corner's map is the setting droneMap)
  let droneMapBig = false;
  // (the Parrot Flypad's link — input/flypad.ts —: its state said when it changes)
  let flypadSaid: FlypadStatus = "off";
  const droneMapStep = (n: number) => {
    settings.droneMapRange = stepRange(settings.droneMapRange, n);
    panel.toast(tf("Map range: {0}", mapDistance(settings.droneMapRange, unitsFor(settings))));
    refreshGui();
  };
  // (DS13: the pad's buttons that are the game's, not the drone's radio — input/dronepad.ts DRONE_PAD_BUTTONS, Sam's layout of
  // 11 Dec 2026: LB the next view, View ⌫, Menu the pause, L3 the map, R3 a photo, the D-pad the camera's tilt and the map's range)
  camera.onDronePadAction = (a: DronePadGameAction) => {
    if (renderer.offlineActive || !camera.piloting || fleet.active !== "drone") return;
    const photo = !!camera.droneRun?.flight.nav;
    switch (a) {
      case "view": {
        // (the drone's own views, the spectator left out: FPV → chase → around → …)
        const keys = mountKeys();
        const i = keys.indexOf(settings.shipMount as Mount);
        setMount(keys[(i + 1) % keys.length]!);
        break;
      }
      case "release":
        releaseControls();
        break;
      case "pause":
        (pauseMenu ??= makePauseMenu()).open();
        break;
      case "map":
        settings.droneMap = !settings.droneMap;
        if (!settings.droneMap) droneMapBig = false;
        panel.toast(settings.droneMap ? t("Tactical map shown") : t("Tactical map hidden"));
        refreshGui();
        break;
      case "mapOut":
        droneMapStep(1);
        break;
      case "mapIn":
        droneMapStep(-1);
        break;
      case "photo":
        void savePNG();
        panel.toast(t("Photo taken: the view saved as a PNG"));
        break;
      case "tiltUp":
      case "tiltDown":
        // (a photo drone's gimbal straight ahead or straight down — the API's own action; an FPV camera's tilt ±5° — its setting)
        if (photo) panel.toast(droneHandle.gimbal(a === "tiltUp" ? 0 : -90));
        else {
          settings.droneCamTilt = Math.max(0, Math.min(60, settings.droneCamTilt + (a === "tiltUp" ? 5 : -5)));
          panel.toast(tf("FPV camera tilt: {0}°", settings.droneCamTilt));
          refreshGui();
        }
        break;
    }
    touch();
  };
  const keyActions: Record<KeyAction, (e: KeyboardEvent, arg?: string) => void> = {
    // (W14g — the PCD without a mouse: a portal picked in turn, its page stepped — F16, F17, ⇧F17)
    pcdPortal: () => {
      if (settings.vessel !== "f35") return;
      panel.toast(`PCD · ${jetPcd.focusNext()}`);
    },
    pcdPage: (_e, arg) => {
      if (settings.vessel !== "f35") return;
      panel.toast(`PCD · ${jetPcd.focusPage(arg === "prev" ? -1 : 1)}`);
    },
    // (the designation cursor's « designate » — F14, a HOTAS's trigger: controller/tdc.ts)
    designate: () => {
      const said = camera.tdcDesignate();
      if (said) panel.toast(said);
    },
    // (the flight's leader: the orders' wheel — F2)
    orders: (e) => {
      if (!e.repeat && flying()) wheel.open(orderItems(), { fr: "Patrouille", en: "Flight" });
    },
    tools: () => DEV_TOOLS && toolsWin.toggle(),
    // (PLAN-SCANNER-AAA SC0 — ⇧@: its gestures decoded on the key's up and the frame's clock — scanGestureDo)
    scanner: (e) => {
      if (e.repeat) return;
      scanKeyCode = e.code;
      scanGesture.down(e.timeStamp);
    },
    loadsDebug: (e) => {
      if (!e.repeat) loadsDebug().toggle();
    },
    obcConsole: () => obcConsole.toggle(),
    gameMode: (e, m) => {
      if (!e.repeat) setGameMode(m as GameMode);
    },
    atlas: () => (atlas.isOpen ? atlas.hide() : atlas.open()),
    skyEvents: () => void skyEventsToggle(),
    // (held flight keys: translation, throttle — read each frame by the controller)
    held: () => {},
    throttleFull: () => {
      // (the free camera's and the cabin's own keys)
      if (camera.outsideView() === "free" || settings.shipMount === "cabin") return;
      // (on the entry autopilot's runway approach: TOGA — the missed approach flown — PLAN-AEROPORTS A5)
      if (camera.goAround()) return;
      camera.pilot.throttle = 1;
    },
    throttleCut: () => {
      if (camera.outsideView() !== "free" && settings.shipMount !== "cabin") camera.pilot.throttle = 0;
    },
    precision: () => {
      camera.pilot.precision = !camera.pilot.precision;
      panel.toast(camera.pilot.precision ? t("Precision controls") : t("Normal controls"));
    },
    // (DS13: T on the drone its ALT HOLD switch — Betaflight's; the stability assist a spacecraft's)
    sas: () => droneKey("althold") || heliKey("recover") || pilotSas(),
    roll: () => (jetOnly() ? undefined : pilotRoll()),
    resetShipView: () => {
      panel.toast(camera.resetShipView()); // (the camera back to the attach points)
      refreshGui();
    },
    hold: (_, h) => (jetOnly() ? undefined : pilotHold(h as Hold)),
    // (the F-35: its own take-off and landing; the orbital autopilots are a rocket's)
    auto: (_, a) =>
      (a === "takeoff" && (droneKey("arm") || heliKey("takeoff"))) ||
      (a === "land" && heliKey("land")) ||
      (a !== "takeoff" && a !== "land" && jetOnly()) ||
      isLocalFlyer(fleet.active)
        ? undefined
        : pilotAuto(a as Auto),
    // (DS13: the drone flown, its tactical map full screen — the flight's map still in the top bar's menu)
    map: () => {
      if (camera.piloting && fleet.active === "drone" && !flightHud.mapView) {
        droneMapBig = !droneMapBig;
        if (droneMapBig) settings.droneMap = true;
        refreshGui();
      } else flightHud.toggleMapView();
    },
    mount: (e) => {
      // (the views' cycle goes through the spectator: after the last of the ship's, before its first — the craft's own
      // views alone, as the pad's D-pad: audit FX-08, the A320's window, gear and fin views met on every craft before)
      const keys = mountKeys();
      const i = keys.indexOf(settings.shipMount as Mount);
      const dir = e.shiftKey ? -1 : 1;
      if (camera.spectating) {
        setSpectator(false);
        setMount(keys[dir > 0 ? 0 : keys.length - 1]!);
      } else if ((dir > 0 && i === keys.length - 1) || (dir < 0 && i === 0)) setSpectator(true);
      else setMount(keys[(i + dir + keys.length) % keys.length]!);
    },
    spectator: () => setSpectator(!camera.spectating),
    assist: () => toggleAssist(),
    // (the craft flown: KSP's [ ]; the drone flown: its models — 13 Dec 2026)
    vessel: (_, d) => droneModelCycle(d === "1" ? 1 : -1) || camera.cycleVessel(d === "1" ? 1 : -1),
    flightMode: () => {
      if (droneKey("mode") || heliKey("mode")) return;
      // the flight law in the air: rocket → plane → the sci-fi flight computer
      const V = VESSELS[fleet.active];
      if (!V.flies) panel.toast(tf("The {0} is no aircraft: it flies as a rocket", V.name));
      // (an aircraft — the F-35, the A320 —: flown by its own flight control laws — no rocket's, no sci-fi computer's)
      else if (isAircraft(fleet.active)) {
        if (settings.flightMode !== "plane") {
          settings.flightMode = "plane";
          onSettingsChange(["flightMode"]);
        }
        panel.toast(
          fleet.active === "f35" ? t("The F-35 flies by its own flight control laws") : t("The A320 flies by its own flight control laws"),
        );
      } else {
        const order: Settings["flightMode"][] = ["rocket", "plane", "sf"];
        settings.flightMode = order[(order.indexOf(settings.flightMode) + 1) % 3]!;
        onSettingsChange(["flightMode"]);
        panel.toast(tf("{0}: flown as {1}", V.name, FLIGHT_MODE_HELP[settings.flightMode]));
      }
    },
    antigrav: () => {
      if (heliKey("search") || jetOnly()) return;
      settings.antigrav = !settings.antigrav;
      onSettingsChange(["antigrav"]);
      panel.toast(
        settings.antigrav
          ? t("Antigravity on — the flight computer holds against gravity and the air for free")
          : t("Antigravity off — every hold costs thrust and propellant"),
      );
    },
    flaps: () => {
      const cfg = camera.airFlight.cfg;
      if (heliKey("hook")) return;
      // (the Space Shuttle has no flaps: its drag chute on that key)
      if (fleet.active === "shuttle") return panel.toast(camera.shuttleChuteToggle());
      // (the A320's lever: 0, 1, 2, 3, FULL — 1 is 1+F on the ground —, each press a notch, FULL back to 0)
      if (fleet.active === "a320") {
        const lever = (Math.round((cfg.flaps ?? 0) * 4) + 1) % 5;
        cfg.flaps = lever / 4;
        // (the equivalent airspeed from the dynamic pressure [kt])
        const ias = Math.sqrt((2 * (camera.airFlight.last?.out.q ?? 0)) / 1.225) * 1.9438;
        const c = CONF[confOf(lever, ias, !!camera.rolling || !!camera.ourLanded)]!;
        return panel.toast(tf("Flaps {0}", c.name));
      }
      cfg.flaps = cfg.flaps === 0.5 ? 1 : cfg.flaps === 1 ? 0 : 0.5;
      panel.toast(cfg.flaps === 0 ? t("Flaps up") : cfg.flaps === 0.5 ? t("Flaps half") : t("Flaps full"));
    },
    cineShot: () => {
      // (the Director view's shot — the view itself put on if another was)
      if (settings.shipMount !== "director") setMount("director");
      else panel.toast(camera.cineNextShot());
    },
    // (the A320's pushback — controller/a320ground.ts)
    pushback: () => panel.toast(fleet.active === "a320" ? camera.a320PushCmd("cycle") : t("Pushback: the A320's")),
    jetSystem: (_, a) =>
      (a === "recover" && (droneKey("relaunch") || heliKey("relaunch"))) ||
      (isHeli(fleet.active) && camera.piloting && heliKey(a === "stovl" ? "doors" : a === "nav" ? "plan" : "ap")) ||
      (fleet.active === "drone" && camera.piloting && (panel.toast(t("Not on the drone: a jet's function")), true)) ||
      panel.toast(
        fleet.active === "a320" && (a === "ab" || a === "stovl")
          ? a === "ab"
            ? camera.a320ReverseToggle()
            : camera.a320AutobrakeCycle()
          : a === "stovl"
            ? camera.stovlToggle()
            : a === "recover"
              ? camera.recoverStart()
              : a === "nav"
                ? camera.navToggle()
                : camera.jetToggle(a === "ab" ? "ab" : a === "athr" ? "athr" : "ap"),
      ),
    spaceSystem: (_, a) =>
      panel.toast(
        a === "rcsMode"
          ? camera.rcsModeToggle()
          : a === "ringUp"
            ? camera.ringSet(1)
            : a === "ringDown"
              ? camera.ringSet(-1)
              : camera.keepKey(),
      ),
    route: () => openPlan(),
    airBrake: () => {
      if (heliKey("floats")) return;
      camera.airBrake = camera.airBrake > 0 ? 0 : 1;
      panel.toast(camera.airBrake > 0 ? t("Air brake out") : t("Air brake in"));
    },
    // (G on the drone: its turtle's switch — DS4)
    gear: () => droneKey("turtle") || heliKey("hoist") || setGear(!camera.gearDown),
    tars: (e) => tarsKey(e),
    pathInView: () => togglePathInView(),
    hudDensity: () => panel.toast(flightHud.cycleDensity()),
    hudKind: () => {
      settings.hudKind = nextHudKind(settings.hudKind);
      onSettingsChange(["hudKind"]);
      refreshGui();
      panel.toast(tf("HUD: {0}", hudKindName(settings.hudKind)));
    },
    missions: () => openMissions(),
    stopFlight: () => releaseControls(),
    eject: (e) => {
      if (e.repeat) return;
      const said = camera.ejectArm();
      if (said) panel.toast(said);
    },
    ack: () => (camera.combat?.status === "run" ? combatSay(camera.combatTrigger("fire")) : void alarms.silence()),
    combat: (_, a) => {
      if (a === "padlock") {
        camera.padlock = !camera.padlock;
        // (let go: the head back ahead — the lens the view's own again)
        if (!camera.padlock) camera.setLook(0, 0);
        panel.toast(camera.padlock ? t("Head locked on the target — it follows the shot, the fall, the crash") : t("Head free"));
        return;
      }
      combatSay(camera.combatTrigger(a === "cm" ? "cm" : "weapon"));
    },
    pause: () => (pauseMenu ??= makePauseMenu()).open(),
    quickSave: () => quickSave(),
    quickLoad: () => quickLoad(),
    leaveShip: (e) => {
      if (e.repeat || !camera.enabled) return;
      // (in a room: aboard another's craft or off it — docs/PLAN-RESEAU.md R5)
      const aboard = netSession.boardToggle();
      if (aboard !== undefined) {
        panel.toast(aboard);
        touch();
        syncButtons();
        return;
      }
      const error = camera.character.toggle();
      if (error) panel.toast(error);
      else {
        touch();
        syncButtons();
      }
    },
    characterJump: (e) => {
      if (!e.repeat && camera.enabled) camera.character.jump();
    },
    // time, in every mode (in a fight Space is the gun's trigger: the pause on Esc)
    playPause: () => {
      if (camera.combat?.status === "run" && camera.piloting) return;
      playPause();
    },
    warp: (_, d) => warp(d === "1" ? 1 : -1),
    realTime: () => realTime(),
    // the scene; the camera in every mode: V the next view, C the look locked on the target, Y the
    // telescope; the free camera's B falling freely, O T ⇧C its cinematics
    toggleUi: () => toggleUi(),
    nextView: (e) => {
      nextView(e.shiftKey ? -1 : 1);
      touch();
    },
    recentre: () => {
      camera.resetView();
      touch();
    },
    target: (e) =>
      camera.combat?.status === "run"
        ? combatSay(camera.combatTrigger("lock"))
        : camera.piloting && isAircraft(fleet.active)
          ? undefined
          : nextTarget(e.shiftKey ? -1 : 1),
    png: () => savePNG(),
    fullscreen: () => fullscreen(),
    lookAt: () => toggleLookAt(),
    telescope: () => toggleTelescope(),
    observe: () => openObserve(),
    autoOrbit: () => cinematic("orbit"),
    dive: () => cinematic("dive"),
    journey: () => cinematic("journey"),
    standOn: () => {
      // (on foot: the tripod where the walker stands, looking where the view looked — PLAN-MODES-AAA M7)
      const why = camera.character.active ? tripodHere() : standOn();
      if (why) panel.toast(why);
    },
    fall: () => setView(view() === "fall" ? "free" : "fall"),
    shadowGuide: () => toggle("shadowGuide"),
    voyage: () => voyageKey(false),
    voyageCine: () => voyageKey(true),
    constellations: (e) => toggleConstellations(e.shiftKey),
    grids: () => cycleGrids(),
    jet: () => toggle("jet"),
    cinema: () => actions["btn-cinema"]!(),
    ship: () => actions["btn-ship"]!(),
    nextMount: () => nextMount(),
    details: () => actions["hud-toggle"]!(),
    help: () => actions["btn-help"]!(),
    // (⌫ without a craft: the cinematic stopped, and a GIS track played — PLAN-DRONE-AAA D2 —, the camera left where it stands)
    stopCinematic: () => {
      camera.setCinematic(null);
      droneStop();
    },
    quality: (_, q) => {
      settings.quality = q as Settings["quality"];
      Object.assign(settings, QUALITY[settings.quality]);
      refreshGui();
      resize();
      touch();
    },
  };
  // (Sam's D38, 16 Dec 2026 — B3/J7-7: a compile ahead starts at a quiet moment — the game held by a menu, the title, the veil or the
  // GPU's return (session.holder), or the player's hands off for 2 s: no key, no pointer on the view, no stick. A pipeline's start froze
  // the image 58–91 ms on an M1 Max, tests/e2e/probes/anticipation-hitch)
  let keyAt = -1e9;
  addEventListener("keydown", () => void (keyAt = performance.now()), { capture: true });
  compileQuietNow = () => session.holder() !== null || performance.now() - Math.max(keyAt, camera.activity, camera.pad.activeAt) > 2000;
  // (a controller's button bound to a keymap action — PLAN-HOTAS: the same as its key)
  camera.onPadKeyAction = (a, arg) => keyActions[a]?.(new KeyboardEvent("keydown"), arg);
  // the F-35's pad layout (input/jetpad.ts): its keymap actions, and its own — Y's lock (the fight's, else the
  // radar's next) and its hold the intercept, Menu held the settings
  camera.onJetPadAction = (a, arg) => {
    if (renderer.offlineActive) return;
    if (a === "lock") {
      if (camera.combat?.status === "run") combatSay(camera.combatTrigger("lock"));
      else panel.toast(camera.radarLockNext());
      camera.pad.rumble(0.05, 0.25, 40);
    } else if (a === "intercept") panel.toast(camera.icptStart());
    else if (a === "designate") {
      const said = camera.tdcDesignate();
      if (said) panel.toast(said);
    } else if (a === "settings") (pauseMenu ??= makePauseMenu()).open();
    else keyActions[a as KeyAction]?.(new KeyboardEvent("keydown"), arg);
  };
  // a spacecraft's pad layout (input/spacepad.ts — PLAN-VAISSEAUX X5): its keymap actions, and its own — the D-pad ▶'s
  // holds in turn, Y held the wheel (the stick aims it, A does it, B goes back), Menu tapped the pause menu
  camera.onSpacePadAction = (a, arg) => {
    if (renderer.offlineActive) return;
    if (a === "wheelOpen") {
      wheel.open(wheelItems(), { fr: "Pilotage", en: "Flight" });
      camera.pad.rumble(0.05, 0.2, 30);
    } else if (a === "wheelDo") wheel.activate();
    else if (a === "wheelBack") wheel.back();
    else if (a === "nextTarget") nextTarget(1);
    else if (a === "settings") (pauseMenu ??= makePauseMenu()).open();
    else if (a === "sideHold") {
      const i = SIDE_HOLDS.indexOf(camera.pilot.hold as (typeof SIDE_HOLDS)[number]);
      pilotHold(SIDE_HOLDS[(i + 1) % SIDE_HOLDS.length]!);
    } else keyActions[a as KeyAction]?.(new KeyboardEvent("keydown"), arg);
  };
  camera.padWheel = { isOpen: () => wheel.isOpen, aim: (v) => wheel.aim(v) };
  // the cockpit's controls under the pointer (PLAN-COCKPIT K2): the same actions as the keys', the lights'
  // settings, the chronometer; a tip beside the pointer
  const cockpitDeps: CockpitDeps = {
    settings,
    chrono: cockpitChrono,
    key: (a, arg) => keyActions[a]?.(new KeyboardEvent("keydown"), arg),
    setFlaps: (v) => {
      const cfg = camera.airFlight.cfg;
      if (cfg.flaps === v) return;
      cfg.flaps = v;
      panel.toast(v === 0 ? t("Flaps up") : v === 0.5 ? t("Flaps half") : t("Flaps full"));
    },
    setAirBrake: (v) => {
      const was = camera.airBrake;
      camera.airBrake = v;
      if (was > 0 !== v > 0) panel.toast(v > 0 ? t("Air brake out") : t("Air brake in"));
    },
    setGear: (down) => setGear(down),
    gearNow: () => ({ down: camera.gearDown, ext: camera.gearExt }),
    apOff: () => {
      releaseControls();
      panel.toast(t("Autopilot and holds off"));
    },
    toast: (m) => panel.toast(m),
    changed: () => {
      refreshGui();
      scheduleUrlSave();
    },
  };
  const cockpitInput = new CockpitInput({
    target: (x, y) => {
      const r = renderer.ship.cabinRay(x, y);
      const H = cockpitHull.bvh && cockpitHull.verts ? { bvh: cockpitHull.bvh, verts: cockpitHull.verts } : null;
      return r ? cockpitTarget(r.o, r.d, H) : null;
    },
    value: (id) => controlStates(camera, settings, cockpitChrono)[id]?.pos ?? 0,
    act: (id, v) => cockpitAct(cockpitDeps, id, v),
    // (the screens' pages: their tabs over the screen under the pointer — PLAN-COCKPIT K3)
    screenHover: (slot, u, v) => cockpitScreens.hoverScreen(slot, u, v),
    // (a tab, or a page's touch button — PLAN-VAISSEAUX X6a)
    screenTab: (slot, u, v) => tabAt(u, v) !== null || cockpitScreens.actAt(slot, u, v) !== null,
    screenClick: (slot, u, v) => {
      // (a page's touch button: its act — the checklists ticked as the tablet's, the SAS, the RCS, a hold)
      const a = cockpitScreens.actAt(slot, u, v);
      if (a) {
        if (a.kind === "tick") {
          const done = camera.sysTicks.get(a.key) ?? new Set<number>();
          camera.sysTicks.set(a.key, done);
          if (done.has(a.step)) done.delete(a.step);
          else done.add(a.step);
        } else if (a.kind === "fix") panel.toast(camera.systemsFixChecked(a.fail as FailureKind));
        else if (a.kind === "nextList") cockpitScreens.normal++;
        else if (a.kind === "sas") pilotSas();
        else if (a.kind === "rcs") panel.toast(camera.rcsModeToggle());
        else if (a.kind === "hold") pilotHold(camera.pilot.hold === a.dir ? "none" : a.dir);
        else if (a.kind === "obc") {
          if (a.op === "boot") {
            const st = obc.status();
            void (st.phase === "suspended" || st.hasSnapshot ? obc.resume() : obc.boot());
            cockpitScreenCapture.attach({
              id: `cabin:slot${slot}:obc`,
              label: `${settings.vessel.toUpperCase()} OBC #${slot + 1}`,
              kind: "obc",
              slot,
            });
            panel.toast("Linux OBC");
          } else if (a.op === "tui" || a.op === "fb" || (a.op === "script" && a.script)) {
            if (a.op === "script") void obc.runScript(a.script!, "pilot");
            else obc.cockpitKey(a.op);
            cockpitScreenCapture.attach({
              id: `cabin:slot${slot}:obc`,
              label: `${settings.vessel.toUpperCase()} OBC #${slot + 1}`,
              kind: "obc",
              slot,
            });
            panel.toast(`OBC: ${a.op === "tui" ? "ORDERS" : a.op === "fb" ? "PICTURE" : a.script}`);
          } else if (a.op === "console") {
            cockpitScreenCapture.release();
            obcConsole.toggle();
          }
        }
        return;
      }
      const p = cockpitScreens.clickScreen(slot, u, v);
      if (p === undefined) return;
      settings.cockpitPages = cockpitScreens.pagesSetting();
      scheduleUrlSave();
      panel.toast(p ? tf("Screen: {0}", p.toUpperCase()) : t("Screen: its own page, automatic"));
    },
  });
  const cockpitTip = new CockpitTip();
  // the A320's flight deck under the pointer (docs/PLAN-A320.md, A6): its controls as FlightGear's — made with the deck's
  // first look —, the game answering them (src/a320/deckgame.ts)
  const deckGame: DeckGame = {
    settings,
    craft: {
      get gearDown() {
        return camera.gearDown;
      },
      get pilot() {
        return camera.pilot;
      },
      get airBrake() {
        return camera.airBrake;
      },
      set airBrake(v) {
        camera.airBrake = v;
      },
      get a320Splr() {
        return camera.a320Splr;
      },
      set a320Splr(v) {
        camera.a320Splr = v;
      },
      get a320Reverse() {
        return camera.a320Reverse;
      },
      set a320Reverse(v) {
        camera.a320Reverse = v;
      },
      get a320Park() {
        return camera.a320Park;
      },
      set a320Park(v) {
        camera.a320Park = v;
      },
      get a320() {
        return camera.a320;
      },
      get a320Sys() {
        return camera.a320Sys;
      },
      get a320Ecam() {
        return camera.a320Ecam;
      },
      onWheels: () => !!camera.rolling || !!camera.ourLanded,
    },
    setGear: (down) => setGear(down),
    fmgc: () => (fleet.active === "a320" ? { F: (camera.a320Fmgc ??= new Fmgc()), i: camera.a320FmgcIn } : null),
    mcdu: (side) => (fleet.active === "a320" ? (a320Mcdus()?.[side] ?? null) : null),
    flaps: (step) => {
      const cfg = camera.airFlight.cfg;
      const lever = Math.min(Math.max(Math.round((cfg.flaps ?? 0) * 4) + step, 0), 4);
      if (lever === Math.round((cfg.flaps ?? 0) * 4)) return;
      cfg.flaps = lever / 4;
      const ias = Math.sqrt((2 * (camera.airFlight.last?.out.q ?? 0)) / 1.225) * 1.9438;
      panel.toast(tf("Flaps {0}", CONF[confOf(lever, ias, !!camera.rolling || !!camera.ourLanded)]!.name));
    },
    toast: (m) => panel.toast(m),
    changed: (keys) => {
      onSettingsChange(keys);
      refreshGui();
      scheduleUrlSave();
    },
  };
  // the A320's MCDUs (src/a320/mcdu — docs/PLAN-A320.md, A9): on the FMGC's FMS, the game's flight plan
  const mcduHost: McduHost = {
    get fms() {
      return (camera.a320Fmgc ??= new Fmgc()).fms;
    },
    fmgc: () => camera.a320Fmgc,
    // (the navigation database's points, the nearest to the craft — PLAN-A320-VOL-AAA N1)
    navPoint: (id) => {
      const g = camera.geoNow();
      return g ? navFindSync(id, g) : null;
    },
    // (an airway walked in the navigation database — PLAN-A320-VOL-AAA N2)
    airway: async (via, from, to) => {
      const start = (await navFind(from.name, from)) ?? { id: from.name, kind: "FIX" as const, lat: from.lat, lon: from.lon };
      const legs = await airwayLegs(via, start, to);
      if (!legs) return null;
      const pts = await Promise.all(legs.map(navResolve));
      return pts.map((p) => ({ name: p.id, lat: p.lat, lon: p.lon, nav: { kind: p.kind, ...(p.freq ? { freq: p.freq } : {}) } }));
    },
    route: () => camera.nav.route,
    routeChanged: () => camera.routeChanged(),
    activeWp: () => camera.nav.last.l?.active ?? 1,
    directTo: (k) => {
      const g = camera.geoNow();
      if (!g) return;
      if (!camera.nav.lnav) camera.routeChanged();
      camera.nav.lnav?.directTo(k, g);
      // (NAV: the FMGC's lateral mode on the plan)
      camera.a320Fmgc?.hdgPush();
    },
    geo: () => camera.geoNow(),
    onGround: () => !!camera.rolling || !!camera.ourLanded,
    // (an airfield anywhere: its tile asked when not in — « NOT IN DATA BASE » once, found at the next typing; before 26 Nov 2026 only
    // the tiles about the craft were searched: INIT KSFO/KLAX at San Francisco never found Los Angeles)
    field: (code) => fieldCached(code) ?? (void fieldByCode(code), null),
    gwKg: () => fleet.massProps().mass,
    fobKg: () => camera.a320?.fuel ?? fleet.fuel.a320 ?? 0,
    now: () => dateOf(sim.time),
    // (PLAN-APPROCHES AP3: ARRIVAL and RAD NAV on the simulation's approach state)
    approaches: (code) => camera.approachesAt(code),
    approachSel: () => camera.approachSel,
    selectApproach: (sel) => {
      const gen = camera.approachGen;
      const say = camera.approachSelect(sel, "MCDU");
      return { ok: camera.approachGen > gen, say };
    },
    arrivalApproach: () => {
      const W = camera.nav.route.wps;
      const d = W.at(-1);
      return d?.field ? (camera.approachForField(d.field.icao ?? d.name, W.at(-2) ?? null)?.a ?? null) : null;
    },
    insertArrival: () => camera.routeProcedures(),
    // (PLAN-A320-VOL-AAA N2: the SIDs and STARs of the FAA's CIFP)
    terminals: (code) => terminalsOf(code),
    vprofile: () => camera.a320Vprof,
    setSdPage: (page) => {
      deckPoser.props["ecam/sd-page"] = page;
    },
  };
  let mcdus: [Mcdu, Mcdu] | null = null;
  const a320Mcdus = () => (mcdus ??= [new Mcdu(0, mcduHost), new Mcdu(1, mcduHost)]);
  // (a MCDU's keyboard mode — its KBD button on the deck: FMGC/keyboard-left, -right —: the computer's keys typed into
  // it, not the flight's; Escape leaves it)
  addEventListener(
    "keydown",
    (e: KeyboardEvent) => {
      if (fleet.active !== "a320" || !camera.piloting || isTyping(e) || e.metaKey || e.ctrlKey) return;
      const P = deckPoser.props;
      const side = Number(P["FMGC/keyboard-left"] ?? 0) > 0.5 ? 0 : Number(P["FMGC/keyboard-right"] ?? 0) > 0.5 ? 1 : -1;
      if (side < 0) return;
      const M = a320Mcdus()[side as 0 | 1];
      const k = e.key;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (k === "Escape") {
        P["FMGC/keyboard-left"] = P["FMGC/keyboard-right"] = 0;
        panel.toast(t("MCDU: keyboard mode off"));
      } else if (k === "Backspace" || k === "Delete") M.button("CLR");
      else if (k === " ") M.button("SP");
      else if (k === "+" || k === "-") M.button("PLUSMINUS");
      else if (k === "ArrowUp" || k === "ArrowDown" || k === "ArrowLeft" || k === "ArrowRight")
        M.arrow(k.slice(5).toLowerCase() as "up" | "down" | "left" | "right");
      else if (/^F([1-6])$/.test(k)) M.lsk(e.shiftKey ? "R" : "L", Number(k.slice(1)));
      else if (/^[a-zA-Z0-9./]$/.test(k)) M.type(k.toUpperCase());
    },
    { capture: true },
  );
  let deckCtl: DeckControls | null = null;
  let deckPick: DeckPicker | null = null;
  const deckWire = new Map<number, boolean>();
  /** the deck's controls, once its mesh is there */
  const deckControls = () => {
    const mesh = renderer.ship.a320DeckMesh;
    if (!deckCtl && mesh) {
      deckPoser.lags = mesh.lags;
      deckCtl = new DeckControls(mesh, deckPoser.props, {
        ray: (x, y) => renderer.ship.cabinRay(x, y),
        mats: () => renderer.ship.deckMats,
        picker: () => (deckPick ??= new DeckPicker(mesh)),
        call: (c) => deckCall(deckGame, deckPoser.props, c),
        changed: (p, v) => deckChanged(deckGame, deckPoser.props, p, v),
      });
    }
    return deckCtl;
  };
  const onDeck = () => settings.vessel === "a320" && !!renderer.ship.deckMats;
  // the Shuttle's, the same (src/shuttle/deckgame.ts): its controls once its mesh is there, the game answering them
  const shuttleGame: ShuttleDeckGame = {
    gearDown: () => camera.gearDown,
    setGear: (down) => setGear(down),
    // (as its flight display says it: src/shuttle/du/data.ts dapAuto)
    auto: () => dapAuto(camera),
    setAuto: (on) => void (on ? pilotAuto(camera.ascent ? "takeoff" : "entry") : pilotAuto(camera.pilot.auto)),
    bay: () => camera.shuttleBay,
    setBay: (open) => panel.toast(camera.shuttleBaySet(open)),
    chuteOut: () => camera.shuttle.chute !== "stowed" && camera.shuttle.chute !== "gone",
    chute: () => panel.toast(camera.shuttleChuteToggle()),
    climb: {
      shut: (engine) => panel.toast(camera.ascentOut(engine)),
      lost: () => (camera.ascent ? lostOf(camera.ascent) : []),
      abort: (mode) => panel.toast(camera.ascentAbort(mode)),
      mode: () => camera.ascent?.abort?.mode ?? null,
      separate: (what) => panel.toast(camera.ascentSeparate(what)),
    },
    levers: {
      byHand: () => camera.shuttle.byHand,
      at: () => camera.shuttleLever(),
      take: (lever) => panel.toast(camera.shuttleThrottle(lever)),
      flap: () => (camera.shuttle.flapHand === null ? null : camera.shuttle.flapSwitch),
      setFlap: (way) => panel.toast(camera.shuttleFlap(way)),
      sense: () =>
        camera.orbiter.sense ?? (settings.shipMount === "cabin" && Math.cos((settings.shipLookYaw * Math.PI) / 180) < 0 ? -1 : 0),
      setSense: (s) => void (camera.orbiter.sense = s),
      attRef: () => {
        camera.orbiter.ref = camera.shipMatrix() as typeof camera.orbiter.ref;
        panel.toast(t("Attitude reference: this one"));
      },
    },
    brake: () => camera.airBrake,
    setBrake: () => keyActions.airBrake(new KeyboardEvent("keydown")),
    silence: () => void alarms.silence(),
    systems: {
      state: () => camera.orbiter.state,
      power: () => camera.orbiter.power,
      set: (id, v) => void camera.orbiterSwitch(id, v),
      discharge: (bay) => panel.toast(camera.orbiterDischarge(bay)),
      dump: () => panel.toast(camera.orbiterDump()),
      backup: (on) => panel.toast(camera.orbiterBackup(on)),
      give: (gpc, crt) => giveCrt(camera.orbiter.state.dps, gpc, crt),
      align: (page, n, v) => alignItem(camera.orbiter.state, page, n, v),
      bayAt: () => renderer.shuttlePose?.bay ?? (camera.shuttleBay ? 1 : 0),
      burning: () => !!camera.ascent && camera.ascent.cut === null,
      locked: (k) => typeof camera.ascent?.held[k] === "number",
    },
    light: () => settings.cabinLight,
    setLight: (v) => {
      settings.cabinLight = v;
      onSettingsChange(["cabinLight"]);
    },
    pages: shuttlePages,
    prop: {
      valve: (id) => valveOpen(camera.shuttleProp.valves, id),
      setValve: (id, open) => panel.toast(camera.shuttleValve(id, open)),
      arm: (side) => camera.shuttleProp.arm[side],
      setArm: (side, on) => panel.toast(camera.shuttleArm(side, on)),
      setEngines: (e) => panel.toast(camera.shuttleEngines(e)),
      fwd: (o) => panel.toast(camera.shuttleFwd(o)),
      noYaw: () => camera.shuttleProp.noYaw,
      setNoYaw: (off) => panel.toast(camera.shuttleNoYaw(off)),
      dap: () => camera.shuttleProp.dap,
      mode: () => camera.shuttleDapMode(),
      press: (b) => panel.toast(camera.shuttleDap(b)),
      gauge: (k) => gaugeOf(fleet.shuttle, camera.shuttleProp.valves, k),
      turns: () => camera.pilot.fired.turns,
    },
    arm: {
      state: () => camera.arm.state,
      set: (id, v) => {
        const said = camera.armSwitch(id, v);
        if (said) panel.toast(said);
      },
      item: (n, v) => camera.armItem(n, v),
    },
    tv: { source: (m) => camera.arm.tv[m], select: (m, s) => void camera.tvSelect(m + 1, s) },
    sight: { state: () => camera.arm.sight, look: (at) => sightKey(at) },
    clock: () => camera.time * secondsPerM(settings),
    say: (what) => panel.toast(what),
  };
  let shuttleCtl: DeckControls | null = null;
  const shuttleControls = () => {
    const mesh = renderer.ship.deckOf("shuttle");
    if (!shuttleCtl && mesh) {
      const picker = new DeckPicker(mesh);
      const P = shuttleDeck.props;
      leverNotches(mesh.controls);
      shuttleCtl = new DeckControls(mesh, P, {
        ray: (x, y) => renderer.ship.cabinRay(x, y),
        mats: () => renderer.ship.deckMats,
        picker: () => picker,
        call: (c) => shuttleCall(shuttleGame, P, c),
        changed: (p, v) => shuttleChanged(shuttleGame, p, Number(v)),
        pressed: (c) => shuttlePress(shuttleGame, P, c),
      });
    }
    return shuttleCtl;
  };
  shuttleDeck.sync = (P) => shuttleDeckSync(shuttleGame, P);
  shuttleGame.pages.obc = (what) => obc.cockpitKey(what);
  const inShuttle = () => settings.vessel === "shuttle" && !!renderer.ship.deckMats;
  // the H145's, the same (src/heli/deck.ts)
  const heliHost = {
    now: () => {
      const N = camera.heliNow();
      const R = camera.heliRun;
      if (!N || !R) return null;
      const D = Math.PI / 180;
      return { ...N, sys: R.sys, alt: N.h - geoidN(N.lat * D, N.lon * D) };
    },
    switch: (id, v) => camera.heliSwitch(id, v),
    fire: (k, bottle) => camera.heliFire(k, bottle),
    ap: (ask) => camera.heliAp(ask ?? undefined),
    mode: (m) => camera.heliMode(m),
    order: (what) => {
      if (what !== "apOff") return camera.heliSystem(what);
      camera.heliApOff();
      return t("Autopilot off");
    },
    light: () => {
      settings.landingLights = !settings.landingLights;
      onSettingsChange(["landingLights"]);
      panel.toast(settings.landingLights ? t("Landing light on") : t("Landing light off"));
    },
    touched: () => heliControls()?.lastHit?.screen ?? null,
    silence: () => void alarms.silence(),
    say: (what) => panel.toast(what),
    obc: (what) => obc.cockpitKey(what),
  } satisfies HeliDeckHost;
  // (the EC130's: src/heli/deck130.ts)
  const heliDecks = {
    h145: new HeliDeck(heliHost),
    ec130: new Deck130({
      ...heliHost,
      landing: () => settings.landingLights,
      search: () => camera.heliSystem("search"),
      genReset: () => {
        camera.heliFail("generator1", false);
        return t("Generator reset");
      },
    }),
  };
  const heliDeck = () => heliDecks[heliNamed()];
  const heliNamed = () => (settings.vessel === "ec130" ? "ec130" : "h145");
  const heliCtls: Partial<Record<"h145" | "ec130", DeckControls>> = {};
  const heliControls = (): DeckControls | null => {
    const id = heliNamed();
    const mesh = renderer.ship.deckOf(id);
    if (!heliCtls[id] && mesh) {
      const picker = new DeckPicker(mesh);
      const deck = heliDecks[id];
      heliCtls[id] = new DeckControls(mesh, deck.props, {
        ray: (x, y) => renderer.ship.cabinRay(x, y),
        mats: () => renderer.ship.deckMats,
        picker: () => picker,
        call: (c) => deck.call(c),
        changed: (p, v) => deck.changed(p, v),
      });
    }
    return heliCtls[id] ?? null;
  };
  const inHeli = () => isHeli(settings.vessel) && !!renderer.ship.deckMats;
  // (the Linux on-board computer put on one of their displays: the Shuttle's C2, the H145's middle one, the EC130's navigator)
  obc.setCockpitRouter((v) => {
    if (settings.vessel !== v || !camera.piloting) return null;
    if (v === "shuttle") Object.assign(shuttleGame.pages.mdu.C2!, { show: "obc", menu: "obc" });
    else if (v === "h145") heliDecks.h145.pages.mfd[1].page = "OBC";
    else heliDecks.ec130.pages.gtn[0].page = "OBC";
    if (settings.shipMount !== "cockpit" && settings.shipMount !== "cabin") setMount("cockpit");
    const at: Partial<Record<VesselId, string>> = {
      shuttle: "the Shuttle's display C2",
      h145: "the H145's middle display",
      ec130: "the EC130's navigator",
    };
    return at[v] ?? null;
  });
  /** Where the pointer is on a deck's display that shows the computer: its name, its place 0…1 on the computer's surface. */
  const obcOnDeck = (nx: number, ny: number): { name: string; u: number; v: number } | null => {
    const t = (inShuttle() ? shuttleControls() : inHeli() ? heliControls() : null)?.target(nx, ny);
    if (t?.kind !== "screen") return null;
    const place = (R: { x: number; y: number; w: number; h: number }, W: number, H: number) => {
      const [u, v] = [(t.u * W - R.x) / R.w, (t.v * H - R.y) / R.h];
      return u >= 0 && u <= 1 && v >= 0 && v <= 1 ? { name: t.name, u, v } : null;
    };
    if (inShuttle()) return shuttleGame.pages.mdu[t.name]?.show === "obc" ? place(OBC_ON_MDU, 1024, 1024) : null;
    if (heliNamed() === "ec130")
      return t.name === "GPS" && heliDecks.ec130.pages.gtn[0].page === "OBC" ? place(OBC_ON_GPS, 1024, 560) : null;
    const k = ["MFD0", "MFD1", "MFD2"].indexOf(t.name);
    return k >= 0 && heliDecks.h145.pages.mfd[k as 0]?.page === "OBC" ? place(OBC_ON_MFD, 776, 1024) : null;
  };
  camera.cockpit = {
    get input() {
      return (onDeck() && deckControls()) || (inShuttle() && shuttleControls()) || (inHeli() && heliControls()) || cockpitInput;
    },
    active: () => camera.piloting && (renderer.ship.cabinShown || onDeck() || inShuttle() || inHeli()) && !camera.spectating,
    tip: (id, x, y) => {
      const Sh = inShuttle() ? shuttleControls() : null;
      if (Sh) {
        const c = Sh.control(id);
        return cockpitTip.show(c && id !== null ? shuttleTip(c, shuttleDeck.props) : null, x, y);
      }
      const He = inHeli() ? heliControls() : null;
      if (He) {
        const c = He.control(id);
        const E = heliDecks.ec130;
        const F = heliDecks.h145;
        const said = !c || id === null ? null : heliNamed() === "ec130" ? tip130(c, E.props) : heliTip(c, F.props, F.pages);
        return cockpitTip.show(said, x, y);
      }
      const D = onDeck() ? deckControls() : null;
      if (D) {
        const c = D.control(id);
        if (!c || id === null) return cockpitTip.show(null);
        const k = Number(id);
        if (!deckWire.has(k)) deckWire.set(k, deckWired(c));
        return cockpitTip.show(deckTip(c, deckWire.get(k)!, deckGame), x, y);
      }
      cockpitTip.show(id ? controlTip(id, controlStates(camera, settings, cockpitChrono)[id], cockpitDeps) : null, x, y);
    },
  };
  // photo mode (ui/photo.ts): the view alone, one bar for the picture
  let photoMode: PhotoMode | null = null;
  /** the view of exception flown last (S2 — its photograph framed when the photo mode opens in it: S3) */
  let sceneView: string | null = null;
  /** The photo mode opened: in a view of exception still flown (its mission or its challenge), framed as the scene
   *  says once — the camera about the craft, the field, the exposure, the bloom, the depth of field. */
  const openPhoto = () => {
    const v = sceneView ? EXCEPTIONAL_VIEWS.find((x) => x.id === sceneView) : undefined;
    const flown = v && (v.challengeId ? camera.chal?.status === "run" : camera.mission?.run.spec.id === v.id);
    if (v && flown && !replay.active && camera.piloting) {
      const P = v.photo;
      // (the view "around" takes its angle from where the view was on its first step: the scene's set after it)
      const frame = () => (camera.outside = { ...camera.outside, yaw: P.yaw, pitch: P.pitch, dist: P.dist });
      if (settings.shipMount !== "around") {
        setMount("around");
        setTimeout(frame, 250);
      } else frame();
      camera.setFov(P.fov);
      Object.assign(settings, { exposure: P.exposure, bloom: P.bloom, dof: !!P.dof });
      onSettingsChange(["exposure", "bloom", "dof"]);
      panel.toast(tf("Photo of the scene: {0}", P.note));
      sceneView = null;
    }
    openPhotoMode();
  };
  const openPhotoMode = () =>
    (photoMode ??= new PhotoMode({
      settings,
      enter: () => {
        const was = settings.animate;
        playPause(false);
        return () => playPause(was);
      },
      changed: (keys) => {
        onSettingsChange(keys);
        refreshGui();
      },
      setFov: (deg) => camera.viewController().setFov(deg),
      playPause: (on) => playPause(on),
      png: () => void savePNG(),
      render: () => renderDialog.toggle(),
      multi: () => openMultiExposure(),
      video: {
        shots: () => renderDialog.shots(),
        start: (o) => renderDialog.startVideo(o),
        stop: () => renderDialog.stopVideo(),
        state: () => renderDialog.videoState(),
      },
      toast: (x) => panel.toast(x),
    })).open();

  /** The replay opened (or its trailer): why not said. */
  const replayOpen = (trailer: boolean) => {
    const why = replay.open({ trailer });
    if (why) panel.toast(why);
    return why;
  };
  // ---- the replay and its trailer (ui/replay.ts, S3): the tape drawn again under the replay's cameras, the flight held
  /** the field when the replay opened (its cameras' when they have none of their own); a photo over it: the photo's */
  let replayFov = 60,
    replayPhoto = false;
  const replay = new ReplayPlayer<ReplayData>({
    tape,
    blocked: () =>
      netPanel.net?.room
        ? t("In a room the others fly on: no replay")
        : renderer.offlineActive
          ? t("A render is running: wait for it")
          : !camera.piloting
            ? t("Fly a craft first (F1)")
            : null,
    enter: () => {
      if (camera.spectating) setSpectator(false);
      photoMode?.close();
      const was = { settings: { ...settings }, time: sim.time, water: renderer.water.clock };
      replayFov = settings.fov;
      replayTrails.reset();
      return () => {
        photoMode?.close();
        Object.assign(settings, was.settings);
        sim.setTime(was.time);
        renderer.water.clock = was.water;
        camera.sync();
        refreshGui();
        touch();
        touchDisplay();
      };
    },
    apply: (f, pose, next, u) => {
      const d = f.data;
      Object.assign(settings, poseBetween(d.pose, next.data.pose, u));
      settings.shipMount = pose.up ? "director" : "cockpit";
      settings.shipLookYaw = 0;
      settings.shipLookPitch = 0;
      if (!replayPhoto) settings.fov = pose.fov ?? replayFov;
      renderer.shipPose = { eye: pose.eye, aim: pose.aim, up: pose.up };
      renderer.shipPlace = null;
      renderer.shipThrust = d.thrust;
      renderer.shipPlasma = d.plasma;
      renderer.jetPose = d.jet;
      // (the others where they were, on this camera's axes)
      const S = shipToCamera({ eye: pose.eye, aim: pose.aim, up: pose.up }, 0, 0).S as M3r;
      renderer.combatOthers = othersTo(othersBetween(d.others, next.data.others, u), (v) => mulS(S, v));
      renderer.othersFromView = false;
      renderer.seaWakes = d.wakes;
      renderer.shipContrails = trailsAt(tape.index(f.t), u);
      renderer.shipReentry = null;
      renderer.shake = [0, 0];
      renderer.water.clock = d.water + (next.data.water - d.water) * u;
      sim.time = d.time + (next.data.time - d.time) * u;
      sim.timeDirty = true;
      setSceneTime(sim.time);
    },
    cockpit: () => mountPose("cockpit"),
    booms: (f) => f.data.booms,
    fov: () => settings.fov,
    photo: (onClose) => {
      replayPhoto = true;
      openPhoto();
      if (photoMode)
        photoMode.onClosed = () => {
          replayPhoto = false;
          onClose();
        };
    },
    video: (frames, fps, draft) => {
      replayTrails.reset();
      const out = frames.map((x, i) => ({
        t: i / fps,
        settings: {
          ...poseBetween(x.f.data.pose, x.next.data.pose, x.u),
          shipMount: x.pose.up ? "director" : "cockpit",
          shipLookYaw: 0,
          shipLookPitch: 0,
          fov: x.pose.fov ?? replayFov,
        } as Partial<Settings>,
        state: {
          time: x.f.data.time + (x.next.data.time - x.f.data.time) * x.u,
          water: x.f.data.water + (x.next.data.water - x.f.data.water) * x.u,
          ev: x.f.data.exp,
          ship: { eye: x.pose.eye, aim: x.pose.aim, up: x.pose.up },
          thrust: x.f.data.thrust,
          plasma: x.f.data.plasma,
          path: null,
          others: othersTo(othersBetween(x.f.data.others, x.next.data.others, x.u), (v) =>
            mulS(shipToCamera({ eye: x.pose.eye, aim: x.pose.aim, up: x.pose.up }, 0, 0).S as M3r, v),
          ),
          jet: x.f.data.jet,
          wakes: x.f.data.wakes,
          // (the trails as they were: played again up to this frame, copied — the buffer is the replay's)
          contrails: ((c) => c && { data: c.data.slice(0, c.n * SEG_FLOATS), n: c.n })(trailsAt(tape.index(x.f.t), x.u)),
        } as TakeState,
      }));
      // (the scene put back first: the video's own snapshot is then the flight's)
      replay.close();
      take.load(out, { ...settings });
      renderDialog.takeChanged();
      return renderDialog.startVideo({ shot: "take", fps, draft });
    },
    title: () => {
      const g = camera.geoNow();
      const where =
        camera.mission?.run.spec.title ??
        (g ? `${Math.abs(g.lat).toFixed(2)}° ${g.lat >= 0 ? "N" : "S"} · ${Math.abs(g.lon).toFixed(2)}° ${g.lon >= 0 ? "E" : "W"}` : "");
      return {
        craft: VESSELS[fleet.active].name,
        place: where,
        date: dateOf(sim.time).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }),
      };
    },
    caption: (m) => {
      const u = unitsFor(settings);
      const parts = [u.fSpd(m.speed)];
      if (m.agl < 1000) parts.push(tf("{0} over the ground", u.fAlt(m.agl)));
      if (m.nz > 4) parts.push(`${m.nz.toFixed(1)} g`);
      return parts.join(" · ");
    },
    toast: (x) => panel.toast(x),
  });

  // ---- the four modes (game/modes.ts, PLAN-MODES-AAA M1): the ship, on foot, the free camera, photo — read from
  // the state each frame, changed by the top bar's tabs, F1–F4, TARS (set_mode) and __bh.mode
  /** the mode the photo mode was opened over (it goes back to it) */
  let photoOver: Exclude<GameMode, "photo"> | null = null;
  function modeState(ground = false): ModeState {
    const pil = camera.piloting;
    return {
      ship: settings.ship,
      piloting: pil,
      spectating: camera.spectating && !camera.character.active,
      onFoot: camera.character.active,
      photo: !!photoMode?.isOpen,
      photoOver,
      landedStill: pil && !!(camera.ourLanded || camera.landed) && (camera.airInfo?.()?.speed ?? 0) <= 0.5,
      groundBelow: ground && !camera.character.active ? (camera.viewController().groundBelow()?.body ?? null) : null,
      rendering: renderer.offlineActive,
    };
  }
  const gameMode = (): GameMode => modeOf(modeState());
  /** The walk left for the ship or the free camera: with a ship flown, the walker's camera stays out as the
   *  spectator (carried back onto the ship for the Ship mode); without one, the free camera where it stood. */
  function leaveWalk(to: "ship" | "free") {
    const ch = camera.character;
    if (camera.piloting) {
      ch.stop({ keepView: true });
      if (to === "ship") camera.stopSpectator();
    } else {
      const v = camera.spectator?.s;
      if (v) {
        for (const k of [...POSE_KEYS, "velR", "velT", "velP", "motion"] as const)
          (settings as unknown as Record<string, unknown>)[k] = v[k];
        settings.rotation = "free";
        settings.lookAt = false;
      }
      ch.stop();
      camera.sync();
    }
    syncButtons();
    touch();
  }
  /** One step of a change of mode (`below`: the ground under the view when the change began); why it failed, or null. */
  function runModeStep(step: ModeStep, from: ModeState, below: ReturnType<CameraController["groundBelow"]>): string | null {
    switch (step) {
      case "openPhoto":
        photoOver = baseMode(from);
        openPhoto();
        return null;
      case "closePhoto":
        photoMode?.close();
        photoOver = null;
        return null;
      case "startSpectator":
        setSpectator(true);
        return camera.spectating ? null : t("The spectator leaves a ship flown: fly one first (K)");
      case "stopSpectator":
        if (airportState()) airportStop();
        if (renderer.issViewNow) {
          renderer.issViewNow = null;
          settings.issView = "off";
        }
        setSpectator(false);
        return null;
      case "board":
        // (the airport view and the telescope let go by the boarding itself — controller/character.ts board, every way in)
        return camera.character.board();
      case "stopWalking":
        leaveWalk(planned === "ship" ? "ship" : "free");
        return null;
      case "disembark": {
        // (EVA-2: the airport view, the figures, the EOTS on the gaze and the ISS's view let go by the going out itself —
        //  controller/character.ts prepare, and camera.onEva —, every way out: the pad's Y and the key too)
        if (camera.spectating) setSpectator(false);
        const err = camera.character.disembark();
        if (!err) touch(), syncButtons();
        return err;
      }
      case "walkHere": {
        if (airportState()) airportStop();
        if (renderer.issViewNow) {
          renderer.issViewNow = null;
          settings.issView = "off";
        }
        // (a spectator out: its view becomes the walker's — character.ts prepare)
        if (!below) return t("On foot: no ground near the camera — the Atlas puts the explorer anywhere");
        const err = camera.character.start(below.body, below.lat, below.lon);
        if (!err) touch(), syncButtons();
        return err;
      }
      case "shipOn":
      case "shipOff":
        if (settings.ship !== (step === "shipOn")) actions["btn-ship"]!();
        return null;
    }
  }
  let planned: GameMode | null = null;
  /** The game into a mode (the steps of game/modes.ts planMode); why not, or null. */
  function setGameMode(to: GameMode, quiet = false): string | null {
    const below = camera.character.active ? null : camera.viewController().groundBelow();
    const from = { ...modeState(), groundBelow: below?.body ?? null };
    const p = planMode(from, to, { hatch: camera.character.active && camera.character.accessDistance() <= 3 });
    if ("refused" in p) {
      const why = t(p.refused);
      if (!quiet) panel.toast(why);
      return why;
    }
    planned = to;
    try {
      for (const step of p.steps) {
        const err = runModeStep(step, from, below);
        if (err) {
          if (!quiet) panel.toast(err);
          return err;
        }
      }
    } finally {
      planned = null;
    }
    syncMode();
    if (p.steps.length && !quiet && to !== "photo") panel.toast(tf("Mode: {0}", modeName(to)));
    return null;
  }
  /** The top bar in the mode now: its tab, its groups, the time's bar (compact flying: the HUD's clocks). */
  let shownMode: GameMode | null = null;
  let modeLineAt = 0;
  function syncMode(now = performance.now()) {
    const m = gameMode();
    if (m !== shownMode) {
      shownMode = m;
      topBar.setMode(m);
      transport!.mount(topBar.time, m === "ship");
      if (m !== "photo") photoOver = null;
    }
    if (now - modeLineAt < 250) return;
    modeLineAt = now;
    // (the mode's line: on foot, the world and the place; photo, the way back)
    if (m === "foot") {
      const p = flightHud.ground.localPlace?.();
      // (the place as the on-foot HUD's card writes it: five decimals, the longitude wrapped)
      topBar.setContext(
        p ? (BODY_NAMES[p.body as Target] ?? p.body) : t("On foot"),
        p ? fmtLatLon(p.lat, p.lon, 5, [t("N"), t("S"), t("E"), t("W")]) : "",
      );
    } else if (m === "photo") topBar.setContext(t("Photo"), tf("Esc: back to {0}", modeName(baseMode(modeState()))));
    else topBar.setContext("");
    // (a view without a craft: the tab that takes one says so)
    topBar.setTake(m === "free" && !settings.ship);
    topBar.setIcon("btn-sound", settings.sound ? TB_ICONS.sound : TB_ICONS.mute, !settings.sound);
    // (the tabs a change would refuse now: dimmed, the reason in their tips)
    const st = modeState(true);
    // (the hatch near: once for every tab)
    const hatch = camera.character.active && camera.character.accessDistance() <= 3;
    for (const k of GAME_MODES) {
      const p = k === m ? null : planMode(st, k, { hatch });
      topBar.setAvailable(k, p && "refused" in p ? t(p.refused) : null);
    }
  }

  // the radial wheel (ui/wheel.ts): Tab held opens it, released does the sector pointed at; a tap is
  // still the next target
  const wheel = new RadialWheel();
  // (PLAN-SCANNER-AAA SC0 — the scanner's wheel: ⇧@ held; a mode's sector sends its wave, « Held » switches the held scan)
  const scanModeLabels: Record<ScanMode, { fr: string; en: string }> = {
    structure: { fr: "Structure", en: "Structure" },
    load: { fr: "Chargement", en: "Loading" },
    topo: { fr: "Relief", en: "Relief" },
    ident: { fr: "Identification", en: "Identification" },
    space: { fr: "Espace", en: "Space" },
  };
  const scanStrip = new ScanStrip(document.body, (m) => tr(scanModeLabels[m]));
  const scanLoadRate = new ScanLoadRate();
  // (a declaration: __bh.scanner.state() may be read before this line runs)
  function scanReadout() {
    const sm = renderer?.scanSamples ?? null;
    const a = sm ? aimOf(sm) : null;
    return {
      aim: a ? { lat: a.lat, lon: a.lon, d: a.d, h: a.h, relief: levelOf(a.reliefZ), imagery: levelOf(a.orthoZ) } : null,
      summits: sm ? scanSummits(sm.grid, 6, summitReach(renderer.scanPass?.floats)).length : 0,
      buildings: sm ? scanBuildings(sm.grid).length : 0,
      facts: [...document.querySelectorAll("#scan-strip [data-facts] span")].map((e) => e.textContent ?? ""),
    };
  }
  let scanStripAt = 0;
  let scanStripExtra: ScanStripExtra = {};
  const scanWheelItems = (): WheelItem[] => [
    ...SCAN_MODES.map(
      (m): WheelItem => ({
        label: scanModeLabels[m],
        on: settings.scannerMode === m,
        run: () => {
          scannerApi.pulse(m);
          panel.toast(tf("Scanner: {0}", tr(scanModeLabels[m])));
        },
      }),
    ),
    {
      label: { fr: "Scan tenu", en: "Held scan" },
      on: scanner.held,
      hint: { fr: "Scan tenu allumé ou éteint", en: "Held scan on or off" },
      run: () => {
        scannerApi.hold(!scanner.held);
        panel.toast(scanner.held ? tf("Scanner held: {0}", tr(scanModeLabels[settings.scannerMode])) : t("Scanner off"));
      },
    },
  ];
  /** what the key's gestures ask, done (the frame's tick, the key's up) */
  const scanGestureDo = (evs: ScanGestureEvent[]) => {
    if (!evs.length) return;
    const fx = stepGesture(scanner, evs, performance.now());
    if (fx.wheelOpen) wheel.open(scanWheelItems(), { fr: "Scanner", en: "Scanner" });
    if (fx.wheelRelease) {
      if (wheel.isOpen && wheel.selected >= 0) wheel.activate();
      else if (wheel.isOpen) wheel.close();
    }
    for (const did of fx.did) {
      if (did === "holdOn") panel.toast(tf("Scanner held: {0}", tr(scanModeLabels[settings.scannerMode])));
      else if (did === "holdOff") panel.toast(t("Scanner off"));
      // (SC7: its sounds — the setting's)
      scanCue(did === "pulse" ? "scan-pulse" : did === "holdOn" ? "scan-on" : "scan-off");
    }
  };
  /** the scanner's key as it went down (its up is that code's, whatever Shift does by then) */
  let scanKeyCode = "";
  addEventListener("keyup", (e: KeyboardEvent) => {
    if (!scanKeyCode || e.code !== scanKeyCode) return;
    scanKeyCode = "";
    scanGestureDo(scanGesture.up(e.timeStamp));
  });
  addEventListener("blur", () => {
    scanKeyCode = "";
    scanGestureDo(scanGesture.cancel());
  });
  /** The F-35's wheel: its own systems — no rocket's holds, no flight computer's autopilots, no planets. */
  // (the wheel's « Approach » sector — PLAN-APPROCHES AP8 (§5.4), the F-35's and the A320's: ui/approach-wheel.ts. It replaced
  // the « ILS approach » item and its runways' sub-wheel of 5 Nov 2026)
  const approachSector = (): WheelItem =>
    approachWheel({
      camera,
      settings,
      say: (m) => m && panel.toast(m),
      setting: (k, on) => {
        settings[k] = on;
        onSettingsChange([k]);
        refreshGui();
        scheduleUrlSave();
      },
    });
  const jetWheel = (): WheelItem[] => {
    const M = camera.jetModes;
    const C = camera.combat?.status === "run" ? camera.combat : null;
    const say = (s: string | null) => s && panel.toast(s);
    return [
      {
        label: { fr: "Pilote auto", en: "Autopilot" },
        on: M.alt !== null || M.hdg !== null || M.spd !== null || camera.nav.on.l,
        sub: [
          {
            label: { fr: "Altitude et cap", en: "Altitude & heading" },
            key: "'",
            on: M.alt !== null,
            run: () => say(camera.jetToggle("ap")),
          },
          { label: { fr: "Auto-manette", en: "Autothrottle" }, key: "⇧'", on: M.spd !== null, run: () => say(camera.jetToggle("athr")) },
          {
            label: { fr: "NAV (plan de vol)", en: "NAV (flight plan)" },
            key: "⇧M",
            on: camera.nav.on.l,
            run: () => say(camera.navToggle()),
          },
          {
            label: { fr: "Décollage auto", en: "Auto take-off" },
            key: "U",
            on: !!(camera.rwyRun || camera.stoRun || camera.catRun),
            run: () => pilotAuto("takeoff"),
          },
        ],
      },
      { label: { fr: "Postcombustion", en: "Afterburner" }, key: "⇧Z", on: M.ab, run: () => say(camera.jetToggle("ab")) },
      { label: { fr: "STOVL", en: "STOVL" }, key: "⇧B", on: camera.stovl.on, run: () => say(camera.stovlToggle()) },
      {
        label: { fr: "Train, volets", en: "Gear, flaps" },
        sub: [
          { label: { fr: "Train", en: "Gear" }, key: "G", on: camera.gearDown, run: () => setGear(!camera.gearDown) },
          {
            label: { fr: "Volets", en: "Flaps" },
            key: "P",
            on: (camera.airFlight.cfg.flaps ?? 0) > 0,
            run: () => keyActions.flaps(new KeyboardEvent("keydown")),
          },
          {
            label: { fr: "Aérofreins", en: "Air brake" },
            key: "⇧P",
            on: camera.airBrake > 0,
            run: () => keyActions.airBrake(new KeyboardEvent("keydown")),
          },
        ],
      },
      ...(C
        ? [
            {
              label: { fr: "Armes", en: "Weapons" },
              sub: [
                { label: { fr: "Arme suivante", en: "Next weapon" }, key: "=", run: () => say(camera.combatTrigger("weapon")) },
                { label: { fr: "Verrouiller", en: "Lock" }, key: "Tab", run: () => say(camera.combatTrigger("lock")) },
                { label: { fr: "Leurres", en: "Decoys" }, key: "−", run: () => say(camera.combatTrigger("cm")) },
                { label: { fr: "Fin du combat", en: "End the fight" }, run: () => camera.combatEnd() },
              ],
            },
          ]
        : []),
      // (the F-35's radar, always on: its lock, its mode — controller/radar.ts)
      {
        label: { fr: "Radar", en: "Radar" },
        sub: [
          { label: { fr: "Verrou suivant", en: "Next lock" }, key: "Tab", run: () => say(camera.radarLockNext()) },
          { label: { fr: `Mode (${camera.radar.mode})`, en: `Mode (${camera.radar.mode})` }, run: () => say(camera.radarMode()) },
          { label: { fr: "Lâcher le verrou", en: "Drop the lock" }, run: () => (camera.radar.unlock(), say(t("Lock dropped"))) },
          { label: { fr: "Intercepter", en: "Intercept" }, key: "⇧Tab", on: !!camera.icpt, run: () => say(camera.icptStart()) },
          // (in formation with the airliner locked — the real traffic: controller/traffic.ts)
          { label: { fr: "Formation sur la cible", en: "Formation on the lock" }, run: () => say(camera.trafficForm()) },
        ],
      },
      // (the flight: the leader's orders, the AI wingmen, a room player's wing — controller/orders.ts, ui/netsession.ts)
      { label: { fr: "Patrouille", en: "Flight" }, on: !!camera.form, sub: orderItems() },
      // (the approach — PLAN-APPROCHES AP8)
      approachSector(),
      // (the ways flown: the plan, the autopilot's modes — A3)
      {
        label: { fr: "Navigation", en: "Navigation" },
        on: camera.nav.on.l,
        sub: [
          { label: { fr: "Plan de vol", en: "Flight plan" }, key: "⇧O", on: camera.nav.on.l, run: () => routePanel.open() },
          { label: { fr: "Modes du pilote automatique", en: "Autopilot modes" }, sub: modeItems() },
          { label: { fr: "Carte", en: "Map" }, key: "M", on: flightHud.mapView, run: () => flightHud.toggleMapView() },
          { label: { fr: "Carte de mission", en: "Mission map" }, on: !!camera.mission, run: () => missionMap.open() },
          { label: { fr: "Préparer un vol", en: "Prepare a flight" }, run: () => flightHub.open() },
        ],
      },
      // (what to fly: the school, the challenges and fights, the views of exception)
      {
        label: { fr: "Leçons et défis", en: "Lessons & challenges" },
        on: !!C || camera.chal?.status === "run" || !!camera.mission || !!camera.course,
        sub: [
          {
            label: { fr: "École de vol", en: "Flight school" },
            hint: { fr: "Démonstrations, leçons guidées, essais notés", en: "Demonstrations, guided lessons, graded tries" },
            on: !!camera.course,
            run: () => flightSchool(instrHost),
          },
          {
            label: { fr: "Défis, combats, missions", en: "Challenges, fights, missions" },
            on: !!C || camera.chal?.status === "run" || !!camera.mission,
            run: () => challengePanel.open(),
          },
          { label: { fr: "Vues d'exception", en: "Views of exception" }, run: () => openViews(viewsHost) },
        ],
      },
      // (the camera: the view, a photo, the replay and its trailer)
      {
        label: { fr: "Caméra", en: "Camera" },
        sub: [
          { label: { fr: "Vue suivante", en: "Next view" }, key: "V", run: () => keyActions.mount(new KeyboardEvent("keydown")) },
          { label: { fr: "Photo", en: "Photo" }, run: openPhoto },
          { label: { fr: "Replay", en: "Replay" }, run: () => replayOpen(false) },
          { label: { fr: "Bande-annonce", en: "Trailer" }, run: () => replayOpen(true) },
        ],
      },
    ];
  };

  /** The leader's orders as a wheel (F2): each to the room's wingmen and the AI's; the formations a wheel of their own. */
  /** The F-35's autopilot modes (A3 — controller/jetmodes.ts): the orbit, the hold, the terrain following, the tanker,
   *  the ILS, a point flown to on the map, the aerobatics' demonstrations. */
  const modeItems = (): WheelItem[] => {
    const say = (s: string | null) => s && panel.toast(s);
    const g = () => camera.geoNow();
    return [
      {
        label: { fr: "Orbite ici (droite)", en: "Orbit here (right)" },
        on: !!camera.orbitMode,
        run: () => say(camera.orbitStart({ dir: 1 })),
      },
      { label: { fr: "Orbite ici (gauche)", en: "Orbit here (left)" }, run: () => say(camera.orbitStart({ dir: -1 })) },
      {
        label: { fr: "Hippodrome ici", en: "Hold here" },
        on: !!camera.holdPat,
        run: () => {
          const p = g();
          if (p) say(camera.holdStart({ lat: p.lat, lon: p.lon }, p.track));
        },
      },
      {
        label: { fr: "Suivi de terrain", en: "Terrain following" },
        on: camera.tfAgl != null,
        sub: [
          ...JET_MODES.tfHeights.map((h) => ({
            label: { fr: `${h} m`, en: `${h} m` },
            on: camera.tfAgl === h,
            run: () => say(camera.tfStart(h)),
          })),
          { label: { fr: "Coupé", en: "Off" }, run: () => say(camera.tfStart(null)) },
        ],
      },
      {
        label: { fr: "Ravitaillement en vol", en: "Air refuelling" },
        on: !!camera.aar,
        sub: [
          { label: { fr: "Ravitailleur à 25 km", en: "Tanker 25 km ahead" }, run: () => say(camera.tankerStart({ near: false })) },
          { label: { fr: "Ravitailleur tout près", en: "Tanker close by" }, run: () => say(camera.tankerStart({ near: true })) },
          ...(["auto", "assisted", "manual"] as const).map((m) => ({
            label:
              m === "auto"
                ? { fr: "Automatique", en: "Automatic" }
                : m === "assisted"
                  ? { fr: "Assisté", en: "Assisted" }
                  : { fr: "Manuel", en: "Manual" },
            on: camera.aarModeNow() === m,
            run: () => say(camera.aarModeSet(m)),
          })),
          { label: { fr: "Coupé", en: "Off" }, run: () => say(camera.modesOff()) },
        ],
      },
      { label: { fr: "Voler vers… (carte)", en: "Fly to… (map)" }, run: () => missionMap.open() },
      { label: { fr: "Voltige (démonstration)", en: "Aerobatics (demonstration)" }, run: () => challengePanel.open() },
      { label: { fr: "Modes coupés", en: "Modes off" }, run: () => say(camera.modesOff()) },
    ];
  };
  const orderItems = (): WheelItem[] => {
    const say = (s: string | null) => s && panel.toast(s);
    const order = (id: OrderId, arg?: string) => say(camera.flightOrder(id, arg));
    const item = (id: OrderId): WheelItem => ({ label: { fr: ORDERS[id].fr, en: ORDERS[id].en }, run: () => order(id) });
    // (in a room: a wingman's place on each player flying — the formation flown for us, the first place free on
    // his wing —; again on him, or Leave: off)
    const wings: WheelItem[] = netSession.leaders().map((p) => ({
      label: { fr: `Ailier de ${p.name}`, en: `${p.name}'s wingman` },
      hint: { fr: "Formation automatique sur son aile", en: "The formation flown on his wing for you" },
      on: camera.form?.slot === p.slot,
      run: () => say(netSession.formation(p.slot)),
    }));
    if (camera.form)
      wings.push({
        label: { fr: "Quitter la formation", en: "Leave the formation" },
        run: () => {
          camera.formOff();
          say(t("Formation off — altitude, heading and speed held"));
        },
      });
    return [
      ...wings,
      // (the AI wingmen: none to three, in turn — controller/wingmen.ts)
      {
        label: { fr: `Ailiers IA (${settings.wingmen})`, en: `AI wingmen (${settings.wingmen})` },
        on: settings.wingmen > 0,
        run: () => {
          settings.wingmen = (settings.wingmen + 1) % 4;
          say(settings.wingmen ? tf("AI wingmen: {0}", settings.wingmen) : t("AI wingmen: none"));
        },
      },
      item("rejoin"),
      {
        label: { fr: "Formation", en: "Formation" },
        sub: FORMATION_IDS.map((id) => ({
          label: { fr: FORMATIONS[id].fr, en: FORMATIONS[id].en },
          on: settings.formShape === id,
          run: () => order("shape", id),
        })),
      },
      item("breakL"),
      item("breakR"),
      // (the fight's orders, the flight's others: wheels of their own — the main one kept to a glance)
      {
        label: { fr: "Ordres de combat", en: "Combat orders" },
        sub: [item("attack"), item("engage"), item("cover")],
      },
      {
        label: { fr: "Autres ordres", en: "More orders" },
        sub: [
          item("tighten"),
          item("loosen"),
          item("hold"),
          item("rtb"),
          // (the pass for the spectators: the tight diamond, the camera standing ahead on the way — the fly-by's)
          {
            label: { fr: ORDERS.show.fr, en: ORDERS.show.en },
            run: () => {
              order("show");
              setTimeout(() => (settings.shipMount = "flyby"), 4000);
            },
          },
        ],
      },
    ];
  };
  /** The spacecraft's wheel (PLAN-VAISSEAUX X5 — ui/spacewheel.ts): the craft's holds, autopilots, systems, docking,
   *  fleet; the Ranger's aircraft entries only while it flies as a plane. */
  const spaceWheelNow = (): WheelItem[] => {
    const P = camera.pilot;
    const V = VESSELS[fleet.active];
    const say = (m: string | null | undefined) => m && panel.toast(m);
    const ring = fleet.active === "endurance" ? camera.ringInfo() : null;
    const hole = cameraFrame(settings).region === "hole";
    const near = hole ? new Set(camera.holeCrafts(camera.viewTime()).map((q) => q.id)) : null;
    const vessels = VESSEL_IDS.filter(
      (v) => isSpacecraft(v) && (!near || v === fleet.active || fleet.assembly(fleet.active).includes(v) || near.has(v)),
    ).map((id) => ({ id, name: VESSELS[id].name }));
    const flipSetting = (k: "navLights" | "landingLights") => {
      settings[k] = !settings[k];
      onSettingsChange([k]);
      refreshGui();
    };
    return spaceWheel(
      {
        vessel: fleet.active as SpacecraftId,
        planeMode: !!V.flies && settings.flightMode === "plane",
        lands: V.lands,
        sas: P.sas,
        hold: P.hold,
        auto: P.auto,
        docked: camera.docked,
        rcsTranslate: camera.rcsMode === "translate",
        gearDown: camera.gearDown,
        shuttle:
          fleet.active === "shuttle"
            ? {
                bay: camera.shuttleBay,
                brake: camera.airBrake > 0,
                chute: camera.shuttle.chute !== "stowed" && camera.shuttle.chute !== "gone",
                ...(camera.shuttleReal()
                  ? {
                      prop: {
                        engines: camera.shuttleProp.engines,
                        dap: camera.shuttleProp.dap,
                        mode: camera.shuttleDapMode(),
                        fwd: camera.shuttleProp.fwd.dump,
                      },
                    }
                  : {}),
                pad: camera.padNow(),
                bail: !camera.ejection && !bailRefused(camera),
                arm: camera.armInfo(),
                itself: { plans: autoPlans(camera), now: camera.shuttleAutoNow() },
                aligning: camera.orbiter.phase === "orbit" ? camera.orbiter.aligning || !!camera.orbiter.state.align?.turning : undefined,
              }
            : null,
        navLights: settings.navLights,
        landingLights: settings.landingLights,
        nodes: camera.plan.nodes.length,
        mapOpen: flightHud.mapView,
        ringRpm: ring ? ring.rpm : null,
        vessels,
        assist: settings.spaceAssist,
        failures: camera.systemsInfo()?.failures.length ?? 0,
        course: !!camera.course,
        challenge: camera.chal?.status === "run",
        mission: !!camera.mission || !!camera.spaceMission,
        route: camera.nav.on.l,
        ils: !!camera.ilsRun,
        // (an aircraft's « Approach » sector — PLAN-APPROCHES AP8)
        approach: isAircraft(fleet.active) ? approachSector() : null,
        dockFilm: canFilm(camera) ? dockFilmed(camera) : undefined,
        sight: fleet.active === "shuttle" ? sighting(camera) : undefined,
        room: !!netPanel.net?.room,
        netTarget: isNetTarget(settings.target) ? netTargets.name(settings.target as never) : null,
      },
      {
        sas: pilotSas,
        hold: pilotHold,
        auto: pilotAuto,
        keep: () => say(camera.keepKey()),
        undock: () => camera.undock(),
        dockFilm: () => dockFilmKey(),
        sight: () => sightKey("aft"),
        refuel: () => say(camera.refuelFromDocked()),
        recover: () => say(camera.recoverStart()),
        computer: (tab) => {
          if (!flightHud.mapView) flightHud.toggleMapView();
          flightComputer.show(true);
          flightHud.showTablet();
          tablet.setPage("computer");
          flightComputer.openTab(tab);
        },
        missionPlan: () => missionPlan.open(),
        execute: () => pilotAuto(camera.transfer || camera.pilot.auto === "transfer" ? "transfer" : "node"),
        gear: () => setGear(!camera.gearDown),
        lights: (w) => flipSetting(w === "nav" ? "navLights" : "landingLights"),
        rcsMode: () => say(camera.rcsModeToggle()),
        shuttle: (w) =>
          w === "bay"
            ? say(camera.shuttleBaySet())
            : w === "chute"
              ? say(camera.shuttleChuteToggle())
              : keyActions.airBrake(new KeyboardEvent("keydown")),
        shuttleEngines: (e) => say(camera.shuttleEngines(e)),
        shuttleDap: (b) => say(camera.shuttleDap(b)),
        shuttleFwd: (on) => {
          if (on && !camera.shuttleProp.fwd.arm) camera.shuttleFwd("arm");
          say(camera.shuttleFwd(on ? "dump" : "off"));
        },
        pad: (what, o) => say(camera.padDo(what, o)),
        bail: () => say(camera.eject()),
        arm: (what) => say(camera.armOrder(what)),
        itself: (p) => say(camera.shuttleAutoSet(p)),
        armView: (m) => setMount(m),
        align: () => say(camera.orbiterAlign()),
        systems: () => {
          if (!flightHud.mapView) flightHud.toggleMapView();
          flightHud.showTablet();
          tablet.setPage("systems");
        },
        ack: () => void alarms.silence(),
        ring: (d) => say(camera.ringSet(d)),
        nextTarget: () => nextTarget(1),
        vessel: (id) => {
          settings.vessel = id;
          refreshGui();
          scheduleUrlSave();
        },
        map: () => flightHud.toggleMapView(),
        place: () => placePanel.open(),
        assist: (lv) => {
          settings.spaceAssist = lv;
          onSettingsChange(["spaceAssist"]);
          refreshGui();
          panel.toast(
            tf("Assistance: {0}", { manual: t("Manual"), realistic: t("Realistic"), assisted: t("Assisted"), beginner: t("Beginner") }[lv]),
          );
        },
        flightMode: () => keyActions.flightMode(new KeyboardEvent("keydown")),
        hudKind: () => keyActions.hudKind(new KeyboardEvent("keydown")),
        precision: () => keyActions.precision(new KeyboardEvent("keydown")),
        school: () => flightSchool(instrHost),
        // (a spacecraft's challenges — X10)
        challenges: () =>
          spaceChallengePanel(
            (id) => panel.toast(spaceChallengePlace(id)),
            netPanel.net?.room ? (id) => panel.toast(netSession.proposeChallenge(id)) : undefined,
          ),
        // (a spacecraft's missions and the Interstellar campaign — X11)
        missions: () => spaceMissionPanel(spaceMissionHost),
        // (the room's fleet — N1: its panel, an order to the pilot targeted)
        roomFleet: () => netPanel.openTab("fleet"),
        fleetOrder: (o) => {
          const slot = isNetTarget(settings.target) ? Number(String(settings.target).slice(4)) : -1;
          panel.toast(slot >= 0 ? netSession.spaceOrder(slot, o) : t("Target another pilot's craft first"));
        },
        nextView: () => keyActions.mount(new KeyboardEvent("keydown")),
        photo: openPhoto,
        replay: (trailer) => replayOpen(trailer),
        route: () => routePanel.open(),
        missionMap: () => missionMap.open(),
        ilsToggle: () => panel.toast(camera.ilsRun || camera.a320App ? (camera.ilsOff(), t("ILS approach off")) : camera.ilsStart()),
        hub: () => flightHub.open(),
      },
    );
  };
  /** The helicopters' wheel (PLAN-NAVETTE-HELICOPTERES H9 — ui/heliwheel.ts): each item the controller's own order, said. */
  const heliWheelNow = (): WheelItem[] => {
    const N = camera.heliNow();
    if (!N) return spaceWheelNow();
    const say = (m: string | null | undefined) => void (m && panel.toast(m));
    const U = unitsFor(settings);
    const g = camera.geoNow();
    return heliWheel(
      {
        ...{ onGround: N.onGround, lost: !!N.lost, heading: N.heading, air: N.air, agl: N.agl, alt: g?.alt ?? N.h },
        ...{ ap: N.ap, go: N.go, tour: !!N.tour, mode: N.mode, guard: N.guard },
        ...{ plan: camera.nav.route.wps.length > 0, ship: !!camera.carriers?.length, armed: N.armed, floats: N.floats > 0 },
        ...{ hoist: !!camera.flownHeli()?.K.hoist, line: N.line && { from: N.line.from, out: N.line.length > 1 }, search: N.search },
        ...{ doors: N.doors[2]! > 0.5, engines: N.engines, landingLights: settings.landingLights },
        failures: camera.heliRun ? Object.values(camera.heliRun.sys.failed).filter(Boolean).length : 0,
        ...{ task: N.task && N.task.state === "flown" ? N.task.id : null, tasks: heliTasks() },
        vessels: (["h145", "ec130", "f35", "a320", "drone"] as const).map((id) => ({ id, name: VESSELS[id].name })),
        ...{ vessel: fleet.active, mapOpen: flightHud.mapView, room: !!netPanel.net?.room },
        wings: netSession.leaders().map((p) => ({ ...p, on: netSession.formSlot() === p.slot })),
        ...{ spd: U.fSpd, len: U.fAlt },
      },
      {
        system: (a) => say(camera.heliSystem(a)),
        ap: (ask) => say(camera.heliAp(ask)),
        apOff: () => (camera.heliApOff(), say(t("Autopilot off"))),
        tour: (o) => say(camera.heliTour(o)),
        wing: (slot) => say(netSession.formation(slot)),
        propose: (id) => say(netSession.proposeChallenge(heliChallenge(id))),
        help: (m) => say(camera.heliHelp(m)),
        line: (a, kind) => say(camera.heliLine(a, kind)),
        arm: (on) => say(camera.heliSwitch("floats", on ? 1 : 0)),
        lights: () => {
          settings.landingLights = !settings.landingLights;
          onSettingsChange(["landingLights"]);
          refreshGui();
        },
        ack: () => void alarms.silence(),
        task: (id) => (id ? heliTaskGo(id) : say(camera.heliTaskStop())),
        challenges: () => challengePanel.open(),
        vessel: (id) => {
          settings.vessel = id;
          refreshGui();
          scheduleUrlSave();
        },
        map: () => flightHud.toggleMapView(),
        route: () => routePanel.open(),
        place: () => placePanel.open(),
        hub: () => flightHub.open(),
        hudKind: () => keyActions.hudKind(new KeyboardEvent("keydown")),
        nextView: () => keyActions.mount(new KeyboardEvent("keydown")),
        photo: openPhoto,
        replay: (trailer) => replayOpen(trailer),
        roomFleet: () => netPanel.openTab("fleet"),
      },
    );
  };
  /** The drone's wheel (ui/dronewheel.ts): each item its handle's own action (drone/api.ts), said. */
  const droneWheelNow = (): WheelItem[] => {
    const N = droneHandle.state();
    if (!N) return [];
    const say = (m: string | null | undefined) => void (m && panel.toast(m));
    const D = camera.onDronePadAction!;
    return droneWheel(
      {
        ...{
          armed: N.armed,
          photo: !!N.photo,
          mode: N.photo?.mode ?? N.mode,
          turtle: N.flying === "turtle" || !!camera.droneRun?.radio.switches.crashflip,
        },
        altHold: N.altHold?.baro ? N.altHold.switch : null,
        model: camera.droneRun!.craft.dronePreset,
        models: DRONE_PRESET_IDS.map((id) => ({
          id,
          name: { fr: translateTo(DRONE_PRESET_TEXT[id].label, "fr"), en: DRONE_PRESET_TEXT[id].label },
        })),
        lessons: DRONE_LESSONS.map((x) => ({ id: x.id, name: x.title })),
        races: DRONE_COURSES.map((x) => ({ id: x.id, name: x.title })),
        ...{ lesson: N.lesson?.id ?? null, race: N.race?.course ?? null, demo: !!N.race?.demo, map: settings.droneMap },
        vessels: (["h145", "ec130", "f35", "a320"] as const).map((id) => ({ id, name: VESSELS[id].name })),
        room: !!netPanel.net?.room,
      },
      {
        arm: () => say(camera.droneSystem("arm")),
        mode: (m) => say(droneHandle.mode(m as Parameters<typeof droneHandle.mode>[0])),
        altHold: () => say(camera.droneSystem("althold")),
        turtle: () => say(camera.droneSystem("turtle")),
        relaunch: () => say(camera.droneSystem("relaunch")),
        model: (id) => say(droneModelTake(id as DronePresetId)),
        lesson: (id) => say(droneHandle.lesson(id)),
        race: (id) => say(droneHandle.race(id)),
        demo: () => say(droneHandle.demo()),
        tilt: (up) => D(up ? "tiltUp" : "tiltDown"),
        map: () => D("map"),
        nextView: () => D("view"),
        photo: openPhoto,
        replay: () => replayOpen(false),
        settings: () => playerSettings.open(),
        place: () => placePanel.open(),
        vessel: (id) => {
          settings.vessel = id;
          refreshGui();
          scheduleUrlSave();
        },
        roomFleet: () => netPanel.openTab("fleet"),
      },
    );
  };
  // (the A320's own wheel — PLAN-A320-VOL-AAA W1: its FCU, its configuration, its instruments, the easy take-off, its assistance —
  // each item what a control of its deck does: FlightGear's call through deckCall, or its levers)
  const a320WheelNow = (): WheelItem[] => {
    const F = (camera.a320Fmgc ??= new Fmgc());
    const P = deckPoser.props;
    const A = camera.a320;
    const say = (m: string | null | undefined) => m && panel.toast(m);
    return a320Wheel(
      {
        ap: !!F.ap,
        athr: !!F.athr,
        fd: !!F.fd1,
        loc: F.locArm || F.lat === "LOC" || F.lat === "LOC*",
        appr: F.apprArm,
        exped: F.exped,
        vert: F.vert,
        lat: F.lat,
        spd: F.spd,
        spdManaged: F.spdManaged,
        hdg: F.hdg,
        alt: F.alt,
        vs: F.vs,
        altStep: F.altStep,
        flapLever: Math.round((camera.airFlight.cfg.flaps ?? 0) * 4),
        gearDown: camera.gearDown,
        speedBrake: camera.airBrake,
        spoilersArmed: camera.a320Splr !== "off",
        autobrake: A?.autobrake ?? 0,
        reverse: (camera.a320Reverse ?? 0) > 0,
        park: !!camera.a320Park,
        ndMode: String(P["instrumentation/efis/nd/display-mode"] ?? "ARC"),
        ndRange: Number(P["instrumentation/efis/inputs/range-nm"] ?? 40),
        std: Number(P["instrumentation/altimeter/std"] ?? 0) > 0.5,
        onGround: !!(camera.rolling || camera.ourLanded),
        easyTakeoff: !!camera.a320To,
        assist: settings.a320Assist,
        approach: approachSector(),
        route: camera.nav.route.wps.length >= 2,
      },
      {
        nasal: (fn, ...args) => void deckCall(deckGame, P, { fn, args }),
        exped: () => F.expedToggle(),
        gear: () => setGear(!camera.gearDown),
        flapLever: (k) => {
          camera.airFlight.cfg.flaps = k / 4;
          panel.toast(tf("Flaps {0}", ["0", "1", "2", "3", "FULL"][k]!));
        },
        speedBrake: (v) => {
          camera.airBrake = v;
        },
        spoilersArm: () => {
          camera.a320Splr = camera.a320Splr === "off" ? "armed" : "off";
        },
        autobrake: (k) => void deckCall(deckGame, P, { fn: "systems.Autobrake.arm_autobrake", args: [k] }),
        reverse: () => say(camera.a320ReverseToggle()),
        park: () => {
          camera.a320Park = !camera.a320Park;
        },
        nav: () => say(camera.navToggle()),
        easyTakeoff: () => say(camera.a320EasyTakeoff()),
        assist: (level) => panel.setValue("a320Assist", level),
        nextView: () => nextView(1),
        hub: () => flightHub.open(),
        place: () => placePanel.open(),
        school: () => flightSchool(instrHost),
        challenges: () => challengePanel.open(),
        photo: openPhoto,
        replay: replayOpen,
      },
    );
  };
  /** Visual Copilot Deck ("Assisté Visuel", ui/visual-assist.ts): live explained autopilots & FCU connected 1:1 to wheel & 3D cockpit. */
  const visualAssistDeck = new VisualAssistDeck(
    {
      read: (): VisualAssistSnapshot | null => {
        if (!camera.piloting || camera.character.active || camera.ejection) return null;
        const vid = fleet.active;
        const vName = VESSELS[vid]?.name ?? vid;
        const onGround = !!(camera.rolling || camera.ourLanded);
        const air = camera.airInfo();
        const aglFt = (camera.geoNow()?.alt ?? 0) * 3.28084;
        const iasKt = (air.speed ?? 0) * 1.943844;
        const P = camera.pilot;
        const anyAuto =
          P.auto !== "none" ||
          P.hold !== "none" ||
          !!camera.spaceRecover ||
          !!camera.a320To ||
          !!camera.rwyRun ||
          !!camera.stoRun ||
          !!camera.catRun ||
          !!camera.trapRun ||
          !!camera.ilsRun ||
          !!camera.a320App ||
          !!camera.warAuto ||
          !!camera.recovering ||
          camera.nav.on.l ||
          camera.nav.on.v ||
          camera.jetModes.alt !== null ||
          camera.jetModes.hdg !== null ||
          camera.jetModes.spd !== null ||
          !!camera.a320Fmgc?.ap ||
          !!camera.a320Fmgc?.athr;
        if (vid === "a320") {
          const F = camera.a320Fmgc;
          return {
            kind: "a320",
            vesselName: vName,
            onGround,
            aglFt: camera.a320FmgcIn?.ra ?? aglFt,
            iasKt: camera.a320FmgcIn?.ias ?? iasKt,
            anyAuto,
            a320: {
              ap: !!F?.ap,
              athr: !!F?.athr,
              fd1: !!F?.fd1,
              fd2: !!F?.fd2,
              loc: !!(F && (F.locArm || F.lat === "LOC*" || F.lat === "LOC")),
              appr: !!(F && (F.apprArm || F.vert === "G/S*" || F.vert === "G/S")),
              exped: !!F?.exped,
              vert: F?.vert ?? "ALT",
              lat: F?.lat ?? "HDG",
              spd: F?.spd ?? 250,
              spdManaged: !!F?.spdManaged,
              mach: F?.machMode ? F.mach : null,
              hdg: F?.hdg ?? 0,
              alt: F?.alt ?? 5000,
              vs: F?.vs ?? 0,
              fpa: F?.trkFpa ? F.fpa : null,
              flapLever: Math.round((camera.airFlight.cfg.flaps ?? 0) * 4),
              gearDown: camera.gearDown,
              speedBrake: camera.airBrake,
              spoilersArmed: camera.a320Splr !== "off",
              autobrake: camera.a320?.autobrake ?? 0,
              reverse: (camera.a320Reverse ?? 0) > 0,
              park: !!camera.a320Park,
              easyTakeoff: !!camera.a320To,
              route: camera.nav.route.wps.length >= 2,
              throttle: P.throttle,
            },
          };
        }
        if (isAircraft(vid)) {
          const M = camera.jetModes;
          return {
            kind: "f35",
            vesselName: vName,
            onGround,
            aglFt,
            iasKt,
            anyAuto,
            f35: {
              ap: M.hdg !== null || M.alt !== null || camera.nav.on.l || camera.nav.on.v,
              athr: M.spd !== null,
              hdg: M.hdg,
              alt: M.alt,
              spd: M.spd,
              nav: camera.nav.on.l || camera.nav.on.v,
              ils: !!camera.ilsRun,
              stovl: camera.stovl.on,
              ab: M.ab,
              gearDown: camera.gearDown,
              flaps: camera.airFlight.cfg.flaps ?? 0,
              airBrake: camera.airBrake,
              recovering: !!camera.recovering,
              autoTakeoff: !!(camera.rwyRun || camera.stoRun || camera.catRun),
            },
          };
        }
        return {
          kind: "space",
          vesselName: vName,
          onGround,
          aglFt,
          iasKt,
          anyAuto,
          space: {
            sas: P.sas,
            assist: P.assist,
            hold: P.hold,
            auto: P.auto,
            rcsMode: camera.rcsMode ?? "rotate",
            hasRing: !!VESSELS[vid]?.ring,
            ringRpm: camera.ringRpm ?? 0,
            recovering: !!camera.spaceRecover,
            docked: camera.docked,
          },
        };
      },
      releaseAll: () => releaseControls(),
      close: () => {
        panel.setValue("visualAssist", false);
        visualAssistDeck.close();
      },
      // (what the FCU refuses — an AP on the ground, a NAV without a plan —: said)
      a320Fcu: (ask) => {
        const r = fcuAct(camera, ask);
        if (typeof r !== "string") panel.toast(t(r.note));
      },
      a320EasyTakeoff: () => panel.toast(camera.a320EasyTakeoff()),
      a320Nav: () => {
        const s = camera.navToggle();
        if (s) panel.toast(s);
      },
      a320Gear: () => setGear(!camera.gearDown),
      a320FlapsCycle: () => {
        const next = (Math.round((camera.airFlight.cfg.flaps ?? 0) * 4) + 1) % 5;
        camera.airFlight.cfg.flaps = next / 4;
        panel.toast(tf("Flaps {0}", ["0", "1+F", "2", "3", "FULL"][next]!));
      },
      a320SpoilersArm: () => {
        camera.a320Splr = camera.a320Splr === "off" ? "armed" : "off";
        panel.toast(camera.a320Splr !== "off" ? t("Ground spoilers armed") : t("Ground spoilers disarmed"));
      },
      a320Autobrake: () => {
        const s = camera.a320AutobrakeCycle();
        if (s) panel.toast(s);
      },
      a320Park: () => {
        camera.a320Park = !camera.a320Park;
        panel.toast(camera.a320Park ? t("Parking brake set") : t("Parking brake released"));
      },
      a320Reverse: () => {
        const s = camera.a320ReverseToggle();
        if (s) panel.toast(s);
      },
      f35Toggle: (mode) => {
        const say = (s: string | null) => s && panel.toast(s);
        if (mode === "ap") say(camera.jetToggle("ap"));
        else if (mode === "spd") say(camera.jetToggle("athr"));
        else if (mode === "ab") say(camera.jetToggle("ab"));
        else if (mode === "nav") say(camera.navToggle());
        else if (mode === "stovl") say(camera.stovlToggle());
        else if (mode === "gear") setGear(!camera.gearDown);
        else if (mode === "flaps") keyActions.flaps?.(new KeyboardEvent("keydown"));
        else if (mode === "airBrake") keyActions.airBrake?.(new KeyboardEvent("keydown"));
        else if (mode === "ils") keyActions.auto?.(new KeyboardEvent("keydown"), "land");
        else if (mode === "recover") say(camera.recoverStart());
        else if (mode === "autoTakeoff") pilotAuto("takeoff");
      },
      spaceToggle: (mode) => {
        if (mode === "sas") keyActions.sas?.(new KeyboardEvent("keydown"));
        else if (mode === "assist") keyActions.assist?.(new KeyboardEvent("keydown"));
        else if (mode === "prograde" || mode === "retrograde" || mode === "target") pilotHold(mode);
        else if (mode === "hover" || mode === "orbit" || mode === "approach" || mode === "land" || mode === "entry") pilotAuto(mode);
        else if (mode === "rcsMode" || mode === "ringDown" || mode === "ringUp")
          keyActions.spaceSystem?.(new KeyboardEvent("keydown"), mode);
      },
    },
    wm,
  );
  /** The air fleet (PLAN-GUERRE-AAA W1 — controller/airfleet.ts): each member taken over (« Incarner »), an A320 or an
   *  F-35 added to the formation — the F-35's wheel and the A320's alike. */
  // (W13e — Sam: « sélectionner des cibles et les assigner aux membres de l'équipe (IA ou network) »: the target selected — a touch on a
  // screen, a click in the view —, else the lock, given to a member; the fight's targets shared out; all let go)
  const teamTargetsItem = (): WheelItem => {
    const say = (s: string | null) => s && panel.toast(s);
    const P = camera.picture;
    const selId = camera.pictureSelected ?? camera.radar.lock;
    const sel = selId ? P?.byId.get(selId) : undefined;
    const team = camera.teamMembers().filter((m) => m.alive);
    return {
      label: { fr: "Cibles de l'équipe", en: "Team targets" },
      hint: sel
        ? { fr: `Sélection : ${sel.name}`, en: `Selected: ${sel.name}` }
        : { fr: "Sélectionnez une cible (clic, PCD) ou verrouillez", en: "Select a target (click, PCD) or lock one" },
      sub: [
        ...team.map((m) => ({
          label: { fr: `${m.name} ← ${sel?.name ?? "sélection"}`, en: `${m.name} ← ${sel?.name ?? "selection"}` },
          hint: m.target ? { fr: `Sur ${m.target.name}`, en: `On ${m.target.name}` } : { fr: "Sans cible", en: "No target" },
          on: !!m.target,
          run: () => say(camera.assignTarget(m.id)),
        })),
        { label: { fr: "Répartir les cibles", en: "Share out targets" }, run: () => say(camera.assignAuto()) },
        {
          label: { fr: "Planifier le TOT", en: "Plan the TOT" },
          hint: { fr: "Un temps sur cible commun, chacun son créneau", en: "One time on target, each its slot" },
          on: camera.tot != null,
          run: () => say(camera.planTot()),
        },
        ...(camera.tot != null ? [{ label: { fr: "Annuler le TOT", en: "Clear the TOT" }, run: () => say(camera.planTot(null)) }] : []),
        { label: { fr: "Annuler les cibles", en: "Clear targets" }, run: () => say(camera.assignClear()) },
        { label: { fr: "Partager mon SPI", en: "Share my SPI" }, on: !!camera.spiOut, run: () => say(camera.spiShare()) },
        {
          label: { fr: "Page TEAM", en: "TEAM page" },
          run: () => {
            jetPcd.show(2, "TEAM");
            jetPcd.full(1, true);
          },
        },
      ],
    };
  };
  const fleetSector = (): WheelItem => {
    const say = (s: string | null) => s && panel.toast(s);
    const members = camera.fleetMembers().filter((m) => !m.you && m.alive);
    const kind = (m: { type: string }) => (m.type === "a320" ? "A320" : "F-35");
    const here = () => camera.geoNow();
    return {
      label: { fr: "Flotte", en: "Fleet" },
      hint: { fr: `${members.length} appareil(s) avec vous`, en: `${members.length} craft with you` },
      sub: [
        {
          label: { fr: "Gestion de flotte…", en: "Fleet management…" },
          hint: { fr: "Carte, ordres, plans de vol", en: "Map, orders, flight plans" },
          run: () => fleetPanel.open(),
        },
        teamTargetsItem(),
        // (each craft its own orders — PLAN-GUERRE-AAA W2 —: taken over, back in the formation, held, following, landing, sent away)
        ...members.map((m) => ({
          label: { fr: `${m.name} (${kind(m)})`, en: `${m.name} (${kind(m)})` },
          hint: { fr: m.order, en: m.order },
          sub: [
            { label: { fr: "Incarner", en: "Take over" }, run: () => say(camera.possess(m.k)) },
            {
              label: { fr: "En formation", en: "In formation" },
              on: m.role === "wing",
              run: () => say(camera.fleetOrder(m.k, { kind: "form" })),
            },
            {
              label: { fr: "Tenir ici", en: "Hold here" },
              run: () => {
                const g = here();
                if (g)
                  say(camera.fleetOrder(m.k, { kind: "hold", fix: { lat: m.lat, lon: m.lon }, alt: m.alt, spd: Math.max(140, m.spd) }));
              },
            },
            {
              label: { fr: "Orbite ici", en: "Orbit here" },
              run: () =>
                say(
                  camera.fleetOrder(m.k, {
                    kind: "orbit",
                    fix: { lat: m.lat, lon: m.lon },
                    radius: m.type === "a320" ? 7000 : 4000,
                    alt: m.alt,
                    spd: Math.max(140, Math.min(m.spd, 220)),
                    dir: 1,
                  }),
                ),
            },
            {
              label: { fr: "Me suivre", en: "Follow me" },
              run: () => say(camera.fleetOrder(m.k, { kind: "follow", target: 1, dist: m.type === "a320" ? 3000 : 1500 })),
            },
            {
              label: { fr: "Mon plan de vol", en: "My flight plan" },
              run: () =>
                camera.nav.route.wps.length
                  ? say(camera.fleetOrder(m.k, { kind: "route", plan: structuredClone(camera.nav.route) }))
                  : say(t("NAV: no flight plan — make one (the plan's panel)")),
            },
            { label: { fr: "Atterrir (le plus proche)", en: "Land (nearest)" }, run: () => say(camera.fleetLand(m.k)) },
            { label: { fr: "Retirer", en: "Send away" }, run: () => say(camera.fleetRemove(m.k)) },
          ],
        })),
        { label: { fr: "Ajouter un A320", en: "Add an A320" }, run: () => say(camera.fleetAdd("a320")) },
        { label: { fr: "Ajouter un F-35", en: "Add an F-35" }, run: () => say(camera.fleetAdd("f35")) },
      ],
    };
  };
  /** Interceptions (PLAN-GUERRE-AAA W3 — controller/airfleet.ts): from the A320, F-35s asked to intercept it (escort, diversion, an engine)
   *  and the order followed; from the F-35, the craft locked — a real flight or one of the fleet — taken, escorted, diverted, an engine shot. */
  // (the A320 a tanker — PLAN-GUERRE-AAA W8, controller/a320tanker.ts —: its hoses, its racetrack, the F-35 wingmen sent to them)
  const tankerSector = (): WheelItem => {
    const say = (s: string | null) => s && panel.toast(s);
    const T = camera.tank320;
    return {
      label: { fr: "Ravitailleur", en: "Tanker" },
      on: !!T?.trail,
      hint: { fr: "Dérouler les tuyaux, ravitailler les F-35 de la flotte", en: "Trail the hoses, refuel the fleet's F-35s" },
      sub: [
        {
          label: T?.trail ? { fr: "Rentrer les tuyaux", en: "Reel the hoses in" } : { fr: "Dérouler les tuyaux", en: "Trail the hoses" },
          run: () => say(camera.tankerTrail({ on: !T?.trail })),
        },
        {
          label: { fr: "Hippodrome au pilote automatique", en: "Racetrack on the autopilot" },
          on: !!T?.orbit,
          run: () => say(camera.tankerTrail({ on: true, orbit: true })),
        },
        { label: { fr: "Ailiers au ravitaillement", en: "Wingmen to the hoses" }, run: () => say(camera.tankerRefuel()) },
      ],
    };
  };
  const interceptSector = (): WheelItem => {
    const say = (s: string | null) => s && panel.toast(s);
    const H = camera.hijack;
    if (fleet.active === "a320")
      return {
        label: { fr: "Interception", en: "Interception" },
        on: !!H,
        hint: H
          ? { fr: `Atterrir à ${H.field.name}`, en: `Land at ${H.field.name}` }
          : { fr: "Des F-35 viennent vous intercepter", en: "F-35s come to intercept you" },
        sub: [
          ...(H && !H.complied
            ? [
                {
                  label: { fr: `Obéir (atterrir à ${H.field.name})`, en: `Comply (land at ${H.field.name})` },
                  run: () => say(camera.hijackComply()),
                },
              ]
            : []),
          { label: { fr: "Demander : escorte", en: "Ask: escort" }, run: () => say(camera.interceptRequest("escort")) },
          { label: { fr: "Demander : détournement", en: "Ask: diversion" }, run: () => say(camera.interceptRequest("divert")) },
          { label: { fr: "Demander : moteur détruit", en: "Ask: engine shot" }, run: () => say(camera.interceptRequest("engine")) },
        ],
      };
    return {
      label: { fr: "Interception", en: "Interception" },
      hint: { fr: "L'appareil verrouillé (Tab)", en: "The craft locked (Tab)" },
      sub: [
        { label: { fr: "Intercepter (autopilote)", en: "Intercept (autopilot)" }, on: !!camera.icpt, run: () => say(camera.icptStart()) },
        { label: { fr: "Prendre en flotte", en: "Take into the fleet" }, run: () => say(camera.interceptAct("take")) },
        { label: { fr: "Formation avec moi", en: "Formation with me" }, run: () => say(camera.interceptAct("escort")) },
        {
          label: { fr: "Détourner (terrain le plus proche)", en: "Divert (nearest field)" },
          run: () => say(camera.interceptAct("divert")),
        },
        { label: { fr: "Détruire un moteur", en: "Shoot an engine" }, run: () => say(camera.interceptAct("engine")) },
      ],
    };
  };
  // (an engine burning — PLAN-GUERRE-AAA W4 —: the extinguisher, first on the F-35's wheel while it burns; an A320's fire its ECAM's)
  const fireItems = (): WheelItem[] =>
    fleet.active === "f35" && camera.damageInfo()?.engines.some((e) => e.fire)
      ? [
          {
            label: { fr: "Extincteur", en: "Extinguisher" },
            on: true,
            hint: { fr: "Feu moteur : l'éteindre (le moteur coupé)", en: "Engine fire: put it out (the engine shut down)" },
            run: () => camera.extinguish(),
          },
        ]
      : [];
  // (the F-35's ejection handle — PLAN-GUERRE-AAA W5 —: its own sector, a second choice to pull it)
  // (W13d — Sam: « avec des toggles pour ce qu'on veut voir (et la roue) »: the F-35's screens from the wheel — a page shown on the left half
  // as one large portal, the ATK map's layers shown or hidden, its range; the crew's console gets the same through crewWheel)
  const pcdSector = (): WheelItem => {
    const showLeft = (page: PcdPage) => () => {
      jetPcd.show(0, page);
      jetPcd.full(0, true);
      panel.toast(`PCD · ${page}`);
    };
    const page = (p: PcdPage, fr: string, en: string): WheelItem => ({
      label: { fr: `${p} — ${fr}`, en: `${p} — ${en}` },
      on: jetPcd.pages[0] === p && jetPcd.halves[0] === "full",
      run: showLeft(p),
    });
    const LAYER: Record<AtkLayer, [string, string]> = {
      RELIEF: ["Relief", "Relief"],
      FIELDS: ["Aérodromes et pistes", "Airfields and runways"],
      ROADS: ["Routes des convois", "Convoys' roads"],
      UNITS: ["Unités au sol et navires", "Ground units and ships"],
      AIR: ["Avions", "Aircraft"],
      THREAT: ["Portées des menaces", "Threats' reach"],
      WPN: ["Armes, bombes, cratères", "Weapons, bombs, craters"],
      EOTS: ["Visée de l'EOTS", "The EOTS's line of sight"],
      TRAIL: ["Trace et route", "Trace and path"],
      NAMES: ["Noms", "Names"],
    };
    return {
      label: { fr: "Écrans", en: "Screens" },
      hint: { fr: "Les pages du PCD, les couches de la carte d'attaque", en: "The PCD's pages, the attack map's layers" },
      sub: [
        page("ATK", "attaque air-sol", "air-to-ground"),
        page("RWR", "alerte radar", "radar warning"),
        page("DAS", "alerte missile", "missile warning"),
        page("LINK", "liaison 16", "Link 16"),
        page("TEAM", "cibles de l'équipe", "team targets"),
        page("EOTS", "caméra", "targeting camera"),
        page("TSD", "situation", "tactical situation"),
        {
          label: { fr: "Carte ATK : couches", en: "ATK map: layers" },
          sub: [
            ...ATK_LAYERS.map((ly) => ({
              label: { fr: LAYER[ly][0], en: LAYER[ly][1] },
              on: jetPcd.atkShow[ly],
              run: () => panel.toast(`PCD · ${jetPcd.atkToggle(ly)}`),
            })),
            { label: { fr: "Zoom +", en: "Zoom in" }, run: () => panel.toast(`PCD · ${jetPcd.atkZoom(-1)}`) },
            { label: { fr: "Zoom −", en: "Zoom out" }, run: () => panel.toast(`PCD · ${jetPcd.atkZoom(1)}`) },
            { label: { fr: "Zoom auto", en: "Auto zoom" }, on: !jetPcd.atkRange, run: () => panel.toast(`PCD · ${jetPcd.atkZoom(0)}`) },
          ],
        },
      ],
    };
  };
  const ejectSector = (): WheelItem => ({
    label: { fr: "Éjection", en: "Eject" },
    hint: { fr: "La poignée : confirmer pour s'éjecter", en: "The handle: confirm to eject" },
    sub: [
      {
        label: { fr: "S'éjecter !", en: "Eject!" },
        hint: { fr: "Le siège, le parachute ; l'avion perdu", en: "The seat, the canopy; the aircraft lost" },
        run: () => {
          const why = camera.eject();
          if (why) panel.toast(why);
        },
      },
    ],
  });
  const wheelItems = (): WheelItem[] => {
    if (camera.ejection) return [];
    if (flying() && fleet.active === "f35")
      return [...fireItems(), ...jetWheel(), fleetSector(), interceptSector(), pcdSector(), ejectSector()];
    if (flying() && fleet.active === "a320") return [...fireItems(), ...a320WheelNow(), fleetSector(), interceptSector(), tankerSector()];
    if (flying() && isHeli(fleet.active)) return heliWheelNow();
    if (camera.flownDrone()) return droneWheelNow();
    if (flying()) return spaceWheelNow();
    return [
      { label: { fr: "Vue", en: "View" }, key: "V", run: () => nextView(1) },
      { label: { fr: "Regarder la cible", en: "Look at target" }, key: "C", on: camera.viewSettings().lookAt, run: toggleLookAt },
      { label: { fr: "Télescope", en: "Telescope" }, key: "Y", on: camera.viewSettings().telescope, run: toggleTelescope },
      ...(framedView()
        ? [
            { label: { fr: "Le ciel d'ici", en: "The sky from here" }, key: "⇧F8", run: () => void skyEventsToggle() },
            { label: { fr: "Observatoire", en: "Observatory" }, key: "⇧F7", run: () => openObserve() },
            { label: { fr: "Surimpression", en: "Multiple exposure" }, run: () => openMultiExposure() },
          ]
        : []),
      {
        label: { fr: "Scène", en: "Scene" },
        sub: [
          { label: { fr: "Jet", en: "Jet" }, key: "J", on: settings.jet, run: () => toggle("jet") },
          { label: { fr: "Surface liquide", en: "Liquid surface" }, key: "L", on: settings.cinematic, run: () => actions["btn-cinema"]!() },
          { label: { fr: "Guide d'ombre", en: "Shadow guide" }, key: "⇧J", on: settings.shadowGuide, run: () => toggle("shadowGuide") },
          { label: { fr: "Son", en: "Sound" }, on: settings.sound, run: () => toggleSound() },
          { label: { fr: "Plein écran", en: "Fullscreen" }, key: "F", on: !!document.fullscreenElement, run: () => void fullscreen() },
        ],
      },
      { label: { fr: "Piloter", en: "Fly" }, key: "K", run: () => actions["btn-ship"]!() },
      { label: { fr: "Placer le vaisseau", en: "Place the ship" }, run: () => placePanel.open() },
      // (the aircraft the hub prepares: the one flown, else the F-35 — « Voler en F-35 » with an A320 until 29 Dec 2026)
      (() => {
        const name = VESSELS[isAircraft(fleet.active) || isHeli(fleet.active) ? fleet.active : "f35"].name;
        return { label: { fr: `Voler en ${name}`, en: `Fly the ${name}` }, run: () => flightHub.open() };
      })(),
      ...(settings.netMenu ? [{ label: { fr: "Réseau", en: "Network" }, run: openNetwork }] : []),
      { label: { fr: "Défis et courses", en: "Challenges and races" }, run: () => challengePanel.open() },
      {
        label: { fr: "Cinématique", en: "Cinematic" },
        on: !!camera.cinematic,
        sub: [
          { label: { fr: "Orbite auto", en: "Auto-orbit" }, key: "O", on: camera.cinematic === "orbit", run: () => cinematic("orbit") },
          { label: { fr: "Plongée", en: "Dive" }, key: "⇧C", on: camera.cinematic === "dive", run: () => cinematic("dive") },
          { label: { fr: "Voyage", en: "Journey" }, key: "T", on: camera.cinematic === "journey", run: () => cinematic("journey") },
          {
            label: { fr: "Chute libre", en: "Free fall" },
            key: "B",
            on: view() === "fall",
            run: () => setView(view() === "fall" ? "free" : "fall"),
          },
        ],
      },
      { label: { fr: "Ciel", en: "Sky" }, key: "N", run: () => actions["btn-sky"]!() },
      { label: { fr: "Photo", en: "Photo" }, run: openPhoto },
    ];
  };
  let tabTimer = 0;
  let tabShift = false;
  /** when Tab went down (its event's time): a release within the hold's 220 ms is a tap, even if a slow frame let
   *  the wheel's timer fire first */
  let tabDownTs = 0;
  addEventListener("keydown", (e: KeyboardEvent) => {
    // (held: the key's repeats swallowed — they went on to the bindings and stepped through the targets while
    // the wheel opened)
    if (e.key === "Tab" && e.repeat && !isTyping(e)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (e.key !== "Tab" || e.repeat || isTyping(e) || titleScreen?.isOpen || session.paused) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    tabShift = e.shiftKey;
    tabDownTs = e.timeStamp;
    clearTimeout(tabTimer);
    tabTimer = window.setTimeout(() => {
      tabTimer = 0;
      wheel.open(wheelItems(), flying() ? { fr: "Pilotage", en: "Flight" } : { fr: "Caméra", en: "Camera" });
    }, 220);
  });
  addEventListener("keyup", (e: KeyboardEvent) => {
    if (e.key !== "Tab") return;
    // (released within the hold's time — the wheel opened only because a long frame held the page —: a tap)
    if (!tabTimer && wheel.isOpen && wheel.selected < 0 && e.timeStamp - tabDownTs < 220) {
      wheel.close();
      tabTimer = -1;
    }
    if (tabTimer) {
      // (a tap: the next target — in a fight, the radar's next lock)
      clearTimeout(tabTimer);
      tabTimer = 0;
      // (⇧Tab in the F-35: the INTERCEPT autopilot on the lock — controller/intercept.ts)
      if (tabShift && camera.piloting && fleet.active === "f35") panel.toast(camera.icptStart());
      else if (camera.combat?.status === "run" && camera.piloting) combatSay(camera.combatTrigger("lock"));
      // (the F-35 flown: no planets to step through — its Tab the radar's next lock)
      else if (camera.piloting && fleet.active === "f35") panel.toast(camera.radarLockNext());
      else nextTarget(tabShift ? -1 : 1);
    } else if (wheel.isOpen) {
      if (wheel.selected >= 0) wheel.activate();
      else wheel.close();
    }
  });

  addEventListener("keydown", (e: KeyboardEvent) => {
    // Dedicated Mac-safe Linux OBC HUD toggle (F11, Ctrl+\ or Ctrl+² / Ctrl+` — works even while xterm.js has focus)
    if (
      !titleScreen?.isOpen &&
      ((e.code === "F11" && !e.metaKey && !e.ctrlKey && !e.altKey) ||
        (e.ctrlKey && !e.metaKey && !e.altKey && (e.code === "Backslash" || e.code === "Backquote")))
    ) {
      e.preventDefault();
      obcConsole.toggle();
      return;
    }
    if (isTyping(e) || e.metaKey || e.ctrlKey || titleScreen?.isOpen) return;
    // (Enter on a focused button presses it, not the game's binding)
    if (e.key === "Enter" && (e.target as HTMLElement | null)?.closest?.("button, a, [role=button]")) return;
    // (the keys as the player set them — input/bindings.ts)
    // (a spectator out: its keys move it — not the ship's flight keys)
    const camKey = e.code in freeCameraKeys();
    // (a spectator on its tripod: an observer — the view's keys (Y, ⇧Y, C, Tab…), not the craft's it left)
    const observer = camera.spectating && camera.viewController().s.rotation === "tripod";
    let b = matchKey(e, flying() && !observer && !(camera.spectating && camKey), camKey, effectiveBindings(), camera.character.active);
    // (the free camera out: G is its voyage — the craft's gear stays on G aboard)
    if (camera.spectating) {
      const v = matchKey(e, false, false, effectiveBindings());
      if (v && (v.do === "voyage" || v.do === "voyageCine")) b = v;
    }
    if (!b) return;
    e.preventDefault();
    keyActions[b.do](e, b.arg);
  });

  async function savePNG() {
    download(await renderer.exportPNG(settings), `${fileStem()}.png`);
  }
  function fileStem(size?: readonly [number, number]) {
    const { width, height } = size ? { width: size[0], height: size[1] } : renderer.offlineActive ? renderDialog.size() : renderer.size;
    return `kerr-a${settings.spin.toFixed(3)}-i${settings.inclination.toFixed(0)}-r${settings.distance.toFixed(0)}-${width}x${height}`;
  }
  function download(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  // (PLAN-MENU-HAUT MH2, Sam's M5: a render running with its box closed — Escape — keeps a chip in the bar's skeleton:
  //  its progress, a click opens the box again, ✕ stops it; a capture saved ends by itself, the game resumes)
  const renderChip = Object.assign(document.createElement("div"), { className: "tb-render", hidden: true });
  const renderChipOpen = Object.assign(document.createElement("button"), { type: "button", id: "tb-render-open" });
  renderChipOpen.dataset.testid = "tb-render-open";
  renderChipOpen.dataset.tip = t("The render goes on: open its box");
  renderChipOpen.onclick = () => renderDialog.toggle(true);
  const renderChipStop = Object.assign(document.createElement("button"), {
    type: "button",
    id: "tb-render-stop",
    className: "tb-render-stop",
    textContent: "✕",
  });
  renderChipStop.dataset.testid = "tb-render-stop";
  renderChipStop.dataset.tip = t("Stop the render: back to the game");
  renderChipStop.setAttribute("aria-label", t("Stop the render: back to the game"));
  renderChipStop.onclick = () => renderDialog.stop();
  renderChip.append(renderChipOpen, renderChipStop);
  topBar.statusSlot.append(renderChip);
  const renderDialog = setupRenderDialog({
    onProgress: (p) => {
      renderChip.hidden = !p.active || p.boxShown;
      renderChipOpen.textContent = p.video ? t("Video") : p.done ? `${t("Render")} ✔` : `${t("Render")} ${Math.floor(p.progress * 100)} %`;
    },
    renderer,
    camera,
    // (what the view shows: a spectator's when one is out)
    get settings() {
      return camera.viewSettings();
    },
    sim,
    take,
    applyState: (st: TakeState) => {
      renderer.water.clock = st.water;
      renderer.shipPose = st.ship;
      renderer.shipThrust = st.thrust;
      renderer.shipPlasma = st.plasma;
      renderer.setCameraPath(st.path);
      renderer.autoExposureEV = st.ev;
      sim.time = st.time;
      if (st.others) {
        // (a replay's trailer: the others placed from its craft's camera)
        renderer.combatOthers = st.others;
        renderer.othersFromView = false;
      }
      if (st.jet) renderer.jetPose = st.jet;
      if (st.wakes) renderer.seaWakes = st.wakes;
      if (st.contrails !== undefined) renderer.shipContrails = st.contrails;
      setSceneTime(st.time);
    },
    // (the scene as it was: the flight — a saved game's state —, every setting, the clocks)
    snapshot: () => ({
      save: tools.snapshot("before the video"),
      settings: { ...settings },
      time: sim.time,
      water: renderer.water.clock,
      ev: renderer.autoExposureEV,
      view: viewHold(),
    }),
    restore: (x) => {
      const b = x as { save: GameSave; settings: Settings; time: number; water: number; ev: number; view: ReturnType<typeof viewHold> };
      tools.load(b.save, { quiet: true });
      Object.assign(settings, b.settings);
      sim.setTime(b.time);
      renderer.water.clock = b.water;
      renderer.autoExposureEV = b.ev;
      camera.sync();
      if (b.view) viewBack(b.view);
      refreshGui();
      touch();
      touchDisplay();
    },
    time: () => sim.time,
    download,
    fileStem,
    onActiveChange: (active) => {
      camera.enabled = !active;
      if (active) camera.setCinematic(null);
      document.body.classList.toggle("offline", active);
      touch();
      touchDisplay();
    },
    // (the director's cameras: the ship flown, its Director view put on — the scene's snapshot puts the view back)
    director: {
      available: () => settings.ship && camera.piloting && !camera.spectating,
      set: () => {
        const was = settings.shipMount as Mount;
        setMount("director");
        return () => {
          if (settings.shipMount === "director" && was !== "director") setMount(was);
        };
      },
    },
    // (a draft: seen at once; a final: saved, then seen)
    onVideo: (v) => {
      tarsVideoDone = true;
      lastVideoDone = v;
      // (RV4: a film written into the file the player chose is saved already — nothing to download)
      if (!v.draft && v.saved !== "picked") download(v.blob, v.name);
      if (!v.draft) panel.toast(tf("Video saved · {0}", v.name));
      videoPreview.show(v);
    },
    // (a live capture grabs the view each exposure: one user of the renderer's export at a time)
    busy: () => (liveCapture.running ? t("A live capture is running: stop it first") : null),
    // (the Studio films a shot that goes on from now — PLAN-RENDU-VIDEO-AAA RV2; made further down, asked at the video's start)
    studio: () => studio,
    onStill: (st) => (lastOffline = st),
    // (the recordings made with ● — RV7 —: the last one from memory, the others from the browser's store)
    recordings: {
      list: () => recordingStore.list(),
      source: async (id, from, to) => {
        const rec = recs.last?.id === id ? recs.last : ((await recordingStore.get(id)) as Recording<RecRender, RecInfo> | null);
        return rec ? recs.source(rec, from, to) : t("That recording is no longer there");
      },
    },
  });
  const videoPreview = new VideoPreview({
    download: (b, name) => download(b, name),
    final: (v) => renderDialog.startVideo({ ...v.job, draft: false }),
    shotName: (v) => renderDialog.shots().find((x) => x.id === v.shot)?.label ?? v.shot,
    finalSize: () => renderDialog.size(),
  });

  // -------------------------------------------------------------------- saved state
  // (the URL no longer carries the scene: the game saves itself in the browser — game/save.ts; a link is made on demand)
  // the player's preferences and the autosave — when they are written: game/persistence.ts (audit AR-12, wave 4.8's first
  // lot: out of the loop and of the page's handlers, one owner)
  const persistence = new Persistence({
    autosave: () => ({ on: settings.autosave, every: settings.autosaveEvery }),
    autosaveNow: () => tools.autosaveNow(),
    // (RV5: a film's held settings — its sub-sampling, its view, its blur — not the player's: theirs written, even as the page goes)
    writePrefs: () => {
      const played = filmStudio?.played();
      writePrefs(played ? { ...settings, ...played } : settings);
    },
    // (a benchmark's settings are not the player's)
    ownPrefs: !benchPage,
    started: () => firstFrame,
    // (a render's, a film's or a replay's scene — its poses, its settings — not the flight's)
    busy: () => renderer.offlineActive || replay.active || !!filmStudio?.active || camera.scriptedEye !== null,
    // (refused — storage full or blocked —: said once, not every ten seconds; said again after one has taken)
    refused: () => panel.toast(t("Autosave failed — the browser's storage is full or blocked; save by hand (Pause › Save) or export")),
    time: (label, f) => cpuProf.time(label, f),
  });
  /** a setting changed: the player's own written, the game saved with them (two seconds apart at most) */
  function scheduleUrlSave() {
    persistence.changed();
  }

  // -------------------------------------------------------------------- sizing
  // the resolution governor: the render scale, the tier, the raster pipeline's fallback (game/governor.ts — audit AR-12)
  const governor: Governor = new Governor({
    renderer,
    // (D4: the frame's settings — the machine's profile over the knobs the player left as Game set them: the scale's ceiling, the
    // raster's rate — quality-policy profiled, its view: only read)
    get settings() {
      return profiledView(settings, renderer.profile);
    },
    canvas,
    resize: () => resize(),
    benching: () => bench.running,
    hidden: () => document.hidden,
    offerLighter: (rate) => offerLighter(rate),
  });
  // (the playable floor — Sam's decision of 15 Nov 2026: proposed, not imposed —: one step lighter, said with its figures, applied
  // through the settings' own path only on the player's yes; a no remembered on this device. False: nothing proposed.)
  function offerLighter(rate: number): boolean {
    try {
      if (localStorage.getItem(LOW_RATE_REFUSED_KEY)) return false;
    } catch {}
    const next = lighterSettings(settings, renderer.tier.level <= 1);
    const keys = Object.keys(next) as (keyof typeof next)[];
    if (!keys.length) return false;
    // (named as the settings name them — their labels, translated)
    const def = (k: string) => SCHEMA_BY_KEY.get(k as keyof Settings) as ChoiceDef | undefined;
    const shown = (k: string, v: unknown) => {
      const o = def(k)?.options?.find((x) => Math.abs(Number(x.value) - Number(v)) < 1e-3 || x.value === v);
      return o ? t(o.label) : String(v);
    };
    tarsPanel.propose(
      {
        title: t("Lighter settings for this graphics card"),
        summary: tf(
          "The image runs at {0} images a second here, under the playable floor of {1}. One step lighter would fly more smoothly; nothing changes unless you accept.",
          rate.toFixed(0),
          LOW_RATE_FLOOR,
        ),
        steps: keys.map((k) => `${t(def(k)?.label ?? k)} : ${shown(k, settings[k])} → ${shown(k, next[k])}`),
        figures: [{ label: t("images a second"), value: rate.toFixed(1) }],
      },
      (yes) => {
        tarsPanel.propose(null);
        if (yes) {
          for (const k of keys) panel.setValue(k, next[k]);
          // (still under the floor afterwards: the next step proposed in turn)
          governor.lowRateOffered = false;
          panel.toast(tf("Lighter settings applied — {0} in the settings puts them back", t("The Earth")));
        } else {
          try {
            localStorage.setItem(LOW_RATE_REFUSED_KEY, "1");
          } catch {}
        }
      },
    );
    return true;
  }
  /** the Studio's film (PLAN-RENDU-VIDEO-AAA RV2): the canvas rendered at its size × its ratio, whatever the window's, the view and the
   *  HUD letterboxed to its shape (body.studio) — null: the window's */
  let studioFrame: { width: number; height: number; ratio: number; scale: number } | null = null;
  function resize() {
    // (the scale the governor chose — a forced one first, the raster's, the canvas's without dynamic resolution: game/governor.ts)
    const renderScale = governor.scaleForResize();
    // (with the dynamic resolution — the Game quality turns it on, any quality may —, the image within
    // the hardware tier's pixel budget, then its scale; without it the ratio asked for: the still image
    // is the point)
    // (the lightening lightPixelCap — auto: a modest machine, tier ≤ 1 —: the budget a ceiling always. 9 Dec 2026, the iPad's
    // first resize, dynamic resolution not yet on, made its targets at the canvas's full 4.06 Mpx — 210 MiB of buffers, the page's
    // peak — before the game's 0.9; its memory is what jetsam judges — PLAN-REGLAGES-MACHINES M2)
    // (D4: the pixel ratio the machine's profile gives in this environment, where the player left Game's — quality-policy profiled)
    const pixelRatio = profiled(settings, renderer.profile).pixelRatio;
    const light = lightOn(settings.lightPixelCap, renderer.tier);
    const capped = (mpx: number) => cappedRatio(pixelRatio, canvas.clientWidth, canvas.clientHeight, mpx);
    // (the photo mode's view near the ground, still: the ratio asked, within what the raster draws — game/governor.ts photoFull)
    const ratio =
      governor.photoFull && !light
        ? capped((0.99 * renderer.rasterMaxPixels) / 1e6)
        : dynamicResolutionOn(settings) || light
          ? capped(renderer.tier.capMpx)
          : pixelRatio;
    // (the canvas at the display's size; the image rendered at its scale of it — upscaled by the display
    // pass, not by the browser: R10. A film's: its own size × its ratio)
    const w = studioFrame ? Math.round(studioFrame.width * studioFrame.ratio) : Math.round(canvas.clientWidth * ratio);
    const h = studioFrame ? Math.round(studioFrame.height * studioFrame.ratio) : Math.round(canvas.clientHeight * ratio);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const odpr = devicePixelRatio;
    overlay.width = Math.round(canvas.clientWidth * odpr);
    overlay.height = Math.round(canvas.clientHeight * odpr);
    // (the GoPro lens — Q6 I8 —: the image rendered larger, its centre nearly sharp once bent — src/lens.ts)
    const lensK = lensNow ? GOPRO.renderScale : 1;
    // (and only the rows the band reads — goproRowShare: 74 % at 16:9 —, its field cut to them)
    const lensRows = lensNow ? goproRowShare(w / Math.max(h, 1)) : 1;
    renderer.resize(w * renderScale * lensK, h * renderScale * lensK * lensRows);
    touch();
  }
  new ResizeObserver(resize).observe(canvas);
  /** the GoPro lens in use (Q6 I8, decision 38): asked, an outside view of the craft, not an offline render nor a bench */
  let lensNow = false;
  const lensWanted = () =>
    settings.cameraLens === "gopro" &&
    !!settings.ship &&
    settings.shipMount !== "cockpit" &&
    settings.shipMount !== "cabin" &&
    !renderer.offlineActive &&
    !bench.running;
  resize();
  /** the GoPro lens's minimal HUD (decision 32 (6), settings.goproHud): speed, altitude over the sea, heading — in the band's
   *  lower margin, never over the picture; its figures written five times a second */
  let goproEl: HTMLDivElement | null = null;
  let goproAt = 0;
  const goproStrip = () => {
    const on = lensNow && settings.goproHud === "minimal";
    if (!on) {
      if (goproEl) goproEl.style.display = "none";
      return;
    }
    const now = performance.now();
    if (goproEl && goproEl.style.display !== "none" && now - goproAt < 200) return;
    goproAt = now;
    if (!goproEl) {
      goproEl = document.createElement("div");
      goproEl.id = "gopro-hud";
      Object.assign(goproEl.style, {
        position: "fixed",
        transform: "translate(-50%, -50%)",
        font: "500 13px/1 ui-monospace, Menlo, monospace",
        letterSpacing: "0.08em",
        color: "rgba(255, 255, 255, 0.78)",
        pointerEvents: "none",
        whiteSpace: "nowrap",
        zIndex: "2",
      });
      document.body.appendChild(goproEl);
    }
    // (the lower margin's middle: the band 2.39:1 centred in the canvas)
    const r = canvas.getBoundingClientRect();
    const band = r.width / GOPRO.band;
    goproEl.style.left = `${r.left + r.width / 2}px`;
    goproEl.style.top = `${r.top + (r.height + band) / 2 + (r.height - band) / 4}px`;
    goproEl.style.display = band < r.height - 24 ? "" : "none";
    const g = camera.geoNow();
    const u = unitsFor(settings);
    goproEl.textContent = g
      ? `${u.fSpd(g.gs).toUpperCase()}   ${u.fAlt(g.alt).toUpperCase()}   ${String(Math.round(((g.track * 180) / Math.PI + 360) % 360)).padStart(3, "0")}°`
      : "";
  };

  // -------------------------------------------------------------------- the game's tools (F2, __bh.game)
  const tools = new GameTools({
    get held() {
      return toolsHeld;
    },
    settings,
    camera,
    renderer,
    time: () => sim.time,
    setTime: (t) => sim.setTime(t),
    preset: (name) => applyPreset(name),
    changed: (keys) => onSettingsChange(keys),
    refresh: () => {
      refreshGui();
      touch();
      touchDisplay();
      sim.timeDirty = true;
    },
    toast: (t) => panel.toast(t),
    fps: () => fps,
    renderScale: () => governor.renderScale,
    scene: { get: () => currentScene, set: (n) => (currentScene = n && presets[n] ? n : null) },
  }); // (a fight by its id — the title's « Combat » cards, `__bh.game.fight(id)`: placed at its start, on)
  tools.fight = (id) => {
    const f = SCENARIOS.find((d) => d.id === id);
    if (!f) throw new Error(`no fight "${id}"`);
    placeShip(() => (flyFight(challengeHost, f), ""));
  };

  const toolsWin = new GameToolsWindow(tools, settings);
  // the gamepad's rumble in flight (docs/PLAN-AVIATION-AAA.md, V5): the wing's buffet, a touchdown, at most every 150 ms
  let padFeltAt = 0;
  let padTouch = -1;
  const padFeel = (nowMs: number) => {
    if (!camera.pad.connected || !camera.piloting || nowMs - padFeltAt < 150) return;
    const L = camera.airFlight.last;
    const buffet = L ? (L.out.buffet ?? 0) * Math.min(L.out.q / 4000, 1) : 0;
    const touch = camera.lastTouch && camera.lastTouch.n !== padTouch ? camera.lastTouch : null;
    if (camera.lastTouch) padTouch = camera.lastTouch.n;
    const strong = Math.max(0.6 * buffet, touch ? Math.min(touch.sink / 3, 1) : 0);
    if (strong < 0.05) return;
    padFeltAt = nowMs;
    camera.pad.rumble(strong, 0.4 * buffet, touch ? 220 : 170);
  };
  // (the F-35 chosen: on the runway nearest the craft flown — docs/PLAN-F35.md)
  // (a click in the F-35's cockpit: its panoramic display touched — cockpit/pick.ts, material 36)
  camera.onJetTouch = (nx, ny) => {
    if (settings.vessel !== "f35" || !(settings.shipMount === "cockpit" || settings.shipMount === "cabin")) return false;
    const h = renderer.ship.jetPick(nx, ny);
    if (!h?.screen) return false;
    cockpitScreenCapture.markScreenHit();
    const what = jetPcd.touch(h.screen.u, h.screen.v);
    const pr = jetPcd.pageRect(h.screen.u, h.screen.v);
    if (pr?.page === "OBC") {
      cockpitScreenCapture.attach({ id: "f35:pcd:obc", label: "F-35 PCD · OBC", kind: "obc" });
    } else {
      cockpitScreenCapture.release();
    }
    if (what) panel.toast(`PCD · ${what}`);
    return true;
  };
  // (AAA 3D cockpit screen guard: never reset camera on double-click when interacting with ANY 3D cockpit screen or control)
  const hitAnyCockpitScreen = (nx: number, ny: number): boolean => {
    if (!camera.piloting || camera.spectating) return false;
    if (settings.vessel === "f35" && (settings.shipMount === "cockpit" || settings.shipMount === "cabin")) {
      return !!renderer.ship.jetPick(nx, ny)?.screen;
    }
    if (onDeck()) {
      const t = deckControls()?.target(nx, ny);
      return t?.kind === "screen" || t?.kind === "control";
    }
    if (inShuttle() || inHeli()) {
      const t = (inShuttle() ? shuttleControls() : heliControls())?.target(nx, ny);
      return t?.kind === "screen" || t?.kind === "control";
    }
    if (renderer.ship.cabinShown) {
      const t = cockpitInput.move(nx, ny);
      return t?.kind === "screen" || t?.kind === "control";
    }
    return false;
  };
  camera.isCockpitScreenInteraction = (nx, ny) =>
    shouldSuppressCameraDblClick(hitAnyCockpitScreen(nx, ny), cockpitScreenCapture.active, cockpitScreenCapture.recentlyHitScreen());

  // (AAA 3D cockpit screen input capture: clicking an OBC or MCDU 3D screen captures keyboard & mouse without dragging the camera)
  const isA320LecamObc = () =>
    String(deckPoser.props["ecam/sd-page"] ?? "") === "obcPage" || String(camera.a320Ecam?.sd ?? "") === "obcPage";
  camera.onCockpitScreenPointer = (phase, nx, ny, button) => {
    if (!camera.piloting || camera.spectating || obcConsole.isOpen) {
      if (cockpitScreenCapture.active) cockpitScreenCapture.release();
      return false;
    }
    // 1. F-35B/C Panoramic Cockpit Display
    if (settings.vessel === "f35" && (settings.shipMount === "cockpit" || settings.shipMount === "cabin")) {
      const h = renderer.ship.jetPick(nx, ny);
      if (h?.screen) {
        cockpitScreenCapture.markScreenHit();
        const pr = jetPcd.pageRect(h.screen.u, h.screen.v);
        // (the EOTS's video — W13a —: a touch designates the ground there, a drag slews the line of sight, captured from the view)
        if (pr?.page === "EOTS" || (phase !== "down" && jetPcd.eotsPressed)) {
          const said = jetPcd.eotsPointer(phase === "down" ? "down" : phase === "move" ? "move" : "up", h.screen.u, h.screen.v);
          if (said !== null) {
            if (said) panel.toast(`PCD · ${said}`);
            return true;
          }
        }
        if (pr?.page === "OBC") {
          const lu = (h.screen.u - pr.rect.u0) / Math.max(1e-4, pr.rect.u1 - pr.rect.u0);
          const lv = (h.screen.v - pr.rect.v0) / Math.max(1e-4, pr.rect.v1 - pr.rect.v0);
          if (phase === "down") {
            cockpitScreenCapture.attach({ id: "f35:pcd:obc", label: "F-35 PCD · OBC", kind: "obc" });
            cockpitScreenCapture.forwardPointer(lu, lv, 1);
          } else if (phase === "move") {
            cockpitScreenCapture.forwardPointer(lu, lv, button);
          } else {
            cockpitScreenCapture.forwardPointer(lu, lv, 0);
          }
          return true;
        }
        if (phase === "down") cockpitScreenCapture.release();
        return false;
      }
      if (phase === "down" && cockpitScreenCapture.active) cockpitScreenCapture.release();
      return false;
    }
    // 2. Airbus A320 Flight Deck (Lower ECAM OBC + Captain/FO MCDU)
    if (onDeck()) {
      const t = deckControls()?.target(nx, ny);
      if (t?.kind === "screen") {
        cockpitScreenCapture.markScreenHit();
        if (t.name === "LECAM" && isA320LecamObc()) {
          if (phase === "down") {
            cockpitScreenCapture.attach({ id: "a320:lecam:obc", label: "A320 LECAM · OBC", kind: "obc" });
            cockpitScreenCapture.forwardPointer(t.u, t.v, 1);
          } else if (phase === "move") {
            cockpitScreenCapture.forwardPointer(t.u, t.v, button);
          } else {
            cockpitScreenCapture.forwardPointer(t.u, t.v, 0);
          }
          return true;
        }
        if (t.name === "MCDU1" || t.name === "MCDU2") {
          const side: 0 | 1 = t.name === "MCDU2" ? 1 : 0;
          const m = a320Mcdus()?.[side];
          const isObc = m?.pageId === "obc";
          if (phase === "down") {
            cockpitScreenCapture.attach({
              id: isObc ? `a320:mcdu${side}:obc` : `a320:mcdu${side}`,
              label: isObc ? `A320 MCDU${side + 1} · OBC` : `A320 MCDU${side + 1}`,
              kind: isObc ? "obc" : "mcdu",
              side,
            });
          }
          return true;
        }
        if (phase === "down") cockpitScreenCapture.release();
        return false;
      }
      if (phase === "down" && t?.kind !== "control" && cockpitScreenCapture.active) {
        cockpitScreenCapture.release();
      }
      return false;
    }
    // 2b. The Space Shuttle's displays, the H145's, the EC130's navigator
    if (inShuttle() || inHeli()) {
      const at = obcOnDeck(nx, ny);
      if (!at) {
        if (phase === "down" && cockpitScreenCapture.active) cockpitScreenCapture.release();
        return false;
      }
      cockpitScreenCapture.markScreenHit();
      if (phase === "down") {
        const name = `${settings.vessel === "shuttle" ? t("Space Shuttle") : settings.vessel.toUpperCase()} ${at.name} · OBC`;
        cockpitScreenCapture.attach({ id: `${settings.vessel}:${at.name.toLowerCase()}:obc`, label: name, kind: "obc" });
      }
      cockpitScreenCapture.forwardPointer(at.u, at.v, phase === "down" ? 1 : phase === "move" ? button : 0);
      return true;
    }
    // 3. Ranger / Lander / Endurance 3D Cabin Displays
    if (renderer.ship.cabinShown) {
      const t = cockpitInput.move(nx, ny);
      if (t?.kind === "screen") {
        cockpitScreenCapture.markScreenHit();
        if (cockpitScreens.pages[t.slot] === "obc") {
          if (phase === "down") {
            cockpitScreenCapture.attach({
              id: `cabin:slot${t.slot}:obc`,
              label: `${settings.vessel.toUpperCase()} OBC #${t.slot + 1}`,
              kind: "obc",
              slot: t.slot,
            });
            cockpitScreenCapture.forwardPointer(t.u, t.v, 1);
          } else if (phase === "move") {
            cockpitScreenCapture.forwardPointer(t.u, t.v, button);
          } else {
            cockpitScreenCapture.forwardPointer(t.u, t.v, 0);
          }
          return true;
        }
        if (phase === "down") cockpitScreenCapture.release();
        return false;
      }
      if (phase === "down" && cockpitScreenCapture.active) cockpitScreenCapture.release();
    }
    return false;
  };
  camera.onCockpitScreenWheel = (nx, ny, dir) => {
    if (!camera.piloting || camera.spectating || obcConsole.isOpen) return false;
    if (cockpitScreenCapture.active) {
      return dir === 0 ? true : cockpitScreenCapture.forwardWheel(dir);
    }
    // Also route scroll wheel cleanly when hovering directly over any live OBC 3D screen
    if (settings.vessel === "f35" && (settings.shipMount === "cockpit" || settings.shipMount === "cabin")) {
      const h = renderer.ship.jetPick(nx, ny);
      if (h?.screen && jetPcd.pageRect(h.screen.u, h.screen.v)?.page === "OBC") {
        return dir === 0 ? true : cockpitScreenCapture.forwardWheel(dir);
      }
    } else if (onDeck()) {
      const t = deckControls()?.target(nx, ny);
      if (t?.kind === "screen" && ((t.name === "LECAM" && isA320LecamObc()) || t.name === "MCDU1" || t.name === "MCDU2")) {
        return dir === 0 ? true : cockpitScreenCapture.forwardWheel(dir);
      }
    } else if (inShuttle() || inHeli()) {
      if (obcOnDeck(nx, ny)) return dir === 0 ? true : cockpitScreenCapture.forwardWheel(dir);
    } else if (renderer.ship.cabinShown) {
      const t = cockpitInput.move(nx, ny);
      if (t?.kind === "screen" && cockpitScreens.pages[t.slot] === "obc") {
        return dir === 0 ? true : cockpitScreenCapture.forwardWheel(dir);
      }
    }
    return false;
  };
  // (the wheel over a radar — PLAN-RADAR-AAA P11 —: the HUD's scope's range a step, the PCD's TSD's or FCR's; the
  // camera's field untouched; `dir` 0 only asks whether it is over one)
  camera.onRadarWheel = (x, y, nx, ny, dir) => {
    const D = scopeRange.disc;
    if (D && performance.now() - D.at < 500 && Math.hypot(x - D.x, y - D.y) <= D.r) {
      if (dir) {
        const steps = ["10", "20", "40", "80", "160"] as const;
        const cur = settings.f35RadarRange === "auto" ? String(Math.round(scopeRange.m / 1000)) : settings.f35RadarRange;
        const i = Math.max(0, steps.indexOf(cur as (typeof steps)[number]));
        settings.f35RadarRange = steps[Math.min(Math.max(i + dir, 0), steps.length - 1)]!;
        panel.toast(`RADAR ${settings.f35RadarRange} km`);
      }
      return true;
    }
    if (settings.vessel !== "f35" || !(settings.shipMount === "cockpit" || settings.shipMount === "cabin")) return false;
    // CAM-10: When EOTS Head Display (GAZE / HMD) is active in the F-35 cockpit, wheel zooms EOTS exclusively
    // (never double-zooming the main camera view). Scroll up (dir < 0) = zoom in, scroll down (dir > 0) = zoom out.
    if (jetPcd.eots.gaze || jetPcd.eots.hmd) {
      if (dir) {
        const said = jetPcd.eotsZoom(-Math.sign(dir));
        panel.toast(`EOTS · ${said}`);
      }
      return true;
    }
    const h = renderer.ship.jetPick(nx, ny);
    if (!h?.screen) return false;
    const said = jetPcd.wheel(h.screen.u, h.screen.v, dir);
    if (said && dir) panel.toast(`PCD · ${said}`);
    return said !== null;
  };
  // (the designation cursor — PLAN-RADAR-AAA constat 29, controller/tdc.ts —: in the F-35's cockpit the PCD's page
  // looked at — the view's centre on it —, else the HUD's scope while it is drawn; what is under it picked as a click)
  camera.tdcWhere = () => {
    // (W14g — a portal picked by F16: the cursor stands on it, wherever the eyes are)
    const F = settings.vessel === "f35" ? jetPcd.focusRect() : null;
    if (F) return { kind: "pcd", page: F.page, rect: F.rect };
    if (settings.vessel === "f35" && (settings.shipMount === "cockpit" || settings.shipMount === "cabin")) {
      const h = renderer.ship.jetPick(0, 0);
      const page = h?.screen ? jetPcd.pageRect(h.screen.u, h.screen.v) : null;
      if (page) return { kind: "pcd", page: page.page, rect: page.rect };
    }
    const D = scopeRange.disc;
    return D && performance.now() - D.at < 500 ? { kind: "scope" } : null;
  };
  camera.tdcPick = (w, x, y) => {
    if (w.kind === "pcd") {
      const what = jetPcd.touch(x, y);
      return what ? `PCD · ${what}` : null;
    }
    const D = scopeRange.disc;
    if (!D) return null;
    return scopePick(flightHud.pickTrack(D.x + x * D.r, D.y - y * D.r)) || null;
  };
  // (what a click on the scope picked: a track — selected —, or an airfield, an approach's axis, a runway's threshold — the
  // approach chosen there, PLAN-APPROCHES AP5: the same action as the map's, the MCDU's, TARS's)
  const scopePick = (id: string | null): string => {
    const m = id ? /^(field|appr|rwy):(.+)$/.exec(id) : null;
    if (!m) return camera.pictureSelect(id);
    const A = camera.approachMapData();
    const by = t("radar");
    if (m[1] === "field") return camera.approachSelect({ field: m[2]! }, by);
    if (m[1] === "appr") return camera.approachSelect({ field: A?.field ?? "auto", approach: m[2]! }, by);
    return camera.approachSelect({ field: A?.field ?? "auto", rwy: m[2]!, approach: "auto" }, by);
  };
  // (a click in the view, flying in the air: a track selected — on the HUD's scope, in the view —, never a body; the
  // void: the selection let go — PLAN-RADAR-AAA RD9)
  camera.onTrackPick = (x, y) => {
    if (!camera.piloting || !camera.airFlight.inAir || !camera.picture) return false;
    const said = scopePick(flightHud.pickTrack(x, y));
    if (said) panel.toast(said);
    return true;
  };
  // (what the panoramic display's keys ask of the craft — never a shot: the weapon, the radar's mode, its lock, the
  // countermeasures — through the controller's own calls, as the crew's backseater's)
  // (and the autopilot's: its selectors and LNAV / VNAV by the controller's calls, its modes by the game's tools —
  // the crew's MCP's —, their answer toasted when it comes)
  const pcdTool = (name: string, args: Record<string, unknown>) => {
    void Promise.resolve()
      .then(() => tarsTools.find((x) => x.name === name)?.run(args as never, new AbortController().signal))
      .then((r) => {
        const v = r && typeof r === "object" && "result" in r ? (r as { result: unknown }).result : r;
        const line =
          typeof v === "string"
            ? v
            : v && typeof v === "object"
              ? String((v as Record<string, unknown>).note ?? (v as Record<string, unknown>).result ?? "")
              : "";
        if (line) panel.toast(`PCD · ${line.slice(0, 120)}`);
      })
      .catch((e) => panel.toast(`PCD · ${String((e as Error).message ?? e)}`));
    return null;
  };
  jetPcd.act = (a) => {
    switch (a.kind) {
      case "eotsPoint":
        camera.eotsPoint = { lat: a.lat, lon: a.lon, h: a.h };
        return null;
      case "eotsClear":
        camera.eotsPoint = null;
        return null;
      // (W13e — the team's targets: the same calls as the wheel's, TARS's, the crew's)
      case "assign":
        return camera.assignTarget(a.member, a.target);
      case "assignAuto":
        return camera.assignAuto();
      case "assignClear":
        return camera.assignClear();
      case "spi":
        return camera.spiShare(!!a.clear);
      case "spiSlave": {
        // (W14f — the EOTS on the last SPI heard: its point tracked, the JDAM's aim with it)
        const s = camera.spiLast();
        if (!s) return tr({ fr: "Aucun SPI reçu", en: "No SPI heard" });
        Object.assign(jetPcd.eots, { point: { lat: s.lat, lon: s.lon, h: s.h }, slew: null, slave: true });
        camera.eotsPoint = { lat: s.lat, lon: s.lon, h: s.h };
        return `EOTS · SPI ${s.by}`;
      }
      case "tot":
        return camera.planTot(a.clear ? null : undefined);
      case "extinguish":
        return camera.extinguish() ? t("Agent discharged") : null;
      case "select":
        return camera.pictureSelect(a.id) || null;
      case "weapon":
        return camera.weaponSelect(a.w);
      case "radar":
        return camera.radarModeSet(a.mode);
      case "lock":
        return camera.lockOnName();
      case "cm":
        return camera.combat?.status === "run"
          ? (camera.combatTrigger("cm") ?? t("Flares and chaff out"))
          : t("No fight running: the weapons are live in a fight or a mission");
      case "ap":
        return camera.apSet(a.set);
      case "nav":
        return camera.navSet({ ...(a.l !== undefined ? { l: a.l } : {}), ...(a.v !== undefined ? { v: a.v } : {}) });
      case "apMode":
        return a.mode === "ils"
          ? pcdTool("approach", { action: "ils" })
          : a.mode === "ilsOff"
            ? pcdTool("approach", { action: "off" })
            : a.mode === "goAround"
              ? pcdTool("flight_action", { action: "go_around" })
              : a.mode === "tf"
                ? pcdTool("jet_mode", { action: "tf", aglM: 150 })
                : pcdTool("jet_mode", { action: a.mode });
      case "approach":
        // (the TSD's airfields and approaches — PLAN-APPROCHES AP5: the same action as the map's)
        return camera.approachSelect(
          a.approach
            ? { field: a.field, approach: a.approach }
            : a.rwy
              ? { field: a.field, rwy: a.rwy, approach: "auto" }
              : { field: a.field },
          "TSD",
        );
    }
  };
  // the air fleet's craft taken over (controller/airfleet.ts, PLAN-GUERRE-AAA W1): its type flown — switched at once,
  // not lined up on a runway (the F-35's start) —, the pilot put in its pose, its throttle, gear and fuel
  // (an ejection — PLAN-GUERRE-AAA W5, controller/eject.ts —: the eye on the pilot under his canopy; landed, the wheel of the fleet's
  // craft still flying to take over — Sam, 1 Dec 2026: « parachute, puis la roue » —, none: the debrief)
  camera.onEjectView = () => {
    setSpectator(true);
    const vc = camera.viewController();
    camera.setSpectatorFollow?.(false);
    settings.target = vc.s.target = "ejc:me" as Target;
    settings.subjectView = vc.s.subjectView = "chase";
    Object.assign(vc.subject, { yaw: 150, pitch: 12, zoom: 1.6 });
  };
  camera.onEjectLanded = (water) =>
    // (another player followed meanwhile: at our return, from what our fleet is by then)
    ownLoss.show("ejected", water ? t("In the water — the raft out") : t("On the ground"), () => afterEject(water));
  const afterEject = (water: boolean): Shown | null => {
    // (the eye on the pilot landed: a little higher and farther — he, his canopy lying by him, his raft)
    if (camera.spectating) Object.assign(camera.viewController().subject, { yaw: 135, pitch: 24, zoom: 2.6 });
    // (those flying: a member on the ground cannot be taken from here)
    const flyingK = new Set((camera.wing?.list ?? []).filter((w) => w.alive && !w.jet.gnd).map((w) => w.k));
    const members = camera.fleetMembers().filter((m) => !m.you && m.alive && flyingK.has(m.k));
    if (members.length) {
      wheel.open(
        members.map((m) => ({
          label: { fr: `Incarner ${m.name}`, en: `Take over ${m.name}` },
          hint: { fr: m.order, en: m.order },
          run: () => {
            const why = camera.possess(m.k);
            if (why) panel.toast(why);
          },
        })),
        water
          ? { fr: "À l'eau — la flotte", en: "In the water — the fleet" }
          : { fr: "Au sol — la flotte", en: "On the ground — the fleet" },
      );
      return { close: () => wheel.close(), up: () => wheel.isOpen };
    }
    // (none: the debrief — the pilot safe, the flight's figures; resumed before the handle, or the scene again — no loss's alarm)
    const I = camera.ejectInfo();
    const crew = I?.crew;
    const why = crew
      ? water
        ? t("The seven bailed out — picked up from the sea")
        : t("The seven bailed out — landed safely")
      : water
        ? t("Ejected — picked up from the sea")
        : t("Ejected — landed safely");
    const u = unitsFor(settings);
    const mmss = (x: number) => `${Math.floor(x / 60)} min ${String(Math.round(x % 60)).padStart(2, "0")} s`;
    // (in a room: its time, not ours to stop)
    if (!netPanel.net?.room) {
      settings.animate = false;
      onSettingsChange(["animate"]);
    }
    const point = resumePoints.pick(camera.flightGen, fleet.active);
    ownLoss.raise({
      why,
      actions: {
        resume: point
          ? () => {
              tools.load(point.save, { quiet: true });
              camera.airFlight.reset(fleet.active);
              resumePoints.adopt(point, camera.flightGen);
              settings.animate = true;
              onSettingsChange(["animate"]);
            }
          : null,
        undamaged: null,
        restart: currentScene ? () => applyPreset(currentScene!) : null,
      },
      look: {
        kind: "eject",
        code: crew ? t("BAILOUT · CREW RECOVERED") : t("EJECTION · PILOT RECOVERED"),
        title: crew ? t("CREW SAFE") : t("PILOT SAFE"),
        resume: crew ? t("Resume before the bailout") : t("Resume before the ejection"),
        figures: I
          ? [
              [crew ? t("Hatch blown at") : t("Ejected at"), `${u.fAlt(I.start.alt)} · ${u.fSpd(I.start.speed)}`],
              crew
                ? [t("Crew"), tf("{0} out, {1} canopies", crew.out, crew.canopies)]
                : [t("Seat"), tf("{0} g at most · canopy at {1} s", I.gPeak.toFixed(0), (I.mainAt ?? 0).toFixed(1))],
              [t("Descent"), mmss(I.landedAt ?? 0)],
              [t("Landed"), water ? t("in the sea, the raft out") : t("on the ground")],
              ...(I.crash
                ? ([
                    crew
                      ? [t("The orbiter"), tf("lost {0} km away", I.crash.km.toFixed(1))]
                      : [t("The aircraft"), tf("crashed {0} km away", I.crash.km.toFixed(1))],
                  ] as [string, string][])
                : []),
            ]
          : [],
      },
    });
    return null;
  };
  camera.onPossess = (q) => {
    // (the wheel that offered it — the ejection's, the fleet's — closed: the pilot in his craft again)
    if (wheel.isOpen) wheel.close();
    if (q.type !== fleet.active) {
      const old = fleet.active;
      const start = camera.onJetStart;
      camera.onJetStart = () => {};
      fleet.fuel[q.type] = q.fuel;
      // (an A320 taken in flight: its systems made anew — in the air, its engines running: controller/a320.ts)
      if (q.type === "a320") camera.a320 = null;
      settings.vessel = q.type;
      onSettingsChange(["vessel"]);
      const why = camera.switchVessel(q.type, { takenOver: true });
      camera.onJetStart = start;
      // (the craft left is the fleet's AI member now — not one coasting on as a craft left is)
      delete fleet.free[old];
      if (why) return why;
    } else fleet.fuel[q.type] = q.fuel;
    const place = camera.netPlaceEarth(q.p, q.v, q.fwd, q.up);
    if (!place) return t("Near the Earth only");
    tools.placeAt({ ...place, frame: "ours", note: t("the air fleet: a craft taken over") });
    if (camera.pilot.auto !== "none") camera.pilot.setAuto(camera.pilot.auto);
    camera.pilot.auto = "none";
    camera.gearInit = true;
    camera.gearDown = q.gearDown;
    camera.gearExt = q.gearDown ? 1 : 0;
    camera.pilot.throttle = q.throttle;
    return null;
  };
  // (our craft lost, its screen: off another player's view, back over our own craft — game/ownloss.ts)
  const ownLoss = new OwnLoss<CraftLostCard>({
    camera,
    draw: (C) => craftLost.show(C.why, C.actions, C.look),
    erase: () => craftLost.hide(),
    say: (why) => panel.toast(tf("Your own craft: {0}", why)),
    fly: (kind) => {
      const start = camera.onJetStart;
      camera.onJetStart = () => {};
      try {
        settings.vessel = kind;
        onSettingsChange(["vessel"]);
        camera.switchVessel(kind);
      } finally {
        camera.onJetStart = start;
      }
    },
    placeAt: (p) => void tools.placeAt({ ...p, frame: "ours", note: t("Your craft, where it was lost") }),
    hold: () => {
      if (netPanel.net?.room) return;
      settings.animate = false;
      onSettingsChange(["animate"]);
    },
  });
  craftLost.onPicked = () => ownLoss.drop();
  // (the craft placed by whatever asks — the F2 window, TARS, `__bh.game`, the Place panel —: the time the loss had stopped goes on. Until 30 Dec
  // 2026 the screen stayed over the new flight unless the Place panel had asked)
  tools.onPlacing = () => {
    if (!ownLoss.placed()) return;
    camera.airFlight.failure = null;
    settings.animate = true;
    onSettingsChange(["animate"]);
  };
  camera.onJetStart = () => {
    try {
      tools.lineUp();
    } catch (e) {
      panel.toast(String((e as Error).message ?? e));
    }
  };
  // placing the ship (ui/placepanel.ts): the HUD's Place button, the radial wheel, the pause menu — a
  // mission running ends (asked first); a scene without the game's world loads it
  const placePanel = new PlacePanel({
    tools,
    settings,
    mission: () => {
      const m = MISSIONS.find((q) => q.scene === currentScene);
      return m ? tr(m.title) : mission.active ? t("The Interstellar journey") : null;
    },
    endMission: () => {
      mission.stop(t("Mission ended — the ship placed"));
      currentScene = null;
    },
    place: (f) => placeShip(f),
  });
  flightHud.onPlace = () => placePanel.open();
  // a plane's flight plan (ui/chart/plan.ts, PLAN-F35 F8, PLAN-CARTES-AAA C5): beside the full-screen chart, its points laid on it, NAV flying it
  const chartPlan = new ChartPlan({ camera, toast: (s) => panel.toast(s), show: (lat, lon) => flightHud.tacMap.goTo(lat, lon) });
  flightHud.tacMap.setPlan(chartPlan);
  const openChart = (o: Parameters<FlightHud["openChart"]>[0]) => {
    const why = flightHud.openChart(o);
    if (why) panel.toast(why);
    return why;
  };
  const chartShut = { close: () => void (flightHud.mapView && flightHud.toggleMapView()) };
  const routePanel = {
    ...chartShut,
    get isOpen() {
      return !!document.querySelector('[data-testid="route-panel"]');
    },
    open: () => openChart({ trace: true }),
  };
  /** the mission's places and the craft in one view, the objectives beside */
  const missionMap = {
    ...chartShut,
    get isOpen() {
      return flightHud.mapView;
    },
    open: () => openChart({ trace: false, mission: true }),
  };
  // the air fleet (ui/fleetpanel.ts, PLAN-GUERRE-AAA W2): its craft on the map, their orders, the one flown chosen
  const fleetPanel = new FleetPanel({ camera, toast: (s) => panel.toast(s) });
  // (the fleet's Endurance on Gargantua's side, near: drawn at its true size — controller/holeendurance.ts)
  holeFleet.source = () => camera.holeCraft();
  // a spacecraft's mission plan (ui/missionplan.ts, PLAN-VAISSEAUX X1e): its timeline, its Δv, executed from it
  const missionPlan = new MissionPlanPanel({ camera, toast: (s) => panel.toast(s), planner: () => openMissions() });
  /** ⇧O: the F-35's — or a craft flown as a plane in the air — flight plan; a spacecraft's mission plan */
  const openPlan = () =>
    isAircraft(fleet.active) || isHeli(fleet.active) || (camera.jetFigures() && camera.airFlight.inAir)
      ? routePanel.open()
      : missionPlan.open();
  // a flight prepared (ui/flighthub.ts): the F-35 at an airfield, its hour, its weather, its fuel, its plan
  const hubHost: HubHost = {
    tools,
    settings,
    camera,
    weatherChanged: () => {
      metarTick();
      touch();
      scheduleUrlSave();
    },
    toast: (s) => panel.toast(s),
    openRoute: () => routePanel.open(),
  };
  const flightHub = new FlightHub(hubHost);
  // the F-35's challenges (ui/challengepanel.ts, PLAN-F35 F9): gate courses, graded landings, aerobatics
  const challengeHost: ChallengeHost = {
    tools,
    camera,
    toast: (s) => panel.toast(s),
    editMission: (spec) => missionEditor.open(spec),
    // (DS10: a drone race from the panel — no craft flown: one parked beside the course first, the drone taken from its seat)
    droneRace: (id, demo) => {
      const c = courseById(id);
      if (!c) return tf("No such course: {0}", id);
      if (!camera.piloting) {
        const a = courseAside(c);
        tools.parkAt("earth", a.lat, a.lon, a.hdg);
      }
      const why = droneHandle.fly();
      if (why) return why;
      const said = droneHandle.race(id);
      return demo ? `${said} — ${droneHandle.demo(true)}` : said;
    },
    heliTask: (id) => heliTaskGo(id),
    // (DS10b: a lesson from the panel — flown where the drone is; no craft flown: one parked beside Le Bourget's strip first)
    droneLesson: (id) => {
      if (!camera.piloting) {
        const a = courseAside(courseById("bourget")!);
        tools.parkAt("earth", a.lat, a.lon, a.hdg);
      }
      const why = droneHandle.fly();
      if (why) return why;
      return droneHandle.lesson(id);
    },
  };
  const challengePanel = new ChallengePanel(challengeHost);
  // a mission (ui/airmission.ts — PLAN-AVIATION-AAA P1): its words said and shown, its objectives on screen, its debrief
  // the instructor (A4 — ui/instructor.ts): its panel, its calls said by TARS, its debrief; the flight school's lessons
  // flown — demonstrated by the autopilot or tried by hand
  /** The F-35's variant set now — its figures, its tanks — not at the next frame's render (sim.ts): the carrier's
   *  autopilot, begun at once, was dropped by its first step as the B's (no hook) */
  const setVariant = (v: "B" | "C") => {
    tools.set("f35Variant", v);
    if (applyF35Variant(v)) fleet.fuel.f35 = VESSELS.f35.fuelKg ?? 0;
  };
  const lessonPlace = (id: LessonId, how: boolean | "guided"): string =>
    placeShip(() => {
      // (guided — I3 —: TARS flies first, then hands over; a demonstration TARS's whole lesson — the pilot's part
      // too —; a try the pilot's part alone)
      const guided = how === "guided";
      const demo = how === true || guided;
      const mode = guided ? "guided" : how ? "demo" : "try";
      takeF35(camera, tools);
      // (a lesson begun from a paused game — the pause menu's, the instructor's Explain —: flown at once)
      if (pauseMenu?.isOpen) pauseMenu.close();
      session.paused = false;
      camera.courseOff();
      // (the last lesson's autopilots let go: its carrier pass, its deck recovery, its figure, its intercept, its
      // formation, its holds — a new lesson begins clean)
      camera.trapRun = null;
      camera.deckRun = null;
      camera.aeroStop();
      if (camera.icpt) camera.icptOff();
      if (camera.form) camera.formOff();
      Object.assign(camera.jetModes, { alt: null, hdg: null, spd: null, bankMax: undefined });
      camera.gunTrigger = false;
      // (each placing below in flight with its engine running — flyAt leaves the throttle where it was: at idle after
      // the last lesson's landing, the jet slowing from the start)
      if (camera.mission) camera.missionAbort();
      if (camera.combat) camera.combatEnd();
      camera.ilsOff();
      if (id === "ils") {
        // (Edwards's runway 22, 12 km out on its glideslope, the gear down; the ILS flown or only shown)
        setVariant("B");
        const K = SITES.find((x) => x.icao === "KEDW")!;
        const hd = (K.rwy! * Math.PI) / 180;
        const back = 12_000;
        const lat = K.lat - (back * Math.cos(hd)) / 111_195;
        const lon = K.lon - (back * Math.sin(hd)) / (111_195 * Math.cos((K.lat * Math.PI) / 180));
        tools.flyAt(lat, lon, Math.round((300 + back) * Math.tan((3 * Math.PI) / 180)), K.rwy!, 95);
        camera.pilot.throttle = camera.pilot.engineNow = 0.65;
        camera.gearDown = true;
        fleet.fuel.f35 = 3000;
        const said = camera.ilsStart("KEDW");
        if (!demo && camera.ilsRun) camera.ilsRun.manual = true;
        // (every demonstration a course of TARS's: its steps followed, its progress watched)
        if (demo) {
          camera.courseStart("ils", mode);
          return said;
        }
        return t("ILS 22 at Edwards, 12 km out: yours — the needles and the instructor with you");
      }
      if (id === "case1") {
        // (the F-35C off the Ford in the Mediterranean: 7 km astern for Case I, else on its final to fly the ball)
        setVariant("C");
        camera.carrierClear();
        tools.flyAt(42.75, 6.1, 300, 0, 150);
        camera.pilot.throttle = camera.pilot.engineNow = 0.65;
        camera.carrierSpawn("ford", { lat: 42.8, lon: 6.1, heading: 0 });
        fleet.fuel.f35 = 3000;
        if (demo) {
          const { P, sp } = camera.carrierNow()[0]!;
          const D2 = Math.PI / 180;
          tools.flyAt(
            P.lat - (7000 * Math.cos(sp.heading)) / 111_195,
            P.lon - (7000 * Math.sin(sp.heading)) / (111_195 * Math.cos(P.lat * D2)),
            245,
            sp.heading / D2,
            180,
          );
          camera.pilot.throttle = camera.pilot.engineNow = 0.65;
          const said = camera.trapLand("ford", { case: "I" }) ?? "";
          camera.courseStart("case1", mode);
          return said;
        }
        camera.carrierFinal("ford", 2500, 75);
        camera.gearDown = true;
        return t("The Ford's final, 2.5 km out: yours — the ball, the LSO and the instructor with you");
      }
      if (id === "first" || id === "formation" || id === "intercept" || id === "guns") {
        // (over the Mojave: the first flight at 2 500 m, the formation's leader at 5 000 m, the unknown from the
        // north at 6 000 m, the drone at 4 000 m — the lesson's craft made at its first frame)
        setVariant("B");
        const at = { first: [2500, 90, 200], formation: [5000, 90, 180], intercept: [6000, 0, 250], guns: [4000, 0, 200] }[id];
        tools.flyAt(id === "intercept" ? 35.2 : 34.9, id === "intercept" ? -117.9 : -117.6, at[0]!, at[1]!, at[2]!);
        camera.pilot.throttle = camera.pilot.engineNow = 0.65;
        camera.gearDown = false;
        fleet.fuel.f35 = 5000;
        return camera.courseStart(id, mode);
      }
      if (id === "circuit" || id === "landing") {
        // (Edwards's runway 22: the downwind abeam, 300 m over the field; or 6 km out on the final)
        setVariant("B");
        const site = findRunway(camera, "KEDW");
        if (!site) return t("ILS: no runway called KEDW");
        const W = runwayOf(camera, site);
        fleet.fuel.f35 = 3000;
        camera.gearDown = true;
        if (id === "circuit") {
          const p = fromRunway(W, 1500, 1800);
          // (flyAt's height is over the ground: 300 m over the field — not its elevation added: 700 m too high, the
          // approach's autopilot never established)
          tools.flyAt(p.lat, p.lon, 300, (W.hdg + 180) % 360, 100);
          camera.pilot.throttle = camera.pilot.engineNow = 0.65;
          return camera.courseStart("circuit", mode, { rwy: W });
        }
        const p = fromRunway(W, -6000, 0);
        tools.flyAt(p.lat, p.lon, Math.round(6300 * Math.tan((3 * Math.PI) / 180)), W.hdg, 85);
        camera.pilot.throttle = camera.pilot.engineNow = 0.65;
        camera.ilsStart("KEDW");
        return camera.courseStart("landing", mode);
      }
      flyFigure(challengeHost, id, demo ? "demo" : "judge");
      if (demo) camera.courseStart(id, mode);
      if (guided) return t("TARS flies first, then hands over to you");
      return demo ? tf("{0}: the demonstration", t(FIGURES[id].name)) : tf("{0}: yours — the instructor watching", t(FIGURES[id].name));
    });
  const instrHost: InstructorHost = {
    camera,
    toast: (s) => panel.toast(s),
    hold: (on) => {
      session.holdPause("instructor", on);
      touch();
    },
    demo: (id) => lessonPlace(id, true),
    tryIt: (id) => lessonPlace(id, false),
    guided: (id) => lessonPlace(id, "guided"),
    spaceLesson: (id, mode) => spaceLessonPlace(id, mode),
  };
  /** A spacecraft's start set up (PLAN-VAISSEAUX X9–X10: a lesson's, a challenge's): its scene, its craft, its orbit,
   *  ground or hover, its target. */
  const placeSpaceStart = async (S: SpaceStart) => {
    const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
    camera.spaceCourseOff();
    camera.spaceChal = null;
    camera.spaceMissionStop();
    // (the map left open by what was flown before: the new flight is seen, not its map)
    if (flightHud.mapView) flightHud.toggleMapView();
    // (a flight saved — a mission made where one flew: just that)
    if (S.save) {
      tools.load(S.save, { quiet: true });
      await wait(1200);
      return;
    }
    if (S.preset) {
      // (the ISS's distance a scene's own: lent to it for this start)
      const P = presets[S.preset] as (Preset & { issDistance?: number }) | undefined;
      const was = P?.issDistance;
      if (P && S.iss !== undefined) P.issDistance = S.iss;
      try {
        tools.preset(S.preset);
      } finally {
        if (P && S.iss !== undefined) P.issDistance = was;
      }
      await wait(1500);
    }
    if (settings.vessel !== S.vessel) {
      settings.vessel = S.vessel;
      refreshGui();
      await wait(900);
    }
    if (!settings.ship) actions["btn-ship"]?.();
    if (S.orbit) tools.orbit(S.orbit.body, { altKm: S.orbit.altKm, inc: S.orbit.inc ?? 0 });
    if (S.land) tools.land(S.land.body, S.land.lat, S.land.lon);
    if (S.glide) tools.glideTo(S.glide.site, S.glide.distKm, S.glide.altKm, S.glide.speed);
    if (S.hover) tools.hoverOver(S.hover.body, S.hover.lat, S.hover.lon, S.hover.altKm);
    if (S.near) tools.near(S.near.body, { altKm: S.near.altKm, rM: S.near.rM });
    if (S.flyby) tools.flyby(S.flyby.rM, S.flyby.peM);
    if (S.wormhole) tools.wormhole(S.wormhole);
    if (S.target) tools.target(S.target);
    await wait(1200);
  };
  /** A space lesson's scene set up (PLAN-VAISSEAUX X9 — game/spacecourse.ts), then its run begun on the controller. */
  const spaceLessonPlace = (id: SpaceLessonId, mode: "guided" | "demo" | "try"): string => {
    const L = SPACE_LESSONS.find((x) => x.id === id);
    if (!L) return t("No such lesson");
    void placeSpaceStart(L.start).then(() => panel.toast(camera.spaceCourseBegin(id, mode)));
    return tf("Lesson: {0}", t(L.title));
  };
  /** A spacecraft's challenge set up (X10), then measured. */
  const spaceChallengePlace = (id: SpaceChallengeId): string => {
    const C = SPACE_CHALLENGES.find((x) => x.id === id);
    if (!C) return t("No such challenge");
    void placeSpaceStart(C.start).then(() => panel.toast(camera.spaceChallengeBegin(id)));
    return tf("Challenge: {0}", t(C.title));
  };
  /** A spacecraft's mission set up (X11) — one of ours by its id, one made —, then its objectives watched. */
  const spaceMissionPlace = (id: SpaceMissionId | SpaceMission): string => {
    const M = typeof id === "string" ? SPACE_MISSIONS.find((x) => x.id === id) : id;
    if (!M) return t("No such mission");
    void placeSpaceStart(M.start).then(() => panel.toast(camera.spaceMissionBegin(M)));
    return tf("Mission: {0}", t(M.title));
  };
  const spaceExercises = { mission: spaceMissionPlace, challenge: spaceChallengePlace, done: campaignDone };
  const spaceMissionLink = (M: SpaceMission) => `${location.origin}${location.pathname}${spaceMissionToHash(M)}`;
  const spaceMissionHost: SpaceMissionHost = {
    go: (id) => panel.toast(spaceMissionPlace(id)),
    fly: (M) => panel.toast(spaceMissionPlace(M)),
    here: () => {
      const v = settings.vessel;
      if (!settings.ship || (v !== "ranger" && v !== "lander" && v !== "endurance" && v !== "shuttle")) {
        panel.toast(t("A mission is made in a spacecraft"));
        return null;
      }
      return { vessel: v, save: tools.snapshot("mission start") };
    },
    // (in a room — N5: the co-op missions, a role chosen)
    coop: (id, role) => (netPanel.net?.room ? panel.toast(netSession.proposeCoop(id, role)) : panel.toast(t("Co-op missions: in a room"))),
    inRoom: () => !!netPanel.net?.room,
    share: (M) => {
      const url = spaceMissionLink(M);
      void navigator.clipboard
        ?.writeText(url)
        .then(() => panel.toast(t("The mission's link copied")))
        .catch(() => panel.toast(url));
    },
  };
  // (a space lesson's acts that need the game's tools: a manoeuvre planned, a mission, the plan executed, the warp)
  camera.onSpaceCourseAct = (a) => {
    const run = (name: string, args: Record<string, unknown>) => {
      const tool = tarsTools.find((x) => x.name === name);
      if (tool) void Promise.resolve(tool.run(args as never, new AbortController().signal)).catch((e) => panel.toast(String(e)));
    };
    if ("maneuver" in a) run("plan_maneuver", { ...a.maneuver, where: a.maneuver.where ?? "now", execute: false, adopt: true });
    else if ("mission" in a) run("plan_mission", { target: a.mission.target, arrival: a.mission.arrival, execute: false, adopt: true });
    else if ("execute" in a) setTimeout(() => pilotAuto(camera.transfer || camera.pilot.auto === "transfer" ? "transfer" : "node"), 600);
    else if ("warp" in a) setTimeout(() => run("time", { warp: a.warp }), 1500);
    else if ("launchGoal" in a) camera.launchGoal = { altKm: a.launchGoal.altKm, incDeg: a.launchGoal.incDeg };
  };
  camera.onLessonSay = (text) => {
    panel.toast(text);
    voice.say({ text, speaker: "tars", priority: 2, ttl: 20_000 });
  };
  const instructorPanel = new InstructorPanel(instrHost);
  camera.onInstrCall = (text, fix) => {
    voice.say({ text, speaker: "tars", priority: 2 });
    if ((settings.f35Instructor ?? "full") === "calls") panel.toast(`${text} — ${fix}`);
  };
  // (a guided lesson — I3 —: TARS's words said; the figure set up again for the pilot)
  camera.onCourseSay = (text) => voice.say({ text, speaker: "tars", priority: 2, ttl: 20_000 });
  camera.onCourseFigure = (id) => flyFigure(challengeHost, id as FigureId, "judge");
  camera.onInstrDebrief = (last) => {
    // (a demonstration — the autopilot all along —: its mark said, no debrief to read)
    const mark = last.debrief.score.toFixed(1);
    if (last.auto) panel.toast(tf("Demonstration: {0}/20", mark));
    else if ((settings.f35Instructor ?? "full") === "full")
      ownLoss.show("instructor", tf("Instructor: {0}/20", mark), () => debriefInstr(instrHost, last));
    else panel.toast(tf("Instructor: {0}/20", mark));
  };
  // (made, edited — P3)
  const missionEditor = new MissionEditor({
    camera,
    toast: (s) => panel.toast(s),
    fly: (spec) =>
      briefMission(
        spec,
        () => airMissions.fly(spec),
        () => watchMission(spec),
      ),
    simulate: (spec) => watchMission(spec, { fast: true }),
    // (W11d — the game's own view over a place of the editor's: the free camera there, looking along its heading, a little down)
    view: (lat, lon, o) => cameraAt("earth", lat, lon, { here: true, altKm: (o.altM ?? 1000) / 1e3, heading: o.heading ?? 0, pitch: -12 }),
  });
  const missionHud = new MissionHud(camera, () => missionMap.open());
  const voyageHud = new VoyageHud(document.body);
  camera.onMissionSay = (text) => {
    panel.toast(text);
    // (a mission's line in a role's words — "Darkstar: …", "Mother: …" — said in that role's voice: I4, S1)
    const r = settings.f35RadioRoles !== false ? roleOfLine(text) : null;
    if (r && r.role !== "tower") voice.say({ text: r.text, speaker: r.role, priority: 2, radio: true });
    else voice.say({ text, speaker: "tower", priority: 2 });
  };
  camera.onMissionEnd = (last) => {
    const line = last.status === "won" ? tf("Mission accomplished: {0}", last.spec.title) : tf("Mission failed: {0}", last.why);
    ownLoss.show("mission", line, () => debriefMission(last));
    tarsEvent({ kind: "report", to: last.brief.letter, detail: `${last.spec.title} — ${last.brief.twenty.toFixed(1)}/20` });
  };
  const missionSpec = (x: string | unknown) => {
    if (typeof x === "string") {
      const m = AIR_MISSIONS.find((d) => d.id === x)?.make() ?? viewSpec(x, utcOf(sim.time)) ?? myMissions().find((d) => d.id === x);
      if (!m) throw new Error(`no mission "${x}" — ${[...AIR_MISSIONS.map((d) => d.id), ...myMissions().map((d) => d.id)].join(", ")}`);
      return m;
    }
    const { spec, errors } = checkMission(x);
    if (!spec) throw new Error(errors.join("; "));
    return spec;
  };
  // the views of exception (S2 — ui/views.ts): a mission made for its hour, or the challenge it is
  const viewsHost: ViewsHost = {
    toast: (s) => panel.toast(s),
    fly: (id) => {
      const v = EXCEPTIONAL_VIEWS.find((x) => x.id === id);
      if (!v) throw new Error(`no view "${id}" — ${EXCEPTIONAL_VIEWS.map((x) => x.id).join(", ")}`);
      sceneView = id;
      const c = v.challengeId ? CHALLENGES.find((d) => d.id === v.challengeId) : undefined;
      if (c) {
        return placeShip(() => (flyChallenge(challengeHost, c), tf("{0}: started", tr(c.title))));
      }
      return airMissions.fly(id);
    },
  };
  const airMissions = {
    list: () => AIR_MISSIONS.map((d) => ({ id: d.id, title: d.make().title })),
    spec: (x: string | unknown) => missionSpec(x),
    fly: (x: string | unknown, o: { lead?: boolean; side?: number; role?: number } = {}) =>
      placeShip(() => flyMission(challengeHost, missionSpec(x), o)),
    brief: (x: string | unknown) => {
      const spec = missionSpec(x);
      briefMission(spec, () => airMissions.fly(spec));
    },
    abort: () => camera.missionAbort(),
    state: () => {
      const M = camera.mission;
      return M
        ? { id: M.run.spec.id, t: M.run.t, state: { ...M.run.state }, status: M.run.status, deck: M.deckStart, pending: M.pending.length }
        : null;
    },
    last: () => camera.missionLast ?? null,
    map: missionMap,
    editor: missionEditor,
    /** a mission's link (the page's address with it) */
    link: (x: string | unknown) => missionLink(missionSpec(x)),
    mine: () => myMissions(),
  };
  // playing together (ui/netpanel.ts, docs/PLAN-RESEAU.md): the network loaded only when a room is asked for
  // (a room's clock in the scene's seconds — sim.time is in M)
  const netPanel = new NetPanel({
    time: () => sim.time * M_SECONDS,
    build: "",
    toast: (s) => panel.toast(s),
    crewActions: {
      get: () => settings.netCrewActions !== false,
      set: (on) => {
        settings.netCrewActions = on;
        onSettingsChange(["netCrewActions"]);
      },
    },
  });
  const openNetwork = () => (settings.netMenu ? netPanel.open() : panel.toast(t("The network's menu is off (Settings › Network)")));
  const netSession = new NetSession({
    // (W10 — Sam: « dans Crew, chaque fonction de la roue »: the wheel opened now, for the crew's console)
    crewWheel: () => wheelItems(),
    camera,
    renderer,
    settings,
    tools,
    panel: netPanel,
    toast: (s) => panel.toast(s),
    jetIn: (): JetInputs | null => craftFeed.jetIn,
    sceneTime: () => sim.time * M_SECONDS,
    // (a co-op mission's role — PLAN-VAISSEAUX N5: flown as a mission of its own)
    coopStart: (id, role) => {
      const M = COOP_MISSIONS.find((m) => m.id === id);
      const R = M ? roleMission(M, role) : null;
      return R ? spaceMissionPlace(R) : t("No such mission");
    },
    // (a room challenge accepted — PLAN-VAISSEAUX N4: its start set up here)
    // (or a helicopter's exercise)
    spaceChallenge: (id) => {
      const task = heliOfChallenge(id);
      if (!task) return spaceChallengePlace(id as SpaceChallengeId);
      heliTaskGo(task);
      return refTitle({ ref: `challenge:${id}`, title: id });
    },
    // (another's order, his request — PLAN-VAISSEAUX N: a card to accept or refuse)
    ask: (text, answer, testid) => netAsk(text, answer, testid),
    // (the crew's orders: through the game's tools, called directly — docs/PLAN-CREW-ACTIONS.md)
    crewTools: () => tarsTools,
    // (a mid-air collision: in a match's fight, shot down; else the craft destroyed — the room's way: craftLost)
    onCollide: (slot, name) => collide(slot, name),
    onFollow: (held) => ownLoss.begin(held),
    // (ours in our hands again, flown on meanwhile — game/heldcraft.ts —: the view, the panel, the menus its own; lost on the way: its alarm now)
    onBack: (lost) => {
      // (redrawn as a loaded game is, not told key by key: a changed `anchor` re-expresses the camera about the chosen object, and our F-35 came
      // back by Gargantua — 29 Dec 2026, net-held on kerr-mini)
      refreshGui();
      touch();
      touchDisplay();
      sim.timeDirty = true;
      // (its loss's screen: at the frame, with the room's leave — ownLoss.end, left)
      // (said to the room when it happened)
      lossTold = !!lost;
      if (lost) camera.onCraftLost?.(lost);
      lossTold = false;
    },
    // (another's radio roles — I4 —: heard, his name before)
    radioHeard: (role, text, name) => {
      if (settings.f35RadioRoles !== false) voice.say({ text: `${name} — ${text}`, speaker: role, priority: 2, radio: true, ttl: 15_000 });
    },
    // (another's mission: flown with him, 80 m off the start, on his right)
    missionJoin: (spec, from, name) => {
      panel.toast(tf("{0}'s mission: {1}", name, spec.title));
      // (a team mission — S1 —: the leader's the first role, ours the next by our place among the room's others)
      const me = netPanel.net?.room?.slot ?? 0;
      const slots = [me, ...netSession.others().map((o) => o.slot)].filter((x) => x !== from).sort((a, b) => a - b);
      const role = spec.roles?.length ? Math.min(1 + slots.indexOf(me), spec.roles.length - 1) : undefined;
      airMissions.fly(spec, { lead: false, side: role !== undefined && spec.roles?.[role]?.start ? 0 : 80, role });
    },
  });
  netPanel.session = netSession;
  characterHud.elsewhere = () => netSession.follow?.why === "spectate" || netSession.follow?.why === "killcam";
  // (HELD-8: the orders to a craft — the keys', the pads', the cockpit's — while ours is held: the picture's is another player's)
  for (const k of HELD_KEYS) {
    const go = keyActions[k];
    keyActions[k] = (e, arg) => {
      const why = netSession.heldRefusal();
      if (!why) return go(e, arg);
      if (!e.repeat) panel.toast(why);
    };
  }
  sim.beforeStep = (dt, time) => {
    if (netSession.held.c) cpuProf.time("our craft held (heldcraft)", () => netSession.held.step(dt, time));
  };
  toolsHeld = {
    run: (f) => netSession.held.run(f),
    back: () => {
      if (netSession.held.c) netSession.setFollow(null);
    },
  };
  let helmSeen = netSession.helmTaken;
  let wasInRoom = false;
  // a match in the room (ui/netmatch.ts — docs/PLAN-RESEAU.md R3): fights, teams, races, landings together
  const netMatch = new NetMatch({
    camera,
    tools,
    panel: netPanel,
    session: netSession,
    toast: (s) => panel.toast(s),
    collide: (slot, name) => collide(slot, name),
    // (DS11: a room's drone race — as the panel's: a craft parked beside its course if none is flown, the drone taken from its seat —,
    // our lane abreast of the others)
    droneRace: (id, lane) => {
      const c = courseById(id);
      if (!c) return tf("No such course: {0}", id);
      if (!camera.piloting) {
        const a = courseAside(c);
        tools.parkAt("earth", a.lat, a.lon, a.hdg);
      }
      // (the drone taken — at a frame after: NetMatch sets it down in its lane once it is flown)
      return droneHandle.fly();
    },
  });
  /** the other craft we went through (said with our loss: his side goes down too) */
  let collidedWith: number | null = null;
  /** our loss already told to the room: it happened while its autopilot held our craft */
  let lossTold = false;
  /** A mid-air collision (either side's finding): in a match's fight, shot down; else the craft destroyed, whatever
   *  the damage setting — two craft through each other. */
  const collide = (slot: number, name: string) => {
    if (netMatch.inFight()) return netMatch.collision(slot);
    if (camera.airFlight.failure) return;
    collidedWith = slot;
    const why = tf("Mid-air collision with {0}", name);
    camera.airFlight.failure = why;
    camera.onCraftLost?.(why);
  };
  netPanel.match = netMatch;
  // the players' voices (ui/netvoice.ts — docs/PLAN-RESEAU.md R2)
  const netVoice = new NetVoice(netPanel, (s) => panel.toast(s));
  netPanel.voice = netVoice;
  // (a crew's ground station while we are behind the wormhole: no voice, as no text — AUDIT-CREW priority 6)
  netVoice.cut = (slot) => !!netSession.groundOf(slot)?.cut;
  // the Atlas (ui/atlas.ts, PLAN-MODES-AAA M6): the Earth, the Moon and Mars as maps, their destinations, the
  // addresses — the game put there (in orbit, landed, on foot, the free camera, a tripod)
  const ATLAS_ORBIT_KM: Record<MapBody, number> = { earth: 400, moon: 100, mars: 300, edmunds: 400 };
  /** The game ready for a placement on our worlds: a mission ended (said), our universe loaded, the walk left. */
  function atlasReady() {
    const m = MISSIONS.find((q) => q.scene === currentScene);
    if (m || mission.active) {
      mission.stop(t("Mission ended — the ship placed"));
      currentScene = null;
    }
    // (the same world the title's Earth flight is compiled ahead in — settings.ts gameWorldSettings, renderer.prewarmEarthFlight)
    if (!isGameWorld(settings)) applyPreset(GAME_WORLD);
  }
  /**
   * The ship placed — the Place panel, the Atlas, TARS: one way. A mission running ended, the game's world loaded,
   * the walker back aboard; then the placement, the panels redrawn. Its note.
   */
  function placeShip(f: () => string): string {
    atlasReady();
    // (a scene's aim still under way: stale — the craft placed anew)
    aimGen++;
    if (camera.character.active) camera.character.stop();
    // (the manoeuvre the instructor watched left behind: not judged — its debrief, if shown, closed)
    camera.instr = null;
    closeDebrief();
    ownLoss.shut("instructor");
    // (the craft lost — its screen up, the time stopped —: a new place is a new flight)
    if (ownLoss.pending) {
      ownLoss.drop();
      camera.airFlight.failure = null;
      settings.animate = true;
      onSettingsChange(["animate"]);
    }
    let note: string;
    try {
      note = f();
    } catch (e) {
      // (refused: said — nothing placed, the flight goes on)
      if (!(e instanceof CraftRefused)) throw e;
      note = e.message;
      panel.toast(note);
    }
    refreshGui();
    touch();
    return note;
  }
  /**
   * The free camera above a place (a spectator when a ship flies — it flies on): `altKm` up, south of it, looking at
   * it 30° down, carried with the ground; or `ground`: on its tripod there, looking along `heading` (north by
   * default), `pitch` up from the horizon. Why not, or null.
   */
  function cameraAt(
    body: string,
    lat: number,
    lon: number,
    o: { altKm?: number; ground?: boolean; here?: boolean; heading?: number; pitch?: number } = {},
  ): string | null {
    atlasReady();
    if (camera.character.active) leaveWalk("free");
    if (settings.ship && camera.piloting && !camera.spectating) {
      setSpectator(true);
      if (!camera.spectating) return t("The spectator leaves a ship flown: fly one first (K)");
    }
    releaseFollow();
    const vc = camera.viewController();
    const time = vc.viewTime();
    const alt = o.ground ? 0.03 : (o.altKm ?? (body === "earth" ? 3 : 8));
    const R = (solarBody(body)!.radius * M_METRES) / 1e3;
    // (here: the free camera at the place itself, altKm over the ellipsoid, facing heading — a photograph's view; else over it,
    // stood back to look at it)
    const at = o.ground || o.here;
    const back = at ? 0 : (alt / Math.tan((30 * Math.PI) / 180) / R) * (180 / Math.PI);
    const v = bodyView(
      time,
      at
        ? { body, at: [lat, lon], altKm: alt, heading: o.heading ?? 0 }
        : { body, at: [Math.max(-89.9, lat - back), lon], altKm: alt, aim: [lat, lon] },
    );
    vc.setCinematic(null);
    if (vc.gravity) vc.setGravity(false);
    vc.setOurLanded(null);
    vc.s.lookAt = false;
    vc.s.telescope = false;
    vc.setRotation("free");
    // (a photograph's view: a cut, placed as given — and the rig keyed afresh from it (viewBack's): else a free camera already
    // placed stayed where it was, its offset kept — a second view, 420 km over 70° N, drawn from over the equator with the
    // north's look, the horizon rolled 80°)
    vc.rig.cut = true;
    vc.rigPlace(true, v.X, v.fwd, v.up, groundVelocity(body, v.X, time));
    vc.rig.key = "";
    if (o.ground) {
      const why = vc.standOn(body as Body);
      if (why) return why;
    }
    if (at) {
      // (the look raised off the horizon: the tripod then holds it, fixed on the ground; the free camera, where it is)
      const w = o.pitch ? vc.rigWorld() : null;
      if (w) {
        const a = (o.pitch! * Math.PI) / 180;
        const fwd = w.fwd.map((f, i) => f * Math.cos(a) + w.up[i]! * Math.sin(a)) as Vec3;
        const up = w.up.map((u, i) => u * Math.cos(a) - w.fwd[i]! * Math.sin(a)) as Vec3;
        vc.rigPlace(w.ours, w.X, fwd, up, groundVelocity(body, w.X, time));
      }
    }
    refreshGui();
    touch();
    return null;
  }
  /**
   * The free camera framing a GIS target (gis/frame.ts — PLAN-GIS-VIEWER-AAA §4 « Aller à »): at the framing's place and height
   * over the ellipsoid, aimed at its point at its own height (the relief's, not the sea's). Why not, or null.
   */
  function cameraFramed(f: GisFraming, body: GisBody = "earth"): string | null {
    if (settings.ship) return t("The GIS viewer works in the free camera without a craft: stow it first (K)");
    atlasReady();
    if (camera.character.active) leaveWalk("free");
    releaseFollow();
    const vc = camera.viewController();
    const time = vc.viewTime();
    const v = bodyView(time, { body, at: [f.lat, f.lon], altKm: f.hM / 1e3, aim: [f.aimLat, f.aimLon], aimH: f.aimH });
    vc.setCinematic(null);
    if (vc.gravity) vc.setGravity(false);
    vc.setOurLanded(null);
    vc.s.lookAt = false;
    vc.s.telescope = false;
    vc.setRotation("free");
    vc.rig.cut = true;
    vc.rigPlace(true, v.X, v.fwd, v.up, groundVelocity(body, v.X, time));
    vc.rig.key = "";
    settings.target = vc.s.target = body;
    gis.setBody(body);
    refreshGui();
    touch();
    return null;
  }
  /** The tripod where the walker stands, looking where the view looked (PLAN-MODES-AAA M7): why not, or null. */
  function tripodHere(): string | null {
    const ch = camera.character;
    const p = ch.place();
    if (!p) return t("Tripod here: walk on a world first (F2)");
    if (!ch.ours) return t("The tripod stands on our worlds: the Earth, the Moon, Mars and the others");
    // (looking as his camera looked: its height over the horizon kept, not levelled)
    const why = cameraAt(p.body, p.lat, p.lon, { ground: true, heading: p.viewDeg, pitch: framedView()?.alt });
    if (!why)
      panel.toast(
        tf("Tripod on {0}, looking {1}° — the sky's events from here (⇧F8)", BODY_NAMES[p.body as Target] ?? p.body, Math.round(p.viewDeg)),
      );
    return why;
  }
  // the GIS viewer (docs/PLAN-GIS-VIEWER-AAA.md): one service for the explorer, the Atlas's map, the view's marks, TARS and
  // __bh.gis; in the free camera without a craft (Sam, 5 Dec 2026); its project kept in IndexedDB
  const gisWhy = () => (settings.ship ? t("The GIS viewer works in the free camera without a craft: stow it first (K)") : null);
  // (V1: with a craft, the project's layers drawn only with « GIS data » on — each layer's ✈ chooses —; the explorer opens then,
  // what moves the free camera still refused by gisWhy)
  const gisHidden = () => settings.ship && !settings.gisFlight;
  const gisOpenWhy = () =>
    gisHidden() ? t("With a craft, turn « GIS data » on (top bar) to see the GIS layers in flight, or stow the craft (K)") : null;
  /** (V1) « GIS data » set: kept with the player's settings, the bar's button lit */
  function setGisFlight(on: boolean) {
    settings.gisFlight = on;
    syncGisFlightBtn();
    scheduleUrlSave();
  }
  function syncGisFlightBtn() {
    const b = document.getElementById("btn-gis-flight");
    if (!b) return;
    b.classList.toggle("active", settings.gisFlight);
    b.setAttribute("aria-pressed", String(settings.gisFlight));
  }
  const gis: GisService = new GisService(idbStore, {
    why: gisWhy,
    goto: (f, b) => cameraFramed(f, b ?? gis.body),
    view: () => ({ fovV: settings.fov, aspect: innerWidth / Math.max(1, innerHeight) }),
    ground: (lat, lon, b = gis.body) => groundRelief(b, bodyFixedOf(b, lat, lon, 0)),
    geoid: (lat, lon, b = gis.body) => (b !== "earth" ? 0 : geoidMap() ? geoidN((lat * Math.PI) / 180, (lon * Math.PI) / 180) : null),
    // (a model file added alone: placed on the ground at the view's centre)
    aim: () => gisGroundAt(0.5, 0.5),
    // (E3, LM2) the view now, as a framing: the camera's place and a point 1 km ahead — works on Earth, Moon and Mars
    pose: () => {
      if (gisWhy()) return null;
      const C = gisCamera(camera.viewController());
      if (!C) return null;
      const fig = bodyFigure(C.body);
      const g = cartToGeodetic(fig.a, fig.f, C.p0);
      const a = cartToGeodetic(fig.a, fig.f, [0, 1, 2].map((i) => C.p0[i]! + C.fwd[i]! * 1000) as Vec3);
      const deg = 180 / Math.PI;
      return {
        lat: g.lat * deg,
        lon: g.lon * deg,
        hM: g.h,
        aimLat: a.lat * deg,
        aimLon: a.lon * deg,
        aimH: a.h,
        dist: 1000,
        pitch: Math.asin(Math.max(-1, Math.min(1, (g.h - a.h) / 1000))) * deg,
      };
    },
  });
  // (the project read: its layers, then — G5, 5th lot — the building selected and the layers joined put back, below)
  const gisLoaded = gis.load();
  for (const sample of GIS_SAMPLES) {
    if (sample.defaultOn)
      void gis.addExample(sample, () => sampleBytes(sample), true).catch((e) => console.warn("[gis] example not loaded", sample.id, e));
  }
  // the GIS 3D objects (gis/models3d.ts, PLAN-GIS-VIEWER-AAA G4-3D): KML Models, glTF/GLB, COLLADA and extruded polygons drawn by
  // the craft's pass as dynamic meshes — lit, shadowed and in the scene's depth as the traffic —, in the free camera, and with a craft flown when « GIS data » is on in flight (DS14, sim.ts)
  const gisModels = new GisModels(
    gis,
    {
      hasDynamic: (k) => renderer.ship.hasDynamic(k),
      setDynamicMesh: (k, v, i, reach) => renderer.ship.setDynamicMesh(k, v, i, reach),
      dropDynamic: (k) => renderer.ship.dropDynamic(k),
      picture: (k, make) => renderer.ship.gisPicture(k, make),
      pictureKtx: (k, read) => renderer.ship.gisKtxPicture(k, read),
    },
    {
      ground: (lat, lon, b = gis.body) => groundRelief(b, bodyFixedOf(b, lat, lon, 0)),
      geoid: (lat, lon, b = gis.body) => (b !== "earth" ? 0 : geoidMap() ? geoidN((lat * Math.PI) / 180, (lon * Math.PI) / 180) : null),
    },
    // (a model's file read and its vertices made off the page's thread — G4-3D, 8th lot)
    workerWork(),
  );
  gis.on((e) => {
    if (e === "changed") gisModels.prune();
  });
  gis.objects = (id) => gisModels.extent(id);
  // the GIS tracks' playbacks (gis/track-playback.ts, PLAN-DRONE-AAA D2): ▶ in a track's layer, `__bh.gis.track`, TARS — one
  // authority; the drone published as the camera's subject `drn:<feature>`, the camera put on it in the view chosen (not while a
  // craft is flown: the drone flies in the airspace, the camera stays with the craft — Sam's S12)
  // (PLAN-DRONE-AAA D6: the camera's moves, « heure du vol » and its date given back, the stops — the GIS hidden, the camera taken off
  // the drone — are the session's, gis/drone-session.ts, proved by tests/verify/track-play-explore.test.ts; here the game's camera
  // and clock behind its interface)
  const droneCamera: DroneCamera = {
    target: () => String(settings.target),
    subjectView: () => settings.subjectView,
    setSubjectView: (v) => void (settings.subjectView = v as typeof settings.subjectView),
    mode: () => view(),
    setMode: (m) => setView(m as View, false),
    piloting: () => camera.viewController().piloting,
    select: (t, o) => camera.viewController().selectTarget(t as Target, o),
    cut: () => {
      const C = camera.viewController();
      C.onCut?.();
      camera.setSpectatorFollow(false);
      C.subject.yaw = C.subject.pitch = 0;
      C.subject.tower = null;
    },
    refresh: () => refreshGui(),
  };
  /** the scene near a track made ready before ▶ (studio/readiness.ts prepareRoute: its building cells), given up after 45 s */
  const prepareTrack = async (T: import("./gis/track").Track): Promise<string | null> => {
    const pts: [number, number][] = [];
    const k = Math.max(1, Math.floor(T.n / 200));
    for (let i = 0; i < T.n; i += k) pts.push([T.lat[i]!, T.lon[i]!]);
    pts.push([T.lat[T.n - 1]!, T.lon[T.n - 1]!]);
    const ac = new AbortController();
    let said = "";
    const bound = setTimeout(() => ac.abort(), 45_000);
    try {
      await prepareRoute(pts, (w) => (said = w), ac.signal);
      return null;
    } catch {
      return said ? `not ready after 45 s: ${said}` : "not ready after 45 s";
    } finally {
      clearTimeout(bound);
    }
  };
  const droneSession = new DroneSession({
    trackOf: (id) => gis.trackOf(id, geoidMap() ? (lat, lon) => geoidN((lat * Math.PI) / 180, (lon * Math.PI) / 180) : null),
    kept: (id) => gis.trackPlays[id],
    keep: (id, k) => gis.keepTrackPlay(id, k),
    prepare: (T) => prepareTrack(T),
    camera: droneCamera,
    ground: (lat, lon) => groundRelief("earth", bodyFixedOf("earth", lat, lon, 0)),
    // (« SIG fermé = zéro »: a craft without « GIS data », no layer, the GIS on another body — nothing played, no drone published)
    hidden: () => gisHidden() || !gis.layers.size || gis.body !== "earth",
    // (« heure du vol », S4: the scene's date the flight's, given back when the playback stops)
    dateNow: () => utcOf(sim.time),
    setDate: (ms) => tools.setDate(new Date(ms).toISOString()),
  });
  const trackPlayback = droneSession.playback;
  droneNow = () => droneSession.now();
  droneStop = () => droneSession.stop();
  // the GIS photos (PLAN-DRONE-AAA D3): their frames' distances as the player set them, the photos drawn last frame, and « voir depuis
  // la photo » — the free camera at its pose with its field, the photo over the view (ui/photo-view.ts); closed, the player's field back
  const photoDist = new Map<string, number>();
  let gisPhotosDrawn = 0;
  let photoFov0: number | null = null;
  const photoView = new PhotoView(() => {
    if (photoFov0 !== null) {
      settings.fov = photoFov0;
      camera.viewController().setFov(photoFov0);
      photoFov0 = null;
    }
    refreshGui();
  });
  const photoGeoid = () => (geoidMap() ? (lat: number, lon: number) => geoidN((lat * Math.PI) / 180, (lon * Math.PI) / 180) : null);
  const photoGround = (lat: number, lon: number) => groundRelief("earth", bodyFixedOf("earth", lat, lon, 0));
  /** « Voir depuis la photo »: why not, or null. */
  const photoLook = (id: string, o: { opacity?: number; wipe?: number } = {}): string | null => {
    const f = gis.features.get(id);
    if (!f?.photo) return "not a photo";
    if (gisHidden()) return gisOpenWhy() ?? "the GIS hidden";
    const P = gis.photoOf(id, photoGeoid(), photoGround);
    if (!P) return "not placed yet (the geoid's map)";
    const bm = gis.image(f, f.photo.href);
    if (!bm) return "its picture not read yet";
    // (a drone played: stopped — one camera)
    if (trackPlayback.active) trackPlayback.stop();
    // (the field: the photo's whole picture in the window — its height where the window is wider, its width where it is narrower)
    const D = Math.PI / 180;
    const aw = innerWidth / Math.max(1, innerHeight);
    const vf = aw > P.aspect ? P.vfov : (2 * Math.atan((Math.tan((P.vfov * D) / 2) * P.aspect) / aw)) / D;
    if (photoFov0 === null) photoFov0 = settings.fov;
    if (!placeEye(P.lat, P.lon, P.h, P.yaw, P.pitch, vf, P.roll)) return "the camera could not be placed";
    photoView.show(id, bm, o);
    return null;
  };
  const photoRows = () =>
    gis.photoFeatures().map((f) => {
      const P = gis.photoOf(f.id, photoGeoid(), photoGround);
      return {
        id: f.id,
        name: f.name,
        pose: P
          ? {
              lat: +P.lat.toFixed(7),
              lon: +P.lon.toFixed(7),
              h: +P.h.toFixed(2),
              yaw: +P.yaw.toFixed(2),
              pitch: +P.pitch.toFixed(2),
              roll: +P.roll.toFixed(2),
              vfov: +P.vfov.toFixed(3),
              aspect: +P.aspect.toFixed(4),
              source: P.source,
              time: P.time ?? null,
              notes: P.notes,
            }
          : null,
        frame: photoDist.get(f.id) ?? P?.near ?? null,
        picture: !!gis.image(f, f.photo!.href),
      };
    });
  gis.on((e) => {
    if (e === "changed") trackPlayback.prune((id) => !!gis.features.get(id)?.track?.length);
  });
  // (the game's buildings under the objects standing on the ground left out — system/building-masks.ts —, their cells put again
  // when the outlines change; none while no object is drawn)
  // (PLAN-PHARES-AAA PH6: the lighthouses' towers drawn mask the buildings under their foot too — controller/lighthouses.ts)
  const bridgeTowerRings = notableTowerMaskRings();
  const gisMask = (rings: [number, number][][], overlap: boolean[] = []) => {
    // (and the launch pads theirs: today's buildings on their mounds and ramps — controller/launchpad.ts)
    // (and the famous bridges' towers: the data have them as buildings — system/bridge-catalogue.ts)
    // — these leave out the buildings alone: the trees at a tower's foot and the deck's lamps stay)
    const own = [...rings, ...lighthouseMaskRings(), ...padMaskRings(camera.viewController()), ...sohoMaskRings()];
    const touched = setBuildingMasks([...own, ...bridgeTowerRings], overlap, [
      ...own.map(() => false),
      ...bridgeTowerRings.map(() => true),
    ]);
    if (touched) renderer.remaskBuildings(touched);
  };
  // (PLAN-PHARES-AAA PH2: the lighthouses' verbs — __bh.lighthouses, TARS's `lighthouses`, the card —, one object)
  const atlasLighthouses = new AtlasLighthouseLayer();
  const lighthouseApi = makeLighthouseApi({
    settings,
    here: () => {
      const g = camera.viewController().geoNow();
      return g ? { lat: g.lat, lon: g.lon } : null;
    },
    lookOver: (v) => gis.lookOver(v, "earth"),
    // (PH7: the card in the GIS panel, opened; the GIS selection and the building let go — the card over them)
    showCard: (i) => {
      if (!i) return gisPanel.showLighthouse(null);
      gis.select(null);
      void buildingSel.select(null);
      gisPanel.showLighthouse(lighthouseCardView(i));
      if (!gisPanel.isOpen) gisPanel.show();
    },
    cardShown: () => gisPanel.lighthouseShown,
  });
  sim.viewObjects = (vc) => {
    if (gisHidden() || !gis.layers.size) {
      gisModels.none();
      gisMask([]);
      return [];
    }
    const b = activeGisBody(vc);
    const E = b ? bodyViewOf(vc, b) : null;
    if (b && b !== gis.body) gis.setBody(b);
    const out =
      E && b
        ? (gisModels.instances({
            body: b,
            p0: E.p0 as Vec3,
            toCam: (v) => E.toCam(E.toHome(v)),
            ground: renderer.groundStamp,
            now: performance.now(),
            // (the game paused, or its time — Space: nothing the time drives moves —: the objects' animations stopped — G4-3D, animations)
            paused: session.paused || !settings.animate,
          }) as ReturnType<NonNullable<typeof sim.viewObjects>>)
        : [];
    gisMask(E && b === "earth" ? gisModels.masks : [], E && b === "earth" ? gisModels.maskOverlap : []);
    // (PLAN-DRONE-AAA D2: the drone of a track played — gis/drone-model.ts, made once —, at the playback's pose on its own axes; not
    // drawn when the camera is at its own gimbal — it would stand in the lens)
    const dn = E && b === "earth" ? droneNow() : null;
    // (a measuring lever: `ship.debugSkip` "drone-model" leaves it out — the e2e drone-play's A/B of its pixels)
    if (
      E &&
      dn &&
      !renderer.ship.debugSkip.has("drone-model") &&
      !(settings.subjectView === "aboard" && String(settings.target) === droneSubject(dn.id))
    ) {
      if (!renderer.ship.hasDynamic(DRONE_MESH)) {
        const m = droneModel();
        renderer.ship.setDynamicMesh(DRONE_MESH, m.verts, m.idx);
      }
      const P = dn.pose;
      const toCam = (v: readonly number[]) => E.toCam(E.toHome(v as Vec3));
      out.push({
        id: DRONE_MESH as (typeof out)[number]["id"],
        rel: toCam([P.p[0] - E.p0[0]!, P.p[1] - E.p0[1]!, P.p[2] - E.p0[2]!]),
        axes: [toCam(P.ax[0]), toCam(P.ax[1]), toCam(P.ax[2])],
        hidden: false,
        far: true,
      } as (typeof out)[number]);
    }
    return out;
  };
  /** the drone's mesh key (a GIS object's: its dithered rotors drawn by the GIS objects' cut passes) */
  const DRONE_MESH = "gis:drone-model";
  // (G5: the game's building selected in the view — its J8 cell's record, then its BD TOPO tile read again through the Service
  // Worker for its cleabs, RNB ids and attributes; tinted amber wherever its near cell is drawn, until let go)
  const buildingDeps = {
    cell: (x: number, y: number) => cellStore.get(x, y),
    tile: async (x: number, y: number) => {
      const r = await fetch(bdtopoUrl(x, y));
      if (!r.ok) throw new Error(`BD TOPO ${x}/${y}: HTTP ${r.status}`);
      return r.arrayBuffer();
    },
  };
  // (G5, 3rd lot: the colours on the game's buildings — the selection's over the joins' —, each written once to the renderer)
  const buildingPaint = new BuildingPaint((p, tint) => void renderer.setBuildingTint(p.x, p.y, p.rank, tint));
  const buildingSel = new BuildingSelection(buildingDeps, (p, on) =>
    buildingPaint.select(p, on ? { wall: BUILDING_SELECTED, roof: BUILDING_SELECTED, generation: p.generation } : null),
  );
  // (G5, 3rd lot: a vector layer joined to the buildings — by cleabs, RNB id or place —, its buildings coloured)
  const buildingJoins = new BuildingJoins(buildingDeps, (id) => gis.featuresOf(id), buildingPaint);
  gis.on((e) => {
    if (e === "changed") buildingJoins.prune((id) => gis.layers.has(id));
  });
  // (G5, 5th lot: the selection and the joins kept with the project, put back once it is read; the way back to the building)
  const buildingKeep = new BuildingKeep(gis, buildingSel, buildingJoins);
  void gisLoaded.then(() => buildingKeep.restore());
  const gisPanel = new GisPanel(gis, {
    lighthouseLook: (id) => lighthouseApi.look(id),
    units: () => settings.units,
    openMap: (box) => atlas.open({ body: gis.body, box: box ?? undefined }),
    toast: (m) => panel.toast(m),
    buildings: buildingSel,
    joins: buildingJoins,
    buildingBack: () => buildingKeep.goBack(),
    animations: {
      of: (id) => gisModels.animations(id)[0] ?? null,
      set: (id, p) => gisModels.animate(id, p),
    },
    tracks: trackPlayback,
    photos: {
      view: (id) => photoLook(id),
      frameOf: (id) => photoDist.get(id) ?? gis.photoOf(id, photoGeoid(), photoGround)?.near ?? null,
      frame: (id, m) => {
        if (!(m >= 2 && m <= 500)) return "frame: 2…500 m";
        photoDist.set(id, m);
        return null;
      },
    },
  });
  let gisMarkCount = 0;
  // (the FPV radio read each frame while the drone is flown, its sticks and AUX switches the drone's)
  camera.radioRead = () => (fleet.active === "drone" ? radios.read() : null);
  // (the flown drone's handle — drone/api.ts, PLAN-DRONE-SIM-AAA DS2f —: __bh.drone and TARS's drone tool; its actions the keys')
  const droneHandle = droneApi(
    camera,
    () => {
      refreshGui();
      scheduleUrlSave();
    },
    radios,
    (anchor, p, reach) => worldColliders(anchor, p, reach, DRONE_WORLD),
  );
  // (the flown helicopter's — heli/api.ts —: __bh.heli, TARS's helicopter tool)
  const heliHandle = heliApi(
    camera,
    () => {
      refreshGui();
      scheduleUrlSave();
    },
    (iso) => void tools.setDate(iso),
  );
  /** (docs/PLAN-NAVETTE-HELICOPTERES.md H7) One of its lessons, its rescues, from a menu: flying it already, begun at once; else the jet set over
   *  its start, the helicopter taken from its seat once the ground there is read, then begun. */
  function heliTaskGo(id: HeliTaskId): void {
    const X = heliTaskOf(id);
    if (!X) return;
    const at = X.start ?? { ...courseAside(courseById("bourget")!), date: null };
    const flown = !!camera.flownHeli();
    if (!flown || camera.character.active)
      placeShip(() => {
        setGameMode("ship", true);
        if (!flown) {
          settings.vessel = "f35";
          onSettingsChange(["vessel"]);
          tools.flyAt(at.lat, at.lon, 150, at.hdg, 90);
        }
        return "";
      });
    void (async () => {
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      for (let k = 0; k < 50 && !flown && camera.flownHeli(); k++) await wait(50);
      // (a rescue: the H145's, for its hoist)
      const kind = X.kind === "rescue" ? "h145" : undefined;
      let why = heliHandle.fly(kind);
      for (let k = 0; k < 300 && why; k++) {
        await wait(200);
        why = heliHandle.fly(kind);
      }
      if (why) return panel.toast(why);
      if (!X.start && !flown) {
        const D = Math.PI / 180;
        camera.heliSet({ lat: at.lat * D, lon: at.lon * D, heading: at.hdg * D });
      }
      if (settings.shipMount !== "cockpit" && settings.shipMount !== "chase") setMount("chase");
      panel.toast(heliHandle.task(id));
    })();
  }
  const gisHandle = gisApi(gis, gisPanel, {
    why: gisWhy,
    openWhy: gisOpenWhy,
    flight: (on) => {
      if (on !== undefined && on !== settings.gisFlight) setGisFlight(on);
      return settings.gisFlight;
    },
    marks: () => gisMarkCount,
    // (the drape's state: its levels' zooms, pictures made and uploaded, frames drawn, tiles fetched — G2's measure)
    drape: () => ({
      shown: renderer.gisDrapeShown,
      levels: gisAtlas.levels.map((l) => l.z),
      targets: gisAtlas.targets,
      ...gisAtlas.stats,
      tiles: gisAtlas.tiles.stats,
      ...(gisPassSeen?.stats ?? {}),
    }),
    // (the 3D objects: meshes made, failed, instances drawn — G4-3D)
    // (masks: the outlines of the objects standing on the ground, the game's buildings left out under them — near, far)
    models: () => ({
      ...gisModels.stats,
      pictures: renderer.ship.gisPictureStats,
      placed: gisModels.placed,
      masks: gisModels.masks.length,
      masked: renderer.maskedBuildings(),
      overgroundRemasked: renderer.overgroundRemasked,
      overgroundCutWrites: renderer.earthTiles.overgroundCutWrites,
      // (a model's or picture's remote file read from the project's store for want of its server — offline after a restart)
      resourcesKept: gis.resourcesKept,
      // (the models' worker: jobs done there, on the thread for want of it — G4-3D, 8th lot)
      work: { ...gisModels.workStats },
    }),
    // (PLAN-DRONE-AAA D1: the lines at their height — shown this frame, the last frame's segments and curtain vertices, frames drawn)
    lines: () => ({ shown: renderer.gisLinesShown, ...renderer.gisLines().stats }),
    playback: trackPlayback,
    photos: {
      list: () => photoRows(),
      view: (id, o) => photoLook(id, o),
      set: (o) => (photoView.id ? (photoView.set(o), null) : "no photo seen from"),
      close: () => photoView.close(),
      frame: (id, m) => {
        if (!gis.features.get(id)?.photo) return "not a photo";
        if (!(m >= 2 && m <= 500)) return "frame: 2…500 m";
        photoDist.set(id, m);
        return null;
      },
      state: () => ({ viewing: photoView.id, opacity: photoView.opacity, wipe: photoView.wipe, box: photoView.box, drawn: gisPhotosDrawn }),
    },
    geoid: (lat, lon) => (geoidMap() ? geoidN((lat * Math.PI) / 180, (lon * Math.PI) / 180) : null),
    camera: () => gisCamera(camera.viewController()),
    modelsWorker: (on) => gisModels.modelsWorker(on),
    animations: (id) => gisModels.animations(id),
    animate: (id, p) => gisModels.animate(id, p),
    buildings: buildingSel,
    joins: buildingJoins,
    keep: buildingKeep,
    paint: () => buildingPaint.counts(),
    buildingAt: (fx, fy) => renderer.buildingAt(fx, fy),
    buildingTints: () => renderer.buildingTintStats(),
    buildingGrid: (nx, ny, box) => renderer.buildingGrid(nx, ny, box),
    kindGrid: (nx, ny) => renderer.surfaceKindGrid(nx, ny),
  });
  // the GIS drape (gis/drape-*.ts, PLAN-GIS-VIEWER-AAA G2): the shown layers composed round the camera, laid on the ground of the
  // finished image by the renderer's pass — each frame, the camera's Earth-fixed place and axes; nothing while none is shown
  const gisAtlas = new DrapeAtlas(gis);
  // (the Service Worker told the project's tiles — gis/sw-rules.ts, G3 —: kept under the tiles' budget, the zones' first, offline)
  {
    let sent = "";
    const tell = () => {
      const specs = [...gis.layers.values()].flatMap((l) => (l.image ? [l.image] : []));
      const rules = gisTileRules(specs);
      const key = JSON.stringify(rules);
      if (key === sent) return;
      void pwa.talk<{ ok: boolean }>({ type: "gis-rules", rules }).then((r) => {
        if (r?.ok) sent = key;
      });
    };
    gis.on(tell);
    void pwa.ready().then(tell);
  }
  let gisPassSeen: GisDrapePass | null = null;
  /** the view's camera in the active body's axes (Earth, Moon or Mars): its place [m] and its right, up, forward — null elsewhere */
  const gisCamera = (vc: ReturnType<typeof camera.viewController>) => {
    const b = activeGisBody(vc);
    const E = b ? bodyViewOf(vc, b) : null;
    if (!E || !b) return null;
    const ax = (v: Vec3) => E.toCam(E.toHome(v));
    const ex = ax([1, 0, 0]),
      ey = ax([0, 1, 0]),
      ez = ax([0, 0, 1]);
    return {
      body: b,
      p0: E.p0 as Vec3,
      right: [ex[0], ey[0], ez[0]] as Vec3,
      up: [ex[1], ey[1], ez[1]] as Vec3,
      fwd: [ex[2], ey[2], ez[2]] as Vec3,
    };
  };
  const gisDrapeFrame = (vc: ReturnType<typeof camera.viewController>) => {
    gis.setFlying(settings.ship);
    const bNow = activeGisBody(vc);
    if (bNow && bNow !== gis.body) gis.setBody(bNow);
    const C = gisHidden() || replay.active || titleScreen.isOpen || !gis.layers.size ? null : gisCamera(vc);
    const geo = C ? drapeGeo(C.p0, C.body) : null;
    if (!C || !geo || geo.h > 2e7) {
      renderer.gisDrapeShown = false;
      return;
    }
    // (the ground under one pixel at the camera's nadir: its height over the relief, the view's field over the canvas's rows)
    const D = Math.PI / 180;
    const ground = groundRelief(C.body, bodyFixedOf(C.body, geo.lat / D, geo.lon / D, 0));
    const rows = Math.max(1, canvas.height || innerHeight);
    const footM = (Math.max(2, geo.h - ground) * 2 * Math.tan((settings.fov * D) / 2)) / rows;
    if (!gisAtlas.update({ lat: geo.lat, lon: geo.lon, footM })) {
      renderer.gisDrapeShown = false;
      return;
    }
    const pass = renderer.gisDrape();
    // (a new renderer — the device recreated —: its pass empty, every picture made again)
    if (pass !== gisPassSeen) {
      gisPassSeen = pass;
      gisAtlas.reset();
    }
    const pics = gisAtlas.take();
    if (pics.length) {
      pass.upload(pics);
      renderer.overlayChanged();
    }
    const last = gisAtlas.levels.at(-1)!;
    const tileM = (2 * Math.PI * bodyFigure(C.body).a * Math.max(0.02, Math.cos(geo.lat))) / 2 ** last.z;
    pass.frame = {
      right: C.right,
      up: C.up,
      fwd: C.fwd,
      geo,
      fov: settings.fov,
      levels: gisAtlas.levels,
      fade: [0.6 * tileM, 0.95 * tileM],
    };
    renderer.gisDrapeShown = true;
  };
  // (PLAN-DRONE-AAA D1) the timed tracks' lines at their height and their curtains: made once per feature (body-fixed, double) — again
  // when the project changes, the geoid comes in, or every 2 s for finer ground under the curtains —, given relative to the camera
  // each frame (gis/lines.ts); none on another body, none before the geoid's map (their heights are over the sea)
  const gisLineCache = new Map<string, { rev: number; at: number; made: LineMade[] }>();
  const gisLinesFrame = (vc: ReturnType<typeof camera.viewController>) => {
    const C =
      gisHidden() || replay.active || titleScreen.isOpen || !gis.layers.size || gis.body !== "earth" || !geoidMap() ? null : gisCamera(vc);
    const feats = C && C.body === "earth" ? gis.trackFeatures() : [];
    const photoFeats = C && C.body === "earth" ? gis.photoFeatures() : [];
    if (!C || (!feats.length && !photoFeats.length)) {
      renderer.gisLinesShown = false;
      return;
    }
    const now = performance.now();
    const made: LineMade[] = [];
    const N = (lat: number, lon: number) => geoidN((lat * Math.PI) / 180, (lon * Math.PI) / 180);
    const groundAt = (lat: number, lon: number) => groundRelief("earth", bodyFixedOf("earth", lat, lon, 0));
    for (const f of feats) {
      let c = gisLineCache.get(f.id);
      if (!c || c.rev !== gis.rev || now - c.at > 2000) {
        const sf = gis.styledFeature(f);
        const rgb = cssRgb(sf.style.line, [1, 0.69, 0.13]);
        const width = Math.max(1.5, Math.min(8, sf.style.lineWidth ?? 3));
        const lines = f.geom?.type === "Multi" ? f.geom.g : f.geom ? [f.geom] : [];
        const out: LineMade[] = [];
        lines.forEach((g, k) => {
          if (g.type !== "LineString" || g.c.length < 2 || f.alt === "clampToGround") return;
          const pts = g.c.map((p): [number, number, number] => {
            const lon = p[0]!,
              lat = p[1]!,
              a = p[2] ?? 0;
            const h = f.alt === "relativeToGround" ? groundAt(lat, lon) + a : f.alt === "ellipsoid" ? a : a + N(lat, lon);
            return [lon, lat, h];
          });
          out.push(makeLine({ key: `${f.id}:${k}`, pts, rgb, width, ground: pts.map(([lon, lat]) => groundAt(lat, lon)) }));
        });
        c = { rev: gis.rev, at: now, made: out };
        gisLineCache.set(f.id, c);
      }
      made.push(...c.made);
    }
    for (const id of gisLineCache.keys()) if (!feats.some((f) => f.id === id)) gisLineCache.delete(id);
    // (PLAN-DRONE-AAA D3: the photos' frames — each picture standing at its distance ahead of where it was taken, unlit, its own
    // colours —, a thin white line round each and from its camera to its corners; the 16 nearest within 3 km. Seen from a photo,
    // none: the others' frames stood in the very view compared with it — ten photos of one house, their pictures and rays over it
    // (e2e drone-scan, 10 Dec 2026))
    const photos: { key: string; corners: [number, number, number][]; opacity: number; bitmap: ImageBitmap }[] = [];
    const near = (photoView.id ? [] : photoFeats)
      .flatMap((f) => {
        const P = f.id === photoView.id ? null : gis.photoOf(f.id, (lat, lon) => N(lat, lon), groundAt);
        return P ? [{ f, P, d: Math.hypot(P.p[0] - C.p0[0], P.p[1] - C.p0[1], P.p[2] - C.p0[2]) }] : [];
      })
      .filter((x) => x.d < 3000)
      .sort((a, b) => a.d - b.d)
      .slice(0, MAX_PHOTOS);
    for (const { f, P } of near) {
      const cs = photoFrame(P, photoDist.get(f.id) ?? P.near);
      const line = (key: string, pts: readonly (readonly number[])[], width: number): LineMade => ({
        key,
        X: Float64Array.from(pts.flat()),
        feet: null,
        rgb: [0.95, 0.95, 0.95],
        width,
      });
      made.push(line(`${f.id}:frame`, [...cs, cs[0]], 1.5));
      cs.forEach((c, j) => made.push(line(`${f.id}:ray${j}`, [P.p, c], 1)));
      const bm = gis.image(f, f.photo!.href);
      if (bm)
        photos.push({
          key: `${f.id}|${f.photo!.href}`,
          corners: cs.map((c) => [c[0] - C.p0[0], c[1] - C.p0[1], c[2] - C.p0[2]]),
          opacity: 1,
          bitmap: bm,
        });
    }
    gisPhotosDrawn = photos.length;
    const packed = packLines(made, C.p0);
    const pass = renderer.gisLines();
    // (D2: the camera at a played drone's gimbal sits on its own track: its curtain — a sheet from the eye down to the ground all
    // along the way — would tint the whole view, left out; the lines faded within 30 m of the eye — the track one flies along)
    // (and while a drone plays, whatever the view: the curtain from its way to the ground filled the chase's and the tower's views —
    // e2e drone-play, 10 Dec —; its line stays)
    const playing = !!trackPlayback.pose();
    const aboard = playing && settings.subjectView === "aboard" && String(settings.target).startsWith("drn:");
    // (and while seen from a photo: its veil stood orange over the view compared with the picture — e2e drone-scan, 10 Dec 2026)
    const nVeil = playing || photoView.id ? 0 : packed.nVeil;
    pass.frame = { right: C.right, up: C.up, fwd: C.fwd, fov: settings.fov, ...packed, nVeil, fadeNear: aboard ? 30 : 0, photos };
    renderer.gisLinesShown = packed.nSegs > 0 || nVeil > 0 || photos.length > 0;
  };
  // a click on the view's ground while the explorer is open (not a drag): the shown features there, else the queryable WMS layers
  // asked (GetFeatureInfo) — PLAN-GIS-VIEWER-AAA G2
  {
    let down: { x: number; y: number; t: number } | null = null;
    canvas.addEventListener("pointerdown", (e) => {
      down = e.button === 0 ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
    });
    canvas.addEventListener("pointerup", (e) => {
      const d0 = down;
      down = null;
      if (!d0 || !gisPanel.isOpen || settings.ship) return;
      if (Math.hypot(e.clientX - d0.x, e.clientY - d0.y) > 5 || performance.now() - d0.t > 600) return;
      const r = canvas.getBoundingClientRect();
      void gisClick((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, e.shiftKey);
    });
    // (E3) the ground under the pointer told in the explorer's foot — read back at most 8 times a second, the last move only
    let pending: { fx: number; fy: number } | null = null;
    let reading = false;
    const readPointer = async () => {
      if (reading || !pending) return;
      reading = true;
      const p = pending;
      pending = null;
      try {
        gisPanel.pointer(await gisGroundAt(p.fx, p.fy));
      } finally {
        setTimeout(() => {
          reading = false;
          void readPointer();
        }, 125);
      }
    };
    canvas.addEventListener("pointermove", (e) => {
      if (!gisPanel.isOpen || settings.ship) return;
      const r = canvas.getBoundingClientRect();
      pending = { fx: (e.clientX - r.left) / r.width, fy: (e.clientY - r.top) / r.height };
      void readPointer();
    });
  }
  /** The ground under a point of the view (0…1 over the canvas): its place and distance — null where no ground is seen. */
  const gisGroundAt = async (fx: number, fy: number) => {
    const C = gisCamera(camera.viewController());
    if (!C) return null;
    const s = await renderer.surfaceAt(fx, fy);
    const dist = s && s.ground > 0 ? s.ground : 0;
    if (!dist) return null;
    // (the pixel's ray as the drape's: the field vertical, the canvas's shape)
    const tan = Math.tan((settings.fov * Math.PI) / 360);
    const nx = (fx * 2 - 1) * tan * (canvas.width / Math.max(1, canvas.height)),
      ny = (1 - fy * 2) * tan;
    const n = Math.hypot(nx, ny, 1);
    const fig = bodyFigure(C.body);
    const p: Vec3 = [0, 1, 2].map((i) => C.p0[i]! + ((C.right[i]! * nx + C.up[i]! * ny + C.fwd[i]!) / n) * dist) as Vec3;
    const g = cartToGeodetic(fig.a, fig.f, p);
    return { lat: (g.lat * 180) / Math.PI, lon: (g.lon * 180) / Math.PI, dist };
  };
  const gisClick = async (fx: number, fy: number, shift = false) => {
    // (E5) a sketch being drawn: the click's ground its next vertex; moving vertices: the one under the click grabbed, then put
    if (gis.draw.mode) {
      const at = await gisGroundAt(fx, fy);
      if (at) gis.drawAdd(at.lat, at.lon);
      return;
    }
    if (gis.vertexMode) {
      const at = await gisGroundAt(fx, fy);
      if (at) gis.vertexClick(at.lat, at.lon, Math.max(4, at.dist * 0.012));
      return;
    }
    // (E3) a measure being drawn: the click's ground its next point
    if (gis.measure.mode) {
      const at = await gisGroundAt(fx, fy);
      if (at) gis.measureAdd(at.lat, at.lon);
      return;
    }
    // (a 3D object under the pointer — the craft's pass's identity there: its instance, the object's feature — selected)
    const s = await renderer.surfaceAt(fx, fy);
    // (PLAN-PHARES-AAA PH7: a lighthouse's tower — its dynamic mesh `lh:<id>` — its card opened)
    const lh = s?.craft != null ? /^lh:([^#]+)/.exec(renderer.ship.instanceKey(s.craft) ?? "") : null;
    if (lh) {
      void lighthouseApi.card(lh[1]!);
      return;
    }
    if (gisPanel.lighthouseShown) gisPanel.showLighthouse(null);
    const obj = s?.craft != null ? GisModels.featureOfInstance(renderer.ship.instanceKey(s.craft)) : null;
    if (obj && gis.features.has(obj)) {
      void buildingSel.select(null);
      if (shift) gis.toggleSelect(obj);
      else gis.select(obj);
      return;
    }
    // (G5: a game building — a near mesh cell's — named by its leaf: selected, its card read from its source)
    const b = s ? renderer.buildingOf(s) : null;
    if (b) {
      gis.select(null);
      gisPanel.showInfo(null);
      void buildingSel.select(b);
      return;
    }
    void buildingSel.select(null);
    const at = await gisGroundAt(fx, fy);
    if (!at) return;
    const { lat, lon, dist } = at;
    const hit = gis.pick(lat, lon, Math.max(4, dist * 0.006))[0];
    if (hit) {
      // (E3) Shift: added to the selection, or taken off it
      if (shift) gis.toggleSelect(hit.id);
      else gis.select(hit.id);
      return;
    }
    if (shift) return;
    gis.select(null);
    const ask = gis.imageLayers().filter((l) => l.queryable && l.image?.wms?.getFeatureInfo);
    if (!ask.length) {
      gisPanel.showInfo({ lat, lon, rows: [], asking: false });
      return;
    }
    gisPanel.showInfo({ lat, lon, rows: [], asking: true });
    // (the zoom the drape shows there: the info asked of the tile under the click at that level)
    const z = Math.max(0, Math.min(19, gisAtlas.levels[0]?.z ?? 15));
    const rows = await Promise.all(
      ask.map(async (l) => {
        try {
          return { layer: l.title || l.name, text: (await gis.featureInfo(l.id, lat, lon, z)).trim().slice(0, 4000) };
        } catch (err) {
          return { layer: l.title || l.name, text: `(${(err as Error).message})` };
        }
      }),
    );
    gisPanel.showInfo({ lat, lon, rows: rows.filter((r) => r.text), asking: false });
  };
  const atlas = new AtlasPage({
    gis: atlasGis(gis),
    // (PLAN-PHARES-AAA PH7: the lighthouses on the Atlas, their card and « look at it » — the same verbs as __bh.lighthouses)
    lighthouses: {
      layer: atlasLighthouses,
      card: (id) => lighthouseApi.card(id),
      look: (id) => lighthouseApi.look(id),
    },
    zones: () => offlineTab.zonesKnown,
    refreshZones: () => offlineTab.readZones(),
    lang: () => lang,
    subsolar: (body) => {
      const time = camera.nowTime();
      if (body === "edmunds") {
        const F = planetFrame("edmunds", time, settings.spin, settings.massSolar);
        const k2 = bodyCentre(settings, "k2", time);
        const q = toLocal(F, k2, [0, 0, 0]).xi;
        const r = Math.hypot(q[0], q[1], q[2]);
        return r > 0 ? { lat: (Math.asin(q[2] / r) * 180) / Math.PI, lon: (Math.atan2(q[1], q[0]) * 180) / Math.PI } : null;
      }
      const q = toBodyFixed(body, ourState("sun", time).pos, time);
      const r = Math.hypot(...q);
      return r > 0 ? { lat: (Math.asin(q[2] / r) * 180) / Math.PI, lon: (Math.atan2(q[1], q[0]) * 180) / Math.PI } : null;
    },
    here: () => {
      const out: { body: string; lat: number; lon: number; who: "craft" | "walker" | "camera" }[] = [];
      const time = camera.viewTime();
      const sub = (body: string, X: Vec3) => {
        const q = toBodyFixed(body, X, time);
        // (the craft's nadir: its own geodetic latitude, at its height — WGS84 on the Earth)
        const g = cartToGeodetic(solarBody(body)!.radius, flatteningOf(body), q);
        return { lat: (g.lat * 180) / Math.PI, lon: (g.lon * 180) / Math.PI };
      };
      const ours = ["earth", "moon", "mars"];
      const p = camera.character.place();
      if (p && (ours.includes(p.body) || p.body === "edmunds")) out.push({ body: p.body, lat: p.lat, lon: p.lon, who: "walker" });
      if (settings.ship && camera.piloting) {
        const st = tools.status();
        const pose = camera.activePoseNow();
        if (pose && st.side === "ours" && ours.includes(st.soi)) out.push({ body: st.soi, ...sub(st.soi, pose.X as Vec3), who: "craft" });
      }
      if (!p && (!settings.ship || camera.spectating)) {
        const g = camera.viewController().groundBelow(40);
        if (g && ours.includes(g.body)) out.push({ body: g.body, lat: g.lat, lon: g.lon, who: "camera" });
        else if (settings.system === "gargantua") {
          const w = camera.rigWorld();
          if (w && !w.ours) {
            const F = planetFrame("edmunds", time, settings.spin, settings.massSolar);
            const q = toLocal(F, w.X, [0, 0, 0]).xi;
            const r = Math.hypot(q[0], q[1], q[2]);
            if (r > 0 && r < F.R * 25)
              out.push({
                body: "edmunds",
                lat: (Math.asin(q[2] / r) * 180) / Math.PI,
                lon: (Math.atan2(q[1], q[0]) * 180) / Math.PI,
                who: "camera",
              });
          }
        }
      }
      return out;
    },
    marks: () => [
      ...SITES.filter((x) => x.body === "earth" || x.body === "moon" || x.body === "mars" || x.body === "edmunds").map((x) => ({
        body: x.body as MapBody,
        lat: x.lat,
        lon: x.lon,
        name: x.name,
        detail: x.icao ? `${x.icao}${x.runway ? ` · ${t("runway")} ${x.rwy ?? ""}` : ""}` : t("Landing site"),
        elevM: x.elev,
        source: "site" as const,
      })),
      ...LANDSCAPES.map((l) => ({
        body: "earth" as MapBody,
        lat: l.at[0],
        lon: l.at[1],
        name: t(l.title),
        detail: t(l.description),
        scene: l.scene,
        source: "view" as const,
      })),
    ],
    go: (to, p) => atlasGo(to, p),
    mission: () => {
      const m = MISSIONS.find((q) => q.scene === currentScene);
      return m ? tr(m.title) : mission.active ? t("The Interstellar journey") : null;
    },
    ask: (q) => {
      tarsPanel.show();
      tarsPanelAsk(q);
    },
    view: (scene) => applyPreset(scene),
  });
  /** The game put at a place of the Atlas: why not, or null. */
  function atlasGo(to: AtlasAction, p: AtlasPlace): string | null {
    try {
      if (p.body === "edmunds") {
        if (to === "camera" || to === "tripod") {
          presets["__atlas_edmunds"] = {
            ...presets["Edmunds: the canyon oasis"]!,
            ship: false,
            pose: {
              body: "edmunds",
              at: [p.lat, p.lon],
              altKm: to === "tripod" ? 0.004 : 0.085,
              heading: 45,
              off: [0, to === "tripod" ? -6 : -16],
            },
          };
          applyPreset("__atlas_edmunds");
          return null;
        }
        if (to === "walk") {
          if (settings.system !== "gargantua") applyPreset("Edmunds: the desert world");
          camera.character.start("edmunds", p.lat, p.lon);
          return null;
        }
        if (to === "orbit") {
          presets["__atlas_edmunds"] = {
            ...presets["Edmunds: the desert world"]!,
            ship: false,
            pose: { body: "edmunds", at: [p.lat, p.lon], altKm: 400, heading: 0, off: [0, -75] },
          };
          applyPreset("__atlas_edmunds");
          return null;
        }
      }
      if (to === "camera" || to === "tripod") return cameraAt(p.body, p.lat, p.lon, { ground: to === "tripod" });
      placeShip(() =>
        to === "orbit"
          ? tools.orbitOver(p.body, p.lat, p.lon, { altKm: ATLAS_ORBIT_KM[p.body] })
          : to === "land"
            ? tools.land(p.body, p.lat, p.lon)
            : tools.walk(p.body, p.lat, p.lon),
      );
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  }
  // the date and time (ui/timepanel.ts): the transport bar's clock, the pause menu
  const timePanel = new TimePanel({
    tools,
    settings,
    sceneStart: () => sceneStart,
    toast: (x) => panel.toast(x),
    setWarp: (rate) => {
      settings.timeSpeed = rate;
      if (!settings.animate) playPause(true);
      onSettingsChange(["timeSpeed"]);
      panel.toast(`×${rate.toLocaleString(numLocale())}`);
    },
    playPause: (on) => playPause(on),
    openEclipses: () => eclipses.open(),
    openSkyEvents: () => void skyEventsToggle(),
    openSkyChart: () => skyPanel.toggle(true),
  });
  // the weather (ui/weatherpanel.ts, PLAN-METEO W2): the HUD's Weather button, the pause menu
  const weatherPanel = new WeatherPanel({
    settings,
    // (B3, Sam's D36: the near weather's kernel the panel's choices lead to, compiled ahead while it is open)
    ahead: () => void renderer.menuAhead(renderer.weatherKeysAhead()),
    aheadStop: () => void renderer.menuAheadStop(),
    place: () => camera.weatherPlace(),
    real: () => camera.weatherReal,
    realInfo: () => realWeather.last.info,
    changed: (keys) => {
      if (keys.includes("weather")) metarTick();
      onSettingsChange(keys);
      panel.refresh();
    },
  });
  flightHud.onWeather = () => weatherPanel.open();
  // the eclipse calculator (ui/eclipses.ts, PLAN-CIEL C7): the HUD's Eclipses button, the pause menu, TARS
  const eclipses = new EclipsePage({
    now: () => utcOf(sim.time),
    place: () => {
      const p = camera.weatherPlace();
      return p && p.body === "earth" ? { lat: p.lat, lon: p.lon } : null;
    },
    search: (q) => plan({ kind: "eclipses", q }),
    detail: (e, place) => plan({ kind: "eclipseDetail", e, place }),
    moonsView: (planet, t) => plan({ kind: "moonsView", planet, t }),
    goSee: (e, place) => goSeeEclipse(e, place),
    // (its phases from the place if it is seen there, else from where it is best)
    photo: (e, place) => {
      if (e.kind !== "solar" && e.kind !== "lunar") return;
      const where = e.here?.seen && place ? place : bestPlace(e);
      eclipses.hide();
      void mxDialog.open({ kind: "eclipse", fill: { eclipse: e.kind, date: e.t, lat: where.lat, lon: where.lon } });
    },
    ask: (q) => {
      tarsPanel.show();
      tarsPanelAsk(q);
    },
  });
  flightHud.onEclipses = () => eclipses.open();
  // the sky's events from here (ui/skyevents.ts, PLAN-MODES-AAA M7): from where one stands on the Earth (walking, on
  // the tripod, the free camera over the ground) and the way one looks — each event gone to (the tripod set, the
  // time, the aim), lived (its exposures taken and stacked in the game: ui/livecapture.ts) or rendered
  /**
   * The view framed on the Earth's ground — on foot (his shoulder's camera), on the tripod, the free camera near the
   * ground —: where it stands (its own place, geodetic), the way it looks (the screen's centre: azimuth from the north,
   * altitude [°]) and its vertical field [°]; null elsewhere (flying a ship, off the Earth). What a multiple exposure
   * takes "from this view", the sky's events "from here".
   */
  function framedView(): { lat: number; lon: number; az: number; alt: number; fov: number } | null {
    if (settings.ship && camera.piloting && !camera.spectating && !camera.character.active) return null;
    const vc = camera.viewController();
    const g = vc.groundBelow(0.02);
    if (!g || g.body !== "earth") return null;
    // (the view's place and look on the home axes — the camera's own frame is the wormhole's representation)
    const w = vc.rigWorld();
    const hz = w?.ours ? horizonOf(w.X, vc.viewTime()) : null;
    if (!w || !hz) return null;
    const [alt, az] = altAzOf(hz, w.fwd);
    return { lat: g.lat, lon: g.lon, az, alt, fov: camera.viewSettings().fov };
  }
  /** Where one stands on the Earth's ground and the way the view looks (null: not there). */
  function skyPlace(): SkyPlace | null {
    const v = framedView();
    if (!v) return null;
    // (on foot: from where he stands, facing as he faces — his camera is over his shoulder)
    const p = camera.character.place();
    if (p) return p.body === "earth" ? { lat: p.lat, lon: p.lon, view: { az: p.viewDeg, alt: v.alt } } : null;
    return { lat: v.lat, lon: v.lon, view: { az: v.az, alt: v.alt } };
  }
  /**
   * The telescope taken to a thing of the sky from where one stands on the Earth's ground (on foot: the tripod set
   * where he stands first), the clock at `at` [ms UTC] when given: a body, the ISS, the wormhole — the target, held
   * (the lock) and framed (the telescope); a star — tracked at the view's centre through a two-degree field. Why not,
   * or null.
   */
  function observeAt(o: Observable, at?: number): string | null {
    if (camera.character.active) {
      const why = tripodHere();
      if (why) return why;
    } else if (settings.ship && camera.piloting && !camera.spectating) {
      // Standing/landed on Earth in a craft: detach a stabilized ground observatory tripod right here
      const g = camera.groundBelow(0.02);
      if (g && g.body === "earth") {
        const why = cameraAt("earth", g.lat, g.lon, { ground: true });
        if (why) return why;
      } else {
        return t("The telescope from the Earth: stand on its ground first — walking, on the tripod, or the free camera over it");
      }
    } else if (!framedView())
      return t("The telescope from the Earth: stand on its ground first — walking, on the tripod, or the free camera over it");
    if (at !== undefined) tools.setDate(new Date(at).toISOString());
    const vc = camera.viewController();
    // (on its ground: the tripod, the view held there)
    if (vc.s.rotation !== "tripod") {
      const why = vc.standOn("earth" as Body);
      if (why) return why;
    }
    if (o.kind === "star" || o.kind === "dso") {
      if (vc.s.lookAt) vc.setLookAt(false);
      const ang = o.kind === "dso" ? o.angRad : 0;
      const key = o.kind === "dso" ? `messier:${o.id}` : `star:${o.name}`;
      vc.rig.star = [...o.v] as Vec3;
      vc.rig.starName = o.name;
      vc.rig.starKey = key;
      vc.rig.starAng = ang;
      vc.rig.siderealMount = true;
      vc.rig.lastSkyTarget = { key, name: o.name, v: [...o.v] as Vec3, ang };
      // (its look not yet the player's: not let go at the first frame for a turn it did not make)
      vc.rig.lookKey = "";
      if (!vc.s.telescope) vc.setTelescope(true);
      else vc.setFov(ang > 0 ? Math.max(0.15, Math.min(12, ((ang * 360) / Math.PI) * 2.8)) : 2);
      panel.toast(tf("{0} — held at the centre as the sky turns; drag to let it go", o.name));
    } else {
      vc.rig.star = null;
      vc.rig.starName = "";
      vc.rig.starKey = "";
      vc.rig.starAng = 0;
      const id = (o.kind === "body" ? o.id : o.kind) as Target;
      if (vc.s.target !== id && !vc.selectTarget(id, { focus: false })) return tf("{0} is not in this universe", BODY_NAMES[id] ?? id);
      if (!vc.s.lookAt) vc.setLookAt(true);
      // (framed again for this one: its size, not the last one's)
      if (vc.s.telescope) vc.setTelescope(false);
      vc.setTelescope(true);
      panel.toast(tf("Telescope on {0} — the wheel zooms, Y leaves", BODY_NAMES[id] ?? id));
    }
    refreshGui();
    touch();
    return null;
  }
  const observePage = new ObservePage({
    place: () => {
      const p = skyPlace();
      return p ? { lat: p.lat, lon: p.lon } : null;
    },
    now: () => utcOf(sim.time),
    aim: (o, at) => observeAt(o, at),
  });
  const telescopeCtrl = new TelescopeController({
    camera,
    renderer,
    canvas,
    getTime: () => sim.time,
    getPlace: () => {
      const p = skyPlace();
      return p ? { lat: p.lat, lon: p.lon } : null;
    },
    observeAt: (o, at) => observeAt(o, at),
    toggleTelescope: () => toggleTelescope(),
    setSkyOption: (k, on) => {
      const vc = camera.viewController();
      settings[k] = vc.s[k] = on;
      if (k === "skyLines") settings.skyNames = vc.s.skyNames = on;
      onSettingsChange(k === "skyLines" ? ["skyLines", "skyNames"] : [k]);
      refreshGui();
      touch();
    },
    setSkyOpacity: (opacity) => {
      const clamped = Math.max(0.05, Math.min(1, opacity));
      const vc = camera.viewController();
      settings.skyChartOpacity = vc.s.skyChartOpacity = clamped;
      onSettingsChange(["skyChartOpacity"]);
      refreshGui();
      touch();
    },
    onSettingsChanged: (keys) => {
      onSettingsChange(keys as (keyof Settings)[]);
      refreshGui();
      touch();
    },
    downloadBlob: (blob, filename) => download(blob, filename),
    touch: () => touch(),
  });
  const telescopeHandle = telescopeCtrl.api();
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape" && telescopeCtrl.ui.isOpen) {
        if (document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement) return;
        if (telescopeCtrl.handleEscape()) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      }
    },
    { capture: true },
  );

  /**
   * The telescope's spot meter (its option, on by default): where the target's disc is in the image — its centre
   * (fractions of the width and the height) and its radius (a fraction of the height; the mouth's for a body beyond
   * the wormhole, a little round a point) —; null: the image's own meter (no telescope, the option off, the target
   * out of the view).
   */
  function telescopeSpot(): { x: number; y: number; r: number; key: string; solid: boolean } | null {
    const vc = camera.viewController();
    const vs = vc.s;
    if (!vs.telescope || !vs.telescopeSpot || !vs.autoExposure || vc.rig.star) return null;
    const info = vc.targetInfo();
    if (!info) return null;
    const tanH = Math.tan((vs.fov * Math.PI) / 360);
    const ndc = projectLook(info.cam, info.look, tanH, canvas.width / Math.max(canvas.height, 1));
    if (!ndc) return null;
    // (the disc wider than the image — the Sun at 0.4°, its crescent at the frame's edge —: the whole image is the target,
    // its own meter; a spot within the disc read only what stood at its centre — the Moon's night side before it, exposed to
    // white, the crescent burnt)
    const raw = Math.tan(info.seen) / tanH / 2;
    if (raw > 0.5) return null;
    const r = Math.max(raw, 0.02);
    const x = (ndc[0] + 1) / 2,
      y = (1 - ndc[1]) / 2;
    // (a body with a surface — the Moon, a planet, a craft —: its disc is the spot, its own ground no sky to take as black)
    const solid = !["hole", "wormhole", "star", "barycentre"].includes(vs.target);
    return x + r < 0 || x - r > 1 || y + r < 0 || y - r > 1 ? null : { x, y, r, key: String(vs.target), solid };
  }
  /** The observatory opened (a search typed): opens the AAA Telescope eyepiece with the Targets drawer. */
  function openObserve(query = "") {
    if (observePage.isOpen) return void observePage.hide();
    if (camera.viewSettings().telescope) {
      telescopeCtrl.ui.toggleDrawer("targets");
      return;
    }
    const vc = camera.viewController();
    if (!vc.s.telescope) toggleTelescope();
    telescopeCtrl.tick();
    if (vc.s.telescope) {
      telescopeCtrl.ui.setDrawer("targets");
      if (query) {
        const inp = telescopeCtrl.ui.root.querySelector<HTMLInputElement>('[data-testid="tele-target-search"]');
        if (inp) {
          inp.value = query;
          inp.dispatchEvent(new Event("input"));
        }
      }
      return;
    }
    const why = observePage.open(query);
    if (why) panel.toast(why);
  }
  /** The tripod at a place of the Earth, the clock at a time, looking at (az, alt) through a field [°]: why not, or null. */
  function skyAim(lat: number, lon: number, o: { ms: number; az: number; alt: number; fov: number }): string | null {
    try {
      tools.setDate(new Date(o.ms).toISOString());
    } catch (e) {
      return (e as Error).message;
    }
    const why = cameraAt("earth", lat, lon, { ground: true, heading: o.az, pitch: o.alt });
    if (why) return why;
    camera.setFov(o.fov);
    touch();
    return null;
  }
  const liveCapture = new LiveCapture({
    at: async (ms, first) => {
      tools.setDate(new Date(ms).toISOString());
      await mxHost.settle(first);
    },
    grab: () => renderer.exportRGBA(settings),
    download: (b, name) => download(b, name),
    hold: () => {
      const was = settings.animate;
      playPause(false);
      return was;
    },
    release: (was) => playPause(was as boolean),
  });
  const skyEvents = new SkyEventsPage({
    place: skyPlace,
    now: () => utcOf(sim.time),
    azAlt: (id, lat, lon, ms) => azAltAt(id, (lat * Math.PI) / 180, (lon * Math.PI) / 180, 0, ms),
    iss: (lat, lon, ms) => issSight(lat, lon, ms),
    issPasses: (lat, lon, from, days) => issPasses(lat, lon, from, days),
    search: async (q) => {
      const r = (await plan({ kind: "eclipses", q })) as { events: EclipseEvent[] } | { error: string };
      if ("error" in r) throw new Error(r.error);
      return r;
    },
    aim: (o) => {
      const p = skyPlace();
      const why = p && skyAim(p.lat, p.lon, o);
      if (why) panel.toast(why);
    },
    live: (o) => {
      const p = skyPlace();
      if (!p) return;
      if (renderer.offlineActive || renderDialog.videoState()) return void panel.toast(t("A render is running"));
      const why = skyAim(p.lat, p.lon, { ms: o.times[0]!, az: o.az, alt: o.alt, fov: o.fov });
      if (why) return void panel.toast(why);
      // (the station: its streak since the last exposure, as a long exposure catches it — the scene does not draw it
      // from the ground)
      const view = { az: o.az, alt: o.alt, fov: o.fov };
      const overlay = o.iss
        ? (data: Uint8Array, w: number, h: number, i: number) => {
            const to = o.times[i]!;
            const from = i > 0 ? o.times[i - 1]! : to - 1e3;
            const track = Array.from({ length: 41 }, (_, k) => issSight(p.lat, p.lon, from + ((to - from) * k) / 40)).filter(
              (x): x is NonNullable<typeof x> => !!x,
            );
            drawIssTrail(new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), w, h, view, track, { dark: o.iss === "dark" });
          }
        : undefined;
      void liveCapture.run({ title: o.title, times: o.times, stem: o.stem, render: o.render, overlay });
    },
    render: (kind, fill) => void mxDialog.open({ kind, fill }),
    fromView: () => openMultiExposure(),
    observe: () => openObserve(),
  });
  /** The sky's events from here, opened or closed: why not, or null. */
  function skyEventsToggle(): string | null {
    if (skyEvents.isOpen) return skyEvents.hide(), null;
    const why = skyEvents.open();
    if (why) panel.toast(why);
    return why;
  }
  // (the music panel — ui/musicpanel.ts —: the toolbar's Music, the flight HUD's)
  const musicPanel = new MusicPanel({
    music,
    settings,
    changed: (keys) => onSettingsChange(keys),
    // (listening: the sound and the music on — the click itself starts the audio context)
    startSound: () => {
      if (settings.sound && settings.music) return;
      settings.sound = true;
      settings.music = true;
      audio.applyMix();
      onSettingsChange(["sound", "music"]);
    },
  });
  flightHud.onMusic = () => musicPanel.toggle();
  // (the sound's console — audio/console.ts —: one for its panel, the bar's button, TARS and __bh.mixer; the A320's alarms heard by
  // their recordings)
  const ALARM_RECORDING: Partial<Record<AlarmId, string>> = {
    "a320-gpws": "gpws-pull-up",
    "a320-stall": "cockpit-stall-voice",
    "a320-crc": "cockpit-crc",
    "a320-ap-off": "cockpit-cavalry-charge-once",
    "a320-altitude": "cockpit-c-chord",
    "a320-dual": "cockpit-dual-input",
    "a320-elt": "cockpit-elt-horn",
    "a320-call": "cockpit-triplebelt",
    "a320-chime": "cockpit-chime",
  };
  const soundConsole = new SoundConsole({
    settings,
    changed: (keys) => {
      onSettingsChange(keys);
      guiDirty = true;
    },
    engine: sound,
    alarms,
    recording: (id) => SOUND_URL[ALARM_RECORDING[id] ?? ""] ?? null,
  });
  const soundPanel = new SoundPanel({
    console: soundConsole,
    levels: () => sound.channelLevels(),
    openMusic: () => musicPanel.toggle(true),
    toast: (x) => panel.toast(x),
  });
  // the top bar's actions (ui/topbar.ts): the page's toolbar buttons moved in with their ids, the bar's own —
  // the least used go first into its ⋯ menu when the window is narrow
  {
    const btn = (id: string) => document.getElementById(id) as HTMLButtonElement;
    // (the page's buttons moved in: their tooltips in the interface's language)
    btn("btn-camera").dataset.tip = t("Camera — placement, look at the target, lens & telescope, target, cinematics");
    $("hud-toggle").dataset.tip = t("Details and physical readouts");
    // Sam's invariant rule (Lot L4): Camera always anchored beside Time in every mode.
    topBar.invariantSlot.append(btn("btn-camera"));
    // (PLAN-MENU-HAUT MH3, Sam's M2 and M6: the world's and the picture's entries in their menus — Monde ▾, Image ▾ —,
    //  fixed in the skeleton; an entry that cannot serve now is not in its menu)
    // (the GIS viewer's explorer — ui/gis-panel.ts —: the free camera's; with a craft flying, not offered)
    topBar.add({
      id: "btn-gis",
      label: t("GIS viewer — WMS, WMTS, XYZ and KML layers over the Earth (the free camera without a craft)"),
      icon: TB_ICONS.gis,
      run: () => {
        const why = gisOpenWhy();
        if (why) panel.toast(why);
        else gisPanel.toggle();
      },
      modes: ["free"],
      prio: 2,
      menu: "world",
      available: () => !gisOpenWhy(),
      testid: "btn-gis",
    });
    // (V1: « GIS data » — the project's layers drawn with a craft too —, in every mode; lit when on)
    topBar.add({
      id: "btn-gis-flight",
      label: t("GIS data: the GIS project's layers drawn in flight too (each layer's ✈ chooses)"),
      icon: TB_ICONS.gis,
      run: () => {
        setGisFlight(!settings.gisFlight);
        panel.toast(settings.gisFlight ? t("GIS data shown in flight") : t("GIS data hidden in flight"));
      },
      modes: ["ship"],
      prio: 2,
      menu: "world",
      testid: "topbar-gis-flight",
    });
    syncGisFlightBtn();
    topBar.add({
      id: "btn-atlas",
      label: t("Atlas: the Earth, the Moon and Mars — destinations, addresses; go there"),
      icon: TB_ICONS.atlas,
      key: "F8",
      run: () => atlas.open(),
      modes: ["ship", "foot", "free"],
      prio: 1,
      menu: "world",
      testid: "topbar-atlas",
    });
    topBar.add({
      id: "btn-tripod",
      label: t("Tripod: the camera set down on the ground — on foot, where you stand, looking the same way"),
      icon: TB_ICONS.tripod,
      key: "⇧T",
      run: () => keyActions.standOn(new KeyboardEvent("keydown")),
      modes: ["foot", "free"],
      prio: 3,
      menu: "image",
      testid: "topbar-tripod",
    });
    topBar.add({
      id: "btn-skyevents",
      label: t("The sky's events from here: trails, analemma, the Moon, the ISS, eclipses — go there, live it, render it"),
      icon: TB_ICONS.skyEvents,
      key: "⇧F8",
      run: () => void skyEventsToggle(),
      modes: ["foot", "free"],
      prio: 3,
      menu: "world",
      // (only where one stands on the Earth — walking, the tripod, the free camera over the ground —, or to close it)
      available: () => skyEvents.isOpen || skyEvents.canOpen(),
      testid: "topbar-skyevents",
    });
    topBar.add({
      id: "btn-observe",
      label: t("The observatory: what to see from here and when — the telescope taken to it"),
      icon: TB_ICONS.observe,
      key: "⇧F7",
      run: () => openObserve(),
      modes: ["foot", "free", "photo"],
      prio: 3,
      menu: "image",
      testid: "topbar-observe",
    });
    topBar.add({
      id: "btn-multiexposure",
      label: t("Multiple exposure from this view: an analemma, star trails, the Moon's way, an eclipse, the ISS — framed as you framed it"),
      icon: TB_ICONS.multiExposure,
      run: () => openMultiExposure(),
      modes: ["foot", "free", "photo"],
      prio: 3,
      menu: "image",
      testid: "topbar-multiexposure",
    });
    topBar.add({
      id: "btn-place",
      label: t("Place: in orbit, on a ground, on foot, beside a body"),
      icon: TB_ICONS.place,
      run: () => placePanel.open(),
      modes: ["ship", "foot", "free"],
      prio: 2,
      menu: "world",
      testid: "hud-place",
    });
    topBar.add({
      id: "btn-scenes",
      label: t("Scenes"),
      tip: t("Scenes — every black hole, the wormhole, Gargantua and the game's missions"),
      button: btn("btn-scenes"),
      modes: ["ship", "foot", "free"],
      prio: 4,
      menu: "world",
    });
    topBar.add({
      id: "btn-weather",
      label: t("The weather"),
      icon: TB_ICONS.weather,
      run: () => weatherPanel.open(),
      modes: ["ship", "foot", "free"],
      prio: 6,
      menu: "world",
      testid: "hud-weather",
    });
    topBar.add({
      id: "btn-eclipses",
      label: t("Eclipses"),
      icon: TB_ICONS.eclipse,
      run: () => eclipses.open(),
      modes: ["ship", "foot", "free"],
      prio: 6,
      menu: "world",
      testid: "hud-eclipses",
    });
    topBar.add({
      id: "btn-sky",
      label: t("Sky chart"),
      tip: t("Sky chart — constellations, star names, equatorial & horizontal grids (U: grids)"),
      button: btn("btn-sky"),
      key: "N",
      modes: ["ship", "foot", "free"],
      prio: 5,
      menu: "world",
    });
    topBar.add({
      id: "btn-music",
      label: t("Music"),
      tip: t("Music — the themes, listen, the mode, the mixer, which theme when"),
      button: btn("btn-music"),
      prio: 3,
      secondary: true,
    });
    topBar.add({
      id: "btn-mixer",
      label: t("Sound and alarms"),
      tip: t("Sound — each channel's volume, mute and solo; the alarms, what they mean"),
      icon: TB_ICONS.mixer,
      run: () => soundPanel.toggle(),
      prio: 3,
      secondary: true,
      testid: "topbar-mixer",
    });
    topBar.add({
      id: "btn-sound",
      label: t("Sound on / off"),
      icon: TB_ICONS.sound,
      run: () => toggleSound(),
      prio: 0,
      // (a phone upright: into ⋯ — its own buttons set the volume; Sam's M8, MH5)
      narrowPrio: 1,
      testid: "topbar-sound",
    });
    // (Sam's M7, PLAN-MENU-HAUT MH2: the interface hidden from the bar, always reachable — in Image ▾ — and by ⇧H, which
    //  flies nothing; H stays a flight key while a craft flies)
    topBar.add({
      id: "btn-hide",
      label: t("Hide the interface (⇧H brings it back)"),
      icon: TB_ICONS.hideUi,
      key: "⇧H",
      run: () => toggleUi(),
      prio: 9,
      menu: "image",
      testid: "topbar-hide-ui",
    });
    topBar.add({
      id: "btn-capture",
      label: t("Capture: this view rendered offline, saved as a PNG once converged"),
      icon: TB_ICONS.capture,
      run: () => {
        const why = renderDialog.capture();
        if (why) panel.toast(why);
      },
      prio: 3,
      menu: "image",
      testid: "topbar-capture",
    });
    topBar.add({
      id: "btn-render",
      label: t("Offline render: a picture or a video"),
      icon: TB_ICONS.render,
      run: () => renderDialog.toggle(),
      prio: 5,
      menu: "image",
    });
    topBar.add({
      id: "btn-info",
      label: t("Details and physical readouts"),
      icon: TB_ICONS.info,
      key: "I",
      run: () => actions["hud-toggle"]!(),
      modes: ["ship", "foot", "free"],
      prio: 8,
      secondary: true,
    });
    // (Sam's M2: Settings · Help at the bar's end, always there)
    topBar.add({ id: "btn-help", label: t("Keyboard & mouse"), button: btn("btn-help"), key: "?", prio: 0, narrowPrio: 1 });
    topBar.add({
      id: "btn-settings",
      label: t("Settings"),
      icon: TB_ICONS.settings,
      run: () => (playerSettings.isOpen ? playerSettings.close() : playerSettings.open()),
      prio: 0,
      testid: "topbar-settings",
    });
    if (DEV_TOOLS)
      topBar.add({
        id: "btn-tools",
        label: t("Game tools"),
        icon: TB_ICONS.tools,
        key: "F10",
        run: () => toolsWin.toggle(),
        modes: ["ship", "foot", "free"],
        prio: 9,
        secondary: true,
      });
    topBar.add({
      id: "btn-obc",
      label: t("Linux OBC"),
      icon: TB_ICONS.obc,
      key: "F11",
      run: () => obcConsole.toggle(),
      modes: ["ship", "foot", "free"],
      prio: 6,
      secondary: true,
      testid: "topbar-obc",
    });
    // the ship's least used controls (ui/flighthud.ts): the ⋯ menu takes them when narrow, like the actions
    topBar.overflowable(flightHud.barPieces);
    // (the page's bar, emptied)
    document.getElementById("toolbar")?.remove();
  }
  // multiple exposures (photo/multiexposure.ts, PLAN-CIEL C8–C10): a tripod's series rendered offline and
  // blended — the analemma, an eclipse's phases, the stars' trails; the game put back after
  /**
   * The view as the player framed it on the Earth's ground — a tripod, the free camera, a spectator's — its place
   * and its look on the Earth's own axes, how it is held, its lens: given back as it was after a series or a video
   * (the walker is the save's own). Null: none framed there.
   */
  function viewHold() {
    if (camera.character.active || !framedView()) return null;
    const vc = camera.viewController();
    const w = vc.rigWorld();
    if (!w?.ours) return null;
    const t = vc.viewTime();
    const q = toBodyFixed("earth", w.X, t);
    const dir = (v: Vec3) => sub3(toBodyFixed("earth", lin3(w.X, 1, v, 1e-6), t), q);
    const s = vc.s;
    return {
      spectating: camera.spectating,
      q,
      f: dir(w.fwd),
      u: dir(w.up),
      rotation: s.rotation,
      standH: vc.rig.standH,
      fov: s.fov,
      lookAt: s.lookAt,
      telescope: s.telescope,
      target: s.target,
      // CAM-4: preserve sidereal star tracking and pre-telescope saved FOV across memento round-trips.
      star: vc.rig.star ? ([...vc.rig.star] as Vec3) : null,
      starName: vc.rig.starName,
      starKey: vc.rig.starKey,
      starAng: vc.rig.starAng,
      northUp: vc.rig.northUp,
      siderealMount: vc.rig.siderealMount,
    };
  }
  /** A view held, given back at the scene's clock as restored. */
  function viewBack(h: NonNullable<ReturnType<typeof viewHold>>) {
    if (h.spectating && !camera.spectating) setSpectator(true);
    const vc = camera.viewController();
    const t = vc.viewTime();
    const X = fromBodyFixed("earth", h.q, t);
    const to = (d: Vec3): Vec3 => {
      const v = sub3(fromBodyFixed("earth", lin3(h.q, 1, d, 1), t), X);
      const l = Math.hypot(...v);
      return [v[0] / l, v[1] / l, v[2] / l];
    };
    vc.rig.cut = true;
    vc.rigPlace(true, X, to(h.f), to(h.u), groundVelocity("earth", X, t));
    Object.assign(vc.s, { rotation: h.rotation, fov: h.fov, lookAt: h.lookAt, telescope: h.telescope, target: h.target });
    vc.rig.star = h.star ? ([...h.star] as Vec3) : null;
    vc.rig.starName = h.starName;
    vc.rig.starKey = h.starKey;
    vc.rig.starAng = h.starAng;
    vc.rig.northUp = h.northUp;
    vc.rig.siderealMount = h.siderealMount;
    vc.rig.key = "";
    vc.rig.standH = h.standH;
  }
  /**
   * Q6-ISS ISS4 — the view through a live stream's camera on the station (system/iss-cameras.ts, camera/subjectcam.ts): the one
   * action the Camera panel, TARS (its camera tool's issCamera) and __bh.issCamera take. A camera: the ISS targeted, its mount,
   * line of sight, picture's up and field — its native framing, chosen again after a drag —, the view before it held; "back":
   * that view given back. The scene's clock and the craft's state untouched. Why not, or null.
   */
  let issViewPrev: { hold: ReturnType<typeof viewHold>; target: Settings["target"] } | null = null;
  function issCameraView(id: IssCameraId | "back"): string | null {
    const C = viewCamera();
    if (id === "back") {
      if (C.s.issView === "off") return t("No ISS camera to come back from");
      C.s.issView = settings.issView = "off";
      renderer.issViewNow = null;
      const prev = issViewPrev;
      issViewPrev = null;
      if (prev?.hold) viewBack(prev.hold);
      else if (prev && prev.target !== "iss") C.selectTarget(prev.target);
      C.onCut?.();
      onSettingsChange(["issView", "target"]);
      refreshGui();
      scheduleUrlSave();
      panel.toast(t("Camera: back to the view before the ISS's cameras"));
      return null;
    }
    if (!ISS_CAMERA_IDS.includes(id)) return tf("No ISS camera {0}", id);
    // (the view's camera — the spectator's when a craft is flown —: piloting, the craft's own views)
    if (C.piloting)
      return t("The ISS's cameras are views from the station: leave the ship's view first (F3: the spectator), then choose one");
    // (the view before held where it was on the Earth — a view about the ISS already: none, the station's own view resumed;
    // held, it was left 290 km behind the station flown on)
    if (C.s.issView === "off") issViewPrev = { hold: C.s.target === "iss" ? null : viewHold(), target: C.s.target };
    if (C.s.target !== "iss" && !C.selectTarget("iss", { focus: true })) return t("The ISS is not in this universe");
    if (camera.spectating && camera.spectatorFollow) camera.spectatorFollow = false;
    C.s.issView = settings.issView = id;
    renderer.issViewNow = id;
    // (its native framing: the head straight, the lens its field — subjectcam sets it, gives the one before back)
    C.subject.yaw = C.subject.pitch = 0;
    C.onCut?.();
    onSettingsChange(["issView", "target"]);
    refreshGui();
    scheduleUrlSave();
    panel.toast(tf("Camera: {0} — {1}", issCameraLabel(id), issCameraStatus(id)));
    return null;
  }
  const mxSnapshot = () => ({
    save: tools.snapshot("before the multiple exposure"),
    settings: { ...settings },
    time: sim.time,
    ev: renderer.autoExposureEV,
    view: viewHold(),
  });
  const mxHost: MxHost = {
    settings,
    apply: (p) => {
      presets["Multiple exposure"] = p;
      applyPreset("Multiple exposure");
    },
    settle: async (first = true) => {
      // (the scene's frames drawn, its Earth's maps and tiles in — a minute at most)
      for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(() => r(null)));
      // (the ground too: its finer tiles come in waves, the tripod's height and the hills about it with them —
      // the series on one ground: settled two seconds running at its first frame, then its tiles all in)
      for (let i = 0, calm = 0; i < 600 && calm < (first ? 20 : 3); i++) {
        touch();
        await new Promise((r) => setTimeout(r, 100));
        calm = renderer.earthSettled ? calm + 1 : 0;
      }
      // (the meter's: come to its reading — eased, a totality's twilight ten stops under the day the game was
      // in takes seconds; frames drawn meanwhile: a still view draws none, and the meter reads only what is drawn)
      if (settings.autoExposure)
        for (let i = 0, calm = 0; i < 200 && (i < (first ? 10 : 2) || calm < (first ? 5 : 2)); i++) {
          touch();
          await new Promise((r) => setTimeout(r, 100));
          calm = renderer.meterSettled ? calm + 1 : 0;
        }
    },
    render: async (o) => {
      renderer.startOffline(settings, sim.time, {
        width: o.width,
        height: o.height,
        spp: o.spp,
        tolerance: 0,
        eps: 0.02,
        maxSteps: 6000,
        noiseThreshold: 0,
        minSpp: Math.min(o.spp, 16),
        shutter: 0,
        budgetMs: 80,
      });
      while (!renderer.offlineState?.done) {
        if (renderer.offlineState?.error) throw new Error(renderer.offlineState.error);
        if (!renderer.offlineActive) throw new Error("Render cancelled");
        await new Promise((r) => setTimeout(r, 20));
      }
      const px = await renderer.exportRGBA(settings);
      renderer.cancelOffline();
      return px.data;
    },
    snapshot: mxSnapshot,
    restore: (x) => {
      const b = x as ReturnType<typeof mxSnapshot>;
      tools.load(b.save, { quiet: true });
      Object.assign(settings, b.settings);
      sim.setTime(b.time);
      renderer.autoExposureEV = b.ev;
      camera.sync();
      // (the view as it was framed: its tripod, its look, its lens)
      if (b.view) viewBack(b.view);
      refreshGui();
      touch();
      touchDisplay();
    },
    active: (on) => {
      // (the player's hands off the view, the game's on it: each frame's tripod set and aimed by the rig)
      camera.enabled = !on;
      camera.placedByGame = on;
      if (on) {
        camera.keys.clear();
        camera.codes.clear();
      }
      document.body.classList.toggle("offline", on);
      touch();
    },
  };
  // SOHO's visit (PLAN-SOHO-AAA; soho/visit.ts plays, ui/soho-visit.ts shows): the whole game set aside as the multiple exposure's is,
  // the visit's scene, its clock, its eye — then all given back
  let sohoEntering = false;
  let sohoBefore: ReturnType<typeof mxSnapshot> | null = null;
  /** the free camera left beside a craft flown: its own pose, its way beside the craft */
  let sohoSpectator: { s: Settings; follow: boolean; off: Vec3; vel: Vec3 } | null = null;
  const sohoTour = new SohoApi({
    time: () => sim.time,
    orbit: sohoFetch,
    model: () => renderer.soho.prepare((u) => loading.fetch(u, "soho")),
    records: () => sohoRecords((u) => loading.fetch(u, "soho")),
    refused: () =>
      renderer.offlineActive || replay.active || filmStudio?.active
        ? t("Not during a render or a replay")
        : netPanel.net?.room
          ? t("The visit moves the clock: leave the network room first")
          : camera.character.active
            ? t("On foot: go back to the craft or to the free camera first")
            : null,
    enter: () => {
      sohoBefore = mxSnapshot();
      const out = camera.spectator;
      sohoSpectator = out ? { s: { ...out.s }, follow: camera.spectatorFollow, off: [...camera.specOff], vel: [...camera.specVel] } : null;
      sohoEntering = true;
      try {
        // (without a word: the free camera comes back with the game)
        if (camera.spectating) camera.stopSpectator();
        applyPreset(SOHO_SCENE);
      } finally {
        sohoEntering = false;
      }
      camera.scriptedHand = (az, el, zoom) => sohoTour.visit.turn(az, el, zoom);
    },
    leave: () => {
      camera.scriptedHand = null;
      const b = sohoBefore;
      sohoBefore = null;
      if (b) {
        mxHost.restore(b);
        // (the lens glides to its aim: the visit's last field — 2° on the Sun — was still it)
        camera.fovTarget = settings.fov = b.settings.fov;
        // (the free camera beside the craft: out again, where it was)
        const w = sohoSpectator;
        if (w && !camera.spectating) camera.startSpectator();
        if (w && camera.spectator) {
          const to = camera.spectator.s as unknown as Record<string, unknown>;
          for (const k of [...REPLAY_KEYS, "fov", "lookAt", "target"] as const) to[k] = w.s[k];
          camera.spectator.fovTarget = w.s.fov;
          camera.spectatorFollow = w.follow;
          camera.specOff = w.off;
          camera.specVel = w.vel;
          camera.spectator.sync();
          renderer.shipPlace = null;
          renderer.shipFocus = null;
        }
        syncMode();
        syncButtons();
      }
      sohoSpectator = null;
      subtitles.hide();
      renderer.resetTemporal();
    },
    clock: (ms, rate) => {
      tools.setDate(new Date(ms).toISOString());
      // (its launch by a clear night — the photographs, NASA's film —: the map's clouds are not that night's)
      settings.earthClouds = ms < LAUNCH_MS + 120e3 ? 0 : 1;
      settings.timeSpeed = rate / M_SECONDS;
      settings.animate = rate !== 0;
      renderer.resetTemporal();
      touch();
    },
    pace: (rate) => {
      settings.animate = rate !== 0;
      if (rate !== 0) settings.timeSpeed = rate / M_SECONDS;
      touch();
    },
    eye: (f) => {
      camera.scriptedEye = f;
      sohoTrack.pinned = f !== null;
      touch();
    },
    look: (l) => {
      renderer.sohoLook = l;
    },
    expose: (ev) => {
      settings.exposure = ev;
    },
    say: (text) => voice.say({ text, speaker: "tars", priority: 2 }),
    hush: () => voice.stop(),
    speaking: () => voice.queue.current !== null,
  });
  const sohoUi = new SohoVisitUi(sohoTour.visit, {
    time: () => sim.time,
    records: () => sohoTour.rec,
    goDate: (ms) => void sohoTour.goDate(ms),
    planetName: (id) => t(solarBody(id)?.name ?? id),
    settings,
  });
  {
    let down: { x: number; y: number } | null = null;
    canvas.addEventListener("pointerdown", (e) => {
      down = e.button === 0 && sohoTour.visit.mode !== "off" ? { x: e.clientX, y: e.clientY } : null;
    });
    canvas.addEventListener("pointerup", (e) => {
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5) sohoUi.click(e.clientX, e.clientY);
      down = null;
    });
  }
  /** What a framing of the player's own leaves out of the image: how many of the subject's places (the Suns, the
   *  phases, the Moons, the station's way), of how many — none asked when the series framed itself. */
  const framedOut = (asked: Framing | undefined, view: Framing, pts: { az: number; alt: number }[], aspect: number) =>
    asked ? { n: outsideView(view, pts, aspect), of: pts.length } : undefined;
  /** An analemma planned (its options as the dialog gives them; the place and the date default to the game's). */
  const planAnalemma = (o: Partial<Omit<Parameters<typeof analemmaPlan>[0], "template">> & { width?: number; height?: number }) => {
    const p = camera.weatherPlace();
    return analemmaPlan({
      lat: o.lat ?? (p?.body === "earth" ? p.lat : 48.86),
      lon: o.lon ?? (p?.body === "earth" ? p.lon : 2.35),
      minutesUtc: o.minutesUtc ?? 12 * 60,
      start: o.start ?? utcOf(sim.time),
      cadence: o.cadence ?? 7,
      count: o.count,
      base: o.base ?? "dusk",
      aspect: (o.width ?? 1200) / (o.height ?? 1600),
      template: mxTemplate(),
      sunEV: o.sunEV ?? 9,
      view: o.view,
    });
  };
  /** An analemma made (its options as the dialog gives them; the place and the date default to the game's). */
  const runAnalemma = (
    o: Partial<Omit<Parameters<typeof analemmaPlan>[0], "template">> & { width?: number; height?: number; spp?: number; mask?: boolean },
    progress: (p: { done: number; total: number; label: string }) => void = () => {},
    signal = { stop: false },
  ) => {
    const width = o.width ?? 1200,
      height = o.height ?? 1600;
    const plan = planAnalemma(o);
    const marks = analemmaMarks(plan.suns, plan.view, width, height);
    const outside = framedOut(
      o.view,
      plan.view,
      plan.suns.filter((x) => x.alt > -1),
      width / height,
    );
    const frames = o.mask === false ? plan.frames : placeFrames(plan.frames, marks, 2);
    return runExposures(mxHost, frames, { width, height, spp: o.spp ?? 2, baseSpp: 32 }, progress, signal).then((r) => ({
      ...r,
      view: plan.view,
      marks,
      outside,
    }));
  };
  /** An eclipse's sequence planned (PLAN-CIEL C9): the nearest solar or lunar eclipse to a date, from a place. */
  type EclipseRun = Partial<Omit<EclipseSeqOptions, "template" | "aspect">> & {
    width?: number;
    height?: number;
    spp?: number;
    sky?: "game" | "clear";
    /** false: each frame laid whole (its sky too), not its disc alone */
    mask?: boolean;
    insets?: boolean;
    /** the tripod's sky (default), the phases in a row, the Moons about the Earth's shadow, a transit's way */
    layout?: "sky" | "strip" | "shadow" | "transit";
    planet?: "mercury" | "venus";
  };
  const planEclipse = (o: EclipseRun) => {
    const p = camera.weatherPlace();
    const width = o.width ?? 1920,
      height = o.height ?? 1080;
    const kind = o.kind ?? "solar";
    return eclipsePlan({
      kind,
      date: o.date ?? utcOf(sim.time),
      lat: o.lat ?? (p?.body === "earth" ? p.lat : 48.86),
      lon: o.lon ?? (p?.body === "earth" ? p.lon : 2.35),
      before: o.before ?? 5,
      after: o.after ?? 5,
      base: o.base ?? "central",
      framing: o.framing ?? "landscape",
      aspect: width / height,
      template: mxTemplate(o.sky ?? "clear"),
      phaseEV: o.phaseEV ?? (kind === "solar" ? MX_EV.sun : MX_EV.moon),
      centralComp: o.centralComp ?? MX_EV.central,
      insets: o.insets,
      view: o.view,
    });
  };
  /** An eclipse's sequence made. */
  const runEclipse = (
    o: EclipseRun,
    progress: (p: { done: number; total: number; label: string }) => void = () => {},
    signal = { stop: false },
  ) => {
    const width = o.width ?? 1920,
      height = o.height ?? 1080;
    if (o.layout && o.layout !== "sky") {
      const p = camera.weatherPlace();
      const kind = o.layout === "transit" ? "transit" : (o.kind ?? "solar");
      // (a transit's planet unnamed: the one whose transit is nearer the date)
      const date = o.date ?? utcOf(sim.time);
      const gap = (pl: "mercury" | "venus") =>
        Math.min(...transits(pl, date - 400 * 864e5, date + 400 * 864e5).map((x) => Math.abs(x.t - date)));
      const planet = o.planet ?? (kind === "transit" ? (gap("mercury") <= gap("venus") ? "mercury" : "venus") : undefined);
      const lay = eclipseLayout({
        kind,
        layout: o.layout,
        planet,
        date,
        lat: o.lat ?? (p?.body === "earth" ? p.lat : 48.86),
        lon: o.lon ?? (p?.body === "earth" ? p.lon : 2.35),
        before: o.before ?? 5,
        after: o.after ?? 5,
        aspect: width / height,
        width,
        height,
        template: mxTemplate("clear"),
        phaseEV: o.phaseEV ?? (kind === "lunar" ? MX_EV.moon : MX_EV.sun),
        centralComp: o.centralComp ?? MX_EV.central,
      });
      if (!lay)
        return Promise.reject(
          new Error(kind === "transit" ? "No transit near that date" : "No such eclipse seen from there near that date"),
        );
      return runExposures(mxHost, lay.frames, { width, height, spp: o.spp ?? 4 }, progress, signal).then((r) => ({
        ...r,
        // (a row's discs where they were laid, those behind the hills left out)
        marks: lay.marks.map((m) => {
          const p = r.placed.find((q) => q.ms === m.ms);
          return p ? { ...m, x: p.x, y: p.y } : m;
        }),
        guides: lay.guides,
        eclipse: lay.eclipse,
      }));
    }
    const plan = planEclipse(o);
    if (!plan)
      return Promise.reject(
        new Error((o.kind ?? "solar") === "solar" ? "No solar eclipse seen from there near that date" : "No lunar eclipse near that date"),
      );
    const marks = skyMarks(plan.moments, plan.view, width, height).map(({ of, ...m }) => ({
      ...m,
      hidden: of.hidden,
      central: of.central,
    }));
    const frames = o.mask === false ? plan.frames : placeFrames(plan.frames, marks);
    const outside = framedOut(o.view, plan.view, plan.moments, width / height);
    return runExposures(mxHost, frames, { width, height, spp: o.spp ?? 4, baseSpp: 32 }, progress, signal).then((r) => ({
      ...r,
      view: plan.view,
      eclipse: plan.eclipse,
      marks,
      outside,
    }));
  };
  /** The star trails made (PLAN-CIEL C10): hours of a night's frames from the tripod. */
  const runTrails = (
    o: Partial<Omit<TrailsOptions, "template" | "aspect">> & { width?: number; height?: number; spp?: number; sky?: "game" | "clear" },
    progress: (p: { done: number; total: number; label: string }) => void = () => {},
    signal = { stop: false },
  ) => {
    const p = camera.weatherPlace();
    const width = o.width ?? 1920,
      height = o.height ?? 1080;
    const plan = trailsPlan({
      lat: o.lat ?? (p?.body === "earth" ? p.lat : 48.86),
      lon: o.lon ?? (p?.body === "earth" ? p.lon : 2.35),
      date: o.date ?? utcOf(sim.time),
      hours: o.hours ?? 3,
      count: o.count ?? 240,
      toward: o.toward ?? "pole",
      fov: o.fov ?? 70,
      aspect: width / height,
      template: mxTemplate(o.sky ?? "clear"),
      comp: o.comp ?? -1.5,
      comet: o.comet ?? false,
      view: o.view,
    });
    if (!plan) return Promise.reject(new Error("No dark night there then (the Sun never goes 12° under the horizon)"));
    return runExposures(mxHost, plan.frames, { width, height, spp: o.spp ?? 2 }, progress, signal).then((r) => ({
      ...r,
      view: plan.view,
      span: { from: plan.from, to: plan.to },
    }));
  };
  /** The Moon's way made (PLAN-CIEL C10): over a night, at the same time each day, each lunar day. */
  const runMoonPath = (
    o: Partial<Omit<MoonPathOptions, "template" | "aspect">> & { width?: number; height?: number; spp?: number; sky?: "game" | "clear" },
    progress: (p: { done: number; total: number; label: string }) => void = () => {},
    signal = { stop: false },
  ) => {
    const width = o.width ?? 1920,
      height = o.height ?? 1080;
    const plan = planMoonPath(o);
    if (!plan) return Promise.reject(new Error("The Moon is not up then"));
    const marks = skyMarks(plan.moments, plan.view, width, height).map(({ of, ...m }) => ({ ...m, hidden: of.lit }));
    const outside = framedOut(o.view, plan.view, plan.moments, width / height);
    return runExposures(mxHost, placeFrames(plan.frames, marks), { width, height, spp: o.spp ?? 4, baseSpp: 32 }, progress, signal).then(
      (r) => ({ ...r, view: plan.view, marks, outside }),
    );
  };
  /** The Moon's way planned. */
  const planMoonPath = (
    o: Partial<Omit<MoonPathOptions, "template" | "aspect">> & { width?: number; height?: number; sky?: "game" | "clear" },
  ) => {
    const p = camera.weatherPlace();
    return moonPathPlan({
      mode: o.mode ?? "night",
      lat: o.lat ?? (p?.body === "earth" ? p.lat : 48.86),
      lon: o.lon ?? (p?.body === "earth" ? p.lon : 2.35),
      date: o.date ?? utcOf(sim.time),
      step: o.step,
      span: o.span,
      days: o.days,
      minutesUtc: o.minutesUtc,
      framing: o.framing ?? "landscape",
      base: o.base ?? ((o.mode ?? "night") === "night" ? "middle" : "none"),
      aspect: (o.width ?? 1920) / (o.height ?? 1080),
      template: mxTemplate(o.sky ?? "clear"),
      comp: o.comp ?? 0,
      view: o.view,
    });
  };
  /** The station's passes seen from a place over days (PLAN-CIEL C10). */
  const issPassesHere = (lat: number, lon: number, from: number, days = 10) => issPasses(lat, lon, from, days);
  /** An ISS pass planned: the pass nearest the date asked (those of the day before to ten days on), its photograph. */
  const planIss = (o: {
    lat?: number;
    lon?: number;
    date?: number;
    framing?: "landscape" | "sky";
    width?: number;
    height?: number;
    sky?: "game" | "clear";
    view?: Framing;
  }) => {
    const p = camera.weatherPlace();
    const lat = o.lat ?? (p?.body === "earth" ? p.lat : 48.86),
      lon = o.lon ?? (p?.body === "earth" ? p.lon : 2.35);
    const at = o.date ?? utcOf(sim.time);
    const passes = issPasses(lat, lon, at - 86400e3, 11);
    if (!passes.length) throw new Error("No ISS pass seen from there in those days");
    const pass = passes.reduce((a, b) => (Math.abs(b.top - at) < Math.abs(a.top - at) ? b : a));
    const plan = issPhotoPlan({
      lat,
      lon,
      pass,
      framing: o.framing ?? "landscape",
      aspect: (o.width ?? 1920) / (o.height ?? 1080),
      template: mxTemplate(o.sky ?? "clear"),
      comp: -2,
      view: o.view,
    });
    return { plan, pass };
  };
  /** An ISS pass photographed: the landscape at its middle, its trail laid over it. */
  const runIss = async (
    o: {
      lat?: number;
      lon?: number;
      date?: number;
      framing?: "landscape" | "sky";
      dashes?: boolean;
      exposure?: number;
      width?: number;
      height?: number;
      spp?: number;
      sky?: "game" | "clear";
      view?: Framing;
    },
    progress: (p: { done: number; total: number; label: string }) => void = () => {},
    signal = { stop: false },
  ) => {
    const width = o.width ?? 1920,
      height = o.height ?? 1080;
    const { plan, pass } = planIss(o);
    const r = await runExposures(mxHost, plan.frames, { width, height, spp: o.spp ?? 4, baseSpp: 32 }, progress, signal);
    drawIssTrail(r.data, width, height, plan.view, plan.track, { dashes: o.dashes, exposure: o.exposure });
    // (its ends and its highest, for the labels)
    const pick = [plan.track[0]!, plan.track.reduce((a, b) => (b.alt > a.alt ? b : a)), plan.track.at(-1)!];
    const marks = skyMarks(pick, plan.view, width, height).map(({ of: _, ...m }) => ({ ...m, r: 3 }));
    const outside = framedOut(o.view, plan.view, plan.track, width / height);
    return { ...r, view: plan.view, marks, pass, outside };
  };
  /** The multiple exposure's dialog — the photo bar, the top bar, the wheel, the pause menu, the sky's events —: taken
   *  "from this view" when one is framed on the Earth's ground. */
  function openMultiExposure(kind?: MxKind) {
    void mxDialog.open(kind ? { kind } : {});
  }
  const mxDialog = new MultiExposureDialog({
    place: () => {
      const p = camera.weatherPlace();
      return p && p.body === "earth" ? { lat: p.lat, lon: p.lon } : null;
    },
    view: () => framedView(),
    // (before a series is run from the player's framing: what of its subject that framing leaves out)
    outside: async (r) => {
      if (!r.view) return null;
      const o = { ...r, base: undefined, sky: r.sky };
      const aspect = r.width / r.height;
      if (r.kind === "analemma") {
        const p = planAnalemma({ ...o, minutesUtc: r.minutesUtc, start: r.start, cadence: r.cadence });
        return (
          framedOut(
            r.view,
            p.view,
            p.suns.filter((x) => x.alt > -1),
            aspect,
          ) ?? null
        );
      }
      if (r.kind === "eclipse") {
        const p = planEclipse({
          kind: r.eclipse === "lunar" ? "lunar" : "solar",
          date: r.date,
          lat: r.lat,
          lon: r.lon,
          before: r.before,
          after: r.after,
          width: r.width,
          height: r.height,
          view: r.view,
        });
        return p ? (framedOut(r.view, p.view, p.moments, aspect) ?? null) : null;
      }
      if (r.kind === "moon") {
        const p = planMoonPath({ ...o, mode: r.mode, base: undefined });
        return p ? (framedOut(r.view, p.view, p.moments, aspect) ?? null) : null;
      }
      if (r.kind === "iss") {
        const { plan: p } = planIss(o);
        return framedOut(r.view, p.view, p.track, aspect) ?? null;
      }
      return null;
    },
    now: () => utcOf(sim.time),
    run: (r, progress, signal) => {
      if (r.kind === "analemma")
        return runAnalemma({ ...r, base: r.base === "central" || r.base === "middle" ? "dusk" : r.base }, progress, signal);
      if (r.kind === "eclipse")
        return runEclipse(
          {
            kind: r.eclipse === "lunar" ? "lunar" : "solar",
            date: r.date,
            lat: r.lat,
            lon: r.lon,
            before: r.before,
            after: r.after,
            framing: r.framing,
            base: r.base === "same" ? "dusk" : r.base === "middle" ? "central" : r.base,
            sky: r.sky,
            layout: r.layout,
            planet: r.planet,
            width: r.width,
            height: r.height,
            spp: r.spp,
            view: r.view,
          },
          progress,
          signal,
        );
      if (r.kind === "trails")
        return runTrails(
          {
            lat: r.lat,
            lon: r.lon,
            date: r.date,
            hours: r.hours,
            count: r.count,
            toward: r.toward,
            fov: r.fov,
            comet: r.comet,
            sky: r.sky,
            width: r.width,
            height: r.height,
            spp: r.spp,
            view: r.view,
          },
          progress,
          signal,
        );
      if (r.kind === "moon")
        return runMoonPath(
          {
            mode: r.mode,
            lat: r.lat,
            lon: r.lon,
            date: r.date,
            step: r.step,
            span: r.span,
            days: r.days,
            minutesUtc: r.minutesUtc,
            framing: r.framing,
            base: r.base === "middle" || r.base === "dusk" || r.base === "none" ? r.base : "middle",
            sky: r.sky,
            width: r.width,
            height: r.height,
            spp: r.spp,
            view: r.view,
          },
          progress,
          signal,
        );
      if (r.kind === "iss")
        return runIss(
          {
            lat: r.lat,
            lon: r.lon,
            date: r.date,
            framing: r.framing,
            dashes: r.dashes,
            exposure: r.exposure,
            sky: r.sky,
            width: r.width,
            height: r.height,
            spp: r.spp,
            view: r.view,
          },
          progress,
          signal,
        );
      return Promise.reject(new Error(`${r.kind}: not yet`));
    },
    issPasses: async (lat, lon, from) => issPasses(lat, lon, from, 10),
    eclipses: async (kind, lat, lon, around) => {
      const YEAR = 365.25 * 86400e3;
      // (the transits: seen from the whole day side, over a century and a half)
      if (kind === "transit") {
        const t = (await plan({
          kind: "eclipses",
          q: { from: around - 30 * YEAR, to: around + 120 * YEAR, kinds: ["transit"], place: null },
        })) as { events: EclipseEvent[] } | { error: string };
        if ("error" in t) throw new Error(t.error);
        return t.events.map((e) => ({ t: (e as { t: number }).t, type: (e as { planet: string }).planet }));
      }
      const r = (await plan({
        kind: "eclipses",
        q: { from: around - 10 * YEAR, to: around + 40 * YEAR, kinds: [kind], place: { lat, lon } },
      })) as { events: EclipseEvent[] } | { error: string };
      if ("error" in r) throw new Error(r.error);
      return r.events
        .filter((e) => e.here?.seen)
        .map((e) => ({ t: (e as { t: number }).t, type: e.here?.type ?? (e as { type: string }).type, magnitude: e.here?.magnitude }));
    },
    download: (b, name) => download(b, name),
  });
  /** The template of a ground view for a multiple exposure (no ship, the Earth's sky). */
  const mxTemplate = (sky: "game" | "clear" = "game"): Preset => ({
    ...presets["Earth: total eclipse over Burgos, 12 Aug 2026"]!,
    earthClouds: sky === "clear" ? 0 : settings.earthClouds,
    weather: sky === "clear" ? "fair" : settings.weather,
    // (the base's glow — the scene has none of its own: undefined, it blackened the image)
    bloom: presets["Earth: total eclipse over Burgos, 12 Aug 2026"]!.bloom ?? settings.bloom,
  });
  /**
   * Taken to see an eclipse (PLAN-CIEL C7): a scene made for it — a solar or a lunar one from the place
   * asked if it is seen there, else from where it is best (the greatest point, the Moon at the zenith), a
   * few minutes before its greatest there, looking at the Sun or the Moon; a transit from where the Sun is
   * high; a moon's phenomenon or another world's eclipse from that world's sky in orbit, when it is there
   * (the light's delay from the Earth taken off).
   */
  function goSeeEclipse(e: EclipseEvent, place: { lat: number; lon: number } | null) {
    const base = presets["Earth: total eclipse over Burgos, 12 Aug 2026"]!;
    const tOfMs = (ms: number) => (ms - EPOCH_DATE) / 1000 / M_SECONDS;
    let preset: Preset;
    if (e.kind === "solar" || e.kind === "lunar") {
      const seen = e.here?.seen && place ? place : null;
      const where = seen ?? bestPlace(e);
      const lunar = e.kind === "lunar";
      const at = lunar ? e.t - 3 * 60e3 : (e.here?.seen ? e.t : e.t) - 2 * 60e3;
      preset = {
        ...base,
        target: lunar ? "moon" : "sun",
        fov: lunar ? 2.5 : 8,
        earthClouds: settings.weather === "real" ? settings.earthClouds : 0,
        time: tOfMs(at),
        pose: { at: [where.lat, where.lon], look: lunar ? "moon" : "sun", off: [0, 0] },
      };
    } else if (e.kind === "transit") {
      preset = { ...base, target: "sun", fov: 1.2, time: tOfMs(e.t), pose: { at: [0, 0], look: "sun", off: [0, 0] } };
    } else {
      const world = e.kind === "phenomenon" ? e.planet : (e as { world: string }).world;
      const t = e.kind === "phenomenon" ? (Number.isFinite(e.start) ? e.start : e.end) + 60e3 : (e as { t: number }).t;
      const delay =
        (Math.hypot(...solarState(world, tOfMs(t)).pos.map((x, i) => x - solarState("earth", tOfMs(t)).pos[i]!)) * M_METRES) / 299792458;
      const R = (solarBody(world)!.radius * M_METRES) / 1000;
      preset = {
        ...presets["Jupiter: from orbit"]!,
        target: world as Target,
        fov: 30,
        time: tOfMs(t - (e.kind === "phenomenon" ? delay * 1000 : 0)),
        pose: { tilt: 20, body: world, altKm: Math.max(R * 4, 2000), phase: 10, look: world },
      };
    }
    presets["Eclipse"] = preset;
    eclipses.hide();
    applyPreset("Eclipse");
    touch();
  }
  // TARS's tools (PLAN-TARS-AGENT A2): the whole game — the closures above, the panels, every key
  tarsTools = gameTools({
    heldRefusal: () => netSession.heldRefusal(),
    settings,
    camera,
    tools,
    flight: () => tarsNow(),
    phase: () => phaseWatch.current,
    alerts: () => alarms.alerts,
    log: () => gameLog.events,
    report: () => lastReport,
    mission: () => ({
      active: mission.active,
      phase: mission.active ? String(mission.phase) : null,
      caption: mission.active ? mission.captionText.filter(Boolean).join(" — ") : null,
    }),
    scenes: () => Object.keys(presets),
    pilotAuto,
    pilotHold,
    autoWhy: (a) => flightHud.autoWhy(a),
    setGear,
    setFlaps,
    toggleAssist,
    releaseControls,
    setWarp,
    realTimeSpeed: () => realTimeSpeed(settings),
    playPause,
    setMount,
    issCameraView,
    setSpectator,
    setView: (v) => setView(v),
    cinematic: (c) => {
      const vc = camera.viewController();
      return c === null ? vc.setCinematic(null) : vc.cinematic !== c && cinematic(c);
    },
    lookAt: (on) => camera.viewSettings().lookAt !== on && toggleLookAt(),
    telescope: (on) => camera.viewSettings().telescope !== on && toggleTelescope(),
    goTo,
    standOn,
    replay: (what, shot) => {
      if (what === "close") return replay.close(), null;
      if (what === "video")
        return replay.active || !replayOpen(false) ? replay.video(false) : t("Nothing to replay yet: fly a little first");
      const why = replay.active && what === "open" ? null : replayOpen(what === "trailer");
      if (!why && shot) replay.setMode(shot as "auto");
      return why;
    },
    skyGoTo: (kind, i) => void skyGoTo(kind, i),
    map: (on, tab) => {
      if (flightHud.mapView !== on) flightHud.toggleMapView();
      if (on && tab) flightHud.setMapTab(tab);
    },
    chart: (o) => flightHud.tacMap.apply(o),
    walkTo: (p) => {
      if (!camera.character.active) return tr({ fr: "Personne à pied", en: "Nobody on foot" });
      footPlace(p ? "walk" : "forget", p ? fmtLatLon(p.lat, p.lon, 4) : "", p?.lat ?? 0, p?.lon ?? 0);
      return null;
    },
    localMap: {
      state: () => flightHud.ground.localMap.state(),
      zoom: (value) => {
        if (!flightHud.ground.localPlace()) throw new Error("The local map requires an explorer or a landed craft");
        flightHud.drawLocalMap();
        return flightHud.ground.localMap.setZoom(value);
      },
    },
    hudDensity: (n) => flightHud.setDensity(n),
    open: (p) => {
      const open: Record<typeof p, () => void> = {
        settings: () => panel.toggle(true),
        place: () => placePanel.open(),
        time: () => timePanel.open(),
        weather: () => weatherPanel.open(),
        eclipses: () => eclipses.open(),
        scenes: () => scenes.open(),
        photo: () => void setGameMode("photo"),
        controls: () => controlsScreen.open(),
        help: () => actions["btn-help"]!(),
        pause: () => keyActions.pause(new KeyboardEvent("keydown")),
        planner: () => openMissions(),
        sky: () => actions["btn-sky"]!(),
        camera: () => actions["btn-camera"]!(),
        music: () => musicPanel.toggle(true),
        sound: () => soundPanel.toggle(true),
        render: () => renderDialog.toggle(true),
        atlas: () => atlas.open(),
        skyevents: () => void skyEvents.open(),
        observe: () => openObserve(),
        multiexposure: () => openMultiExposure(),
        flighthub: () => flightHub.open(),
        route: () => routePanel.open(),
        challenges: () => challengePanel.open(),
        title: () => titleScreen?.open(),
        pads: () => padsScreen.open(() => playerSettings.reopen("controls")),
        missioneditor: () => missionEditor.open(),
        missions: () => uiRegistry.open("mission-select", undefined, "tars"),
        gis: () => gisPanel.show(),
        gametools: () => toolsWin.toggle(true),
        wheel: () => wheel.open(wheelItems(), { fr: "Actions", en: "Actions" }),
        hud: () => actions["btn-info"]!(),
        obc: () => obcConsole.open(),
        loads: () => loadsDebug().toggle(true),
        tars: () => tarsPanel.show(),
        fleet: () => fleetPanel.open(),
        spacemissions: () => spaceMissionPanel(spaceMissionHost),
        spacechallenges: () =>
          spaceChallengePanel(
            (id) => panel.toast(spaceChallengePlace(id)),
            netPanel.net?.room ? (id) => panel.toast(netSession.proposeChallenge(id)) : undefined,
          ),
        school: () => flightSchool(instrHost),
        views: () => openViews(viewsHost),
        net: () => netPanel.open(),
      };
      open[p]();
    },
    close: () => void closeTop(),
    changed: (keys) => {
      onSettingsChange(keys);
      refreshGui();
    },
    setSettings: (values) => {
      panel.setValues(values);
      refreshGui();
    },
    // (the room by its panel's own actions, the offline zones by the Offline tab's — TA-17)
    net: netPanel,
    zones: () => pwa.zones ?? null,
    machineSheet,
    // (the Kerr Bench: its screen's and __bh.bench's own actions — the page opened as the title's ⋯ opens it)
    kerrBench: {
      last: () => bench.lastReport,
      open: () => {
        location.hash = "bench";
        location.reload();
      },
      get local() {
        return localProfile;
      },
    },
    loads: loadsAction,
    scanner: scannerApi,
    lighthouses: lighthouseApi,
    pupitre: pupitreApi(pupitre),
    soho: sohoTour,
    loadsDebug: {
      cards: () => debugCards(loadsDebugSources()),
      trace: () => traceDigest(loadTrace, gpuMemoryNow()),
      setPaused: (p) => loadsDebug().setPaused(p),
      clear: () => loadsDebug().clear(),
    },
    pcd: () => jetPcd,
    key: (a, arg) => keyActions[a]?.(new KeyboardEvent("keydown"), arg),
    applyScene: (name) => panel.applyScene(name),
    screenshot: () => savePNG(),
    say: (text) => voice.say({ text, speaker: "tars", priority: 2 }),
    memory: tarsMemory,
    now: () => performance.now(),
    dayClouds: () => renderer.dayCloudsOf,
    mirageGuess: () => renderer.mirageGuess,
    mode: { get: () => gameMode(), set: (m) => setGameMode(m), hideBar: (on) => topBar.hide(on) },
    video: {
      start: (o) => {
        if (!(SHOT_IDS as readonly string[]).includes(o.shot)) return `no shot "${o.shot}" — ${SHOT_IDS.join(", ")}`;
        return renderDialog.startVideo({ ...o, shot: o.shot as Shot });
      },
      state: () => renderDialog.videoState(),
      stop: () => renderDialog.stopVideo(),
      shots: () => renderDialog.shots(),
    },
    skyEvents: {
      list: async () =>
        (await skyEvents.events())?.map((e) => ({
          id: e.id,
          title: e.title,
          when: e.when ? new Date(e.when).toISOString() : null,
          detail: e.detail,
          look: {
            azDeg: Math.round(e.view.az),
            altDeg: Math.round(e.view.alt),
            fovDeg: +e.view.fov.toFixed(1),
            lensMm: Math.round(lensMm(e.view.fov)),
          },
          render: !!e.render,
          ...(e.highlight && e.id.startsWith("iss-") ? { transit: true } : {}),
        })) ?? null,
      take: (id, way) => skyEvents.take(id, way),
      open: () => skyEvents.open(),
      stopLive: () => {
        if (!liveCapture.running) return "no live capture running";
        liveCapture.close();
        return null;
      },
    },
    gis: gisHandle,
    drone: droneHandle,
    heli: heliHandle,
    telescopeApi: telescopeHandle,
    atlas: {
      search: async (q, body) => {
        const out: { name: string; body: string; lat: number; lon: number; kind: string; detail?: string }[] = [];
        const c = parseCoords(q);
        if (c) out.push({ name: q, body: body ?? "earth", ...c, kind: "coordinates" });
        for (const p of searchPois(q, POIS, body))
          out.push({ name: p.name[lang], body: p.body, lat: p.lat, lon: p.lon, kind: p.kind, detail: p.about[lang] });
        for (const x of SITES)
          if ((!body || x.body === body) && x.name.toLowerCase().includes(q.toLowerCase()))
            out.push({ name: x.name, body: x.body, lat: x.lat, lon: x.lon, kind: "site" });
        // (an airfield of the world by its code — PLAN-RADAR-AAA RD13)
        if ((!body || body === "earth") && !c && /^[A-Za-z0-9-]{3,7}$/.test(q.trim())) {
          const f = await fieldByCode(q).catch(() => null);
          if (f)
            out.unshift({
              name: `${f.name} (${f.icao || f.ident})`,
              body: "earth",
              lat: f.lat,
              lon: f.lon,
              kind: "airfield",
              detail: f.city,
            });
        }
        if ((!body || body === "earth") && !c && out.length < 3)
          for (const g of await geocode(q, { lang, fallback: true }).catch(() => []))
            out.push({ name: g.name, body: "earth", lat: g.lat, lon: g.lon, kind: g.kind || "address", detail: g.detail });
        return out;
      },
      go: (to, p) => atlasGo(to, { ...p }),
      open: (o) => atlas.open(o),
    },
    capture: {
      start: (o) => renderDialog.capture(o),
      state: () => {
        const r = renderDialog.state();
        const st = renderer.offlineActive ? lastOffline : null;
        return { ...r, active: renderer.offlineActive, progress: st ? st.progress : null, done: !!st?.done };
      },
      stop: () => renderDialog.stop(),
      save: (k) => renderDialog.save(k),
    },
    utcNow: () => utcOf(sim.time),
    multiExposure: (r) => mxDialog.open({ kind: r.kind, run: r }),
    // (the space school's lessons with them, the spacecraft's missions and challenges with the missions — game/exercises.ts)
    lessons: withSpaceLessons(spaceLessonPlace, {
      list: () => LESSONS.map((L) => ({ id: L.id, title: t(L.title) })),
      demo: (id) => {
        if (!LESSONS.some((L) => L.id === id)) throw new Error(`no lesson "${id}" — lesson list`);
        return lessonPlace(id as LessonId, true);
      },
      tryIt: (id) => {
        if (!LESSONS.some((L) => L.id === id)) throw new Error(`no lesson "${id}" — lesson list`);
        return lessonPlace(id as LessonId, false);
      },
      guided: (id) => {
        if (!LESSONS.some((L) => L.id === id)) throw new Error(`no lesson "${id}" — lesson list`);
        return lessonPlace(id as LessonId, "guided");
      },
      open: () => flightSchool(instrHost),
    }),
    missions: withSpaceMissions(spaceExercises, {
      list: () => [
        ...AIR_MISSIONS.map((d) => ({ id: d.id, title: d.make().title, mine: false })),
        ...myMissions().map((m) => ({ id: m.id, title: m.title, mine: true })),
        // (the views of exception — S2 —: their challenge in their title)
        ...EXCEPTIONAL_VIEWS.map((v) => ({ id: v.id, title: `${v.title} — ${v.challenge}`, mine: false })),
      ],
      spec: (id) => missionSpec(id),
      fly: (x) => (typeof x === "string" && EXCEPTIONAL_VIEWS.some((v) => v.id === x) ? viewsHost.fly(x) : airMissions.fly(x)),
      state: () => airMissions.state(),
      abort: () => camera.missionAbort(),
      map: () => missionMap.open(),
      edit: (spec) => missionEditor.open(spec),
      keep: (spec) => keepMission(spec),
      link: (spec) => missionLink(spec),
    }),
    f35: {
      fields: () => flightFields(),
      prepare: (o) => {
        const start = o.start as (typeof FLIGHT_STARTS)[number] | undefined;
        const hour = o.hour as (typeof FLIGHT_HOURS)[number] | undefined;
        const weather = o.weather as (typeof FLIGHT_WEATHER)[number] | undefined;
        if (start && !FLIGHT_STARTS.includes(start)) throw new Error(`start: ${FLIGHT_STARTS.join(", ")}`);
        if (hour && !FLIGHT_HOURS.includes(hour)) throw new Error(`hour: ${FLIGHT_HOURS.join(", ")}`);
        if (weather && !FLIGHT_WEATHER.includes(weather)) throw new Error(`weather: ${FLIGHT_WEATHER.join(", ")}`);
        const note = placeShip(() => prepareFlight(hubHost, { field: o.field, start, hour, weather, fuel: o.fuel, dest: o.dest }));
        return note;
      },
      challenges: () => {
        const B = challengeBests();
        return CHALLENGES.map((d) => ({
          id: d.id,
          title: tr(d.title),
          kind: d.kind,
          par: d.par,
          best: B[d.id] ? { score: B[d.id]!.score, medal: B[d.id]!.medal ?? null } : null,
        }));
      },
      fights: () => SCENARIOS.map((d) => ({ id: d.id, title: tr(d.title) })),
      fly: (id) => {
        const c = CHALLENGES.find((d) => d.id === id);
        const f = SCENARIOS.find((d) => d.id === id);
        if (!c && !f) throw new Error(`no challenge or fight "${id}" — f35 challenges lists them`);
        return placeShip(() => {
          if (c) flyChallenge(challengeHost, c);
          else flyFight(challengeHost, f!);
          return `${tr((c ?? f)!.title)}: started`;
        });
      },
      figures: () => {
        const B = aeroBests();
        return FIGURE_ORDER.map((id) => {
          const F = FIGURES[id];
          return { id, name: t(F.name), brief: t(F.brief), entry: F.entry, best: B[id] ?? null };
        });
      },
      figure: (id, mode) => {
        if (id !== "box" && !FIGURE_ORDER.includes(id as FigureId)) throw new Error(`no figure "${id}" — f35 figures lists them`);
        return placeShip(() => {
          flyFigure(challengeHost, id as FigureId | "box", mode === "watch" ? "demo" : "judge");
          return id === "box"
            ? "the aerobatic box: armed — five figures"
            : `${t(FIGURES[id as FigureId].name)}: ${mode === "watch" ? "flown by the autopilot" : "armed for the player"}`;
        });
      },
      abort: () => {
        if (camera.aero) {
          camera.aeroStop();
          return "the figure given up";
        }
        if (camera.combat) {
          camera.combatEnd();
          return "the fight given up";
        }
        if (camera.chal) {
          camera.challengeAbort();
          return "the challenge given up";
        }
        return "none running";
      },
    },
    sound: soundConsole,
    music: {
      state: () => ({ ...music.state(), intensitySet: music.prefs.intensity, mix: music.prefs.mix, muted: music.prefs.muted }),
      themes: () => MUSIC_THEMES.map((x) => ({ id: x.id, name: x.name })),
      set: (o) => {
        const P = music.prefs;
        const said: string[] = [];
        if (o.mode) {
          if (!["moments", "adaptive", "playlist"].includes(o.mode)) throw new Error("mode: moments, adaptive, playlist");
          P.mode = o.mode as typeof P.mode;
          said.push(`mode ${o.mode}`);
        }
        if (o.listen !== undefined) {
          if (o.listen && !MUSIC_THEMES.some((x) => x.id === o.listen)) throw new Error(`no theme "${o.listen}" — music themes lists them`);
          music.listen(o.listen);
          said.push(o.listen ? `listening to ${o.listen}` : "the game's choice");
        }
        if (o.intensity !== undefined) {
          P.intensity = o.intensity;
          said.push(o.intensity === null ? "intensity: the flight's" : `intensity ${o.intensity}`);
        }
        if (o.layer) {
          if (o.layer !== "master" && !(MUSIC_LAYERS as string[]).includes(o.layer))
            throw new Error(`layer: master, ${MUSIC_LAYERS.join(", ")}`);
          if (o.level !== undefined) (P.mix as unknown as Record<string, number>)[o.layer] = o.level;
          if (o.mute !== undefined && o.layer !== "master")
            P.muted = o.mute ? [...new Set([...P.muted, o.layer as MusicLayer])] : P.muted.filter((l) => l !== o.layer);
          said.push(`${o.layer}${o.level !== undefined ? ` ${o.level}` : ""}${o.mute !== undefined ? (o.mute ? " muted" : " heard") : ""}`);
        }
        music.save();
        if (!settings.music) {
          settings.music = true;
          onSettingsChange(["music"]);
        }
        return said.join(", ") || "nothing changed";
      },
    },
    framedView: () => framedView(),
    observe: {
      when: (q, o) => {
        const it = findObservable(q);
        if (!it) return `nothing called "${q}" to look at — a planet, a moon, a star, the ISS, the wormhole`;
        const p = skyPlace();
        if (!p) return "not on the Earth's ground: walk, set the tripod, or take the free camera near the ground first";
        const from = o.from ?? utcOf(sim.time);
        const days = o.days ?? (it.o.kind === "iss" ? 10 : 14);
        return { name: it.name, now: spotOf(it.o, p.lat, p.lon, utcOf(sim.time)), windows: seenWindows(it.o, p.lat, p.lon, from, days) };
      },
      look: (q, at) => {
        const it = findObservable(q);
        if (!it) return `nothing called "${q}" to look at`;
        if (at !== "best") return observeAt(it.o, at);
        const p = skyPlace();
        if (!p) return "not on the Earth's ground";
        const w = nextSeen(it.o, p.lat, p.lon, utcOf(sim.time), 60);
        return w ? observeAt(it.o, w.best) : `${it.name} is not seen from here for two months`;
      },
      open: (q) => openObserve(q ?? ""),
    },
    issPasses: (lat, lon, from, days) => issPasses(lat, lon, from, days),
    seeEclipse: async (kind, t, place) => {
      const r = await plan<{ events: EclipseEvent[] } | { error: string }>({
        kind: "eclipses",
        q: { from: t - 3 * 86400e3, to: t + 3 * 86400e3, kinds: [kind], place },
      });
      const e = "error" in r ? undefined : r.events[0];
      if (!e) return null;
      goSeeEclipse(e, place);
      return e.id;
    },
    display: tarsDisplay,
    screen: (name, slot = 0) => {
      if (name === "crew_console") {
        if (!settings.netMenu) return t("The network's menu is off (Settings › Network)");
        return netPanel.showCrew() ?? "Join or create a room to share the crew console.";
      }
      const map = (tab?: "orbit" | "globe" | "map" | "tac") => {
        if (!flightHud.mapView) flightHud.toggleMapView();
        if (tab) flightHud.setMapTab(tab);
      };
      if (name === "character") {
        characterHud.show();
        return "character HUD";
      }
      if (name.startsWith("map_")) {
        map(name === "map_3d" ? "orbit" : name === "map_globe" ? "globe" : name === "map_tactical" ? "tac" : "map");
        return `map: ${name.slice(4)}`;
      }
      const pages: Partial<Record<string, import("./ui/tablet").TabletPage>> = {
        telemetry: "telemetry",
        approach_chart: "charts",
        flight_computer: "computer",
        ship: "ship",
        log: "log",
      };
      const page = pages[name];
      if (page) {
        map();
        flightHud.showTablet();
        tablet.setPage(page);
        if (page === "computer") flightComputer.show(true);
        return `tablet: ${page}`;
      }
      if (name === "eclipses") {
        eclipses.open();
        return "the eclipse calculator";
      }
      if (name === "flight_report") {
        if (!lastReport) throw new Error("no flight report yet (a landing or a docking makes one)");
        flightHud.showReport(lastReport);
        return `report: ${lastReport.title} — ${lastReport.letter}`;
      }
      if (name === "obc_console") {
        obcConsole.open();
        return "Linux OBC console opened";
      }
      // (a cockpit display's page: the cockpit view, the page on that display)
      const id = name.slice("cockpit_".length) as import("./ui/cockpitscreens").PageId;
      cockpitScreens.setPage(slot, id);
      settings.cockpitPages = cockpitScreens.pagesSetting();
      if (settings.shipMount !== "cockpit" && settings.shipMount !== "cabin") setMount("cockpit");
      scheduleUrlSave();
      return `cockpit display ${slot}: ${id}`;
    },
    propose: (p) => {
      tarsAgent.pending = p;
      tarsPanel.propose(p, tarsAnswer);
    },
    progress: (text) => tarsPanel.progress(text),
    triggers: tarsTriggers,
    sampler: tarsSampler,
    todos: (items) => tarsPanel.todos(items),
    skills: { save: saveSkill },
    subagents: (tasks, signal) => {
      tarsPanel.clearSubagents();
      tarsPanel.setTab("agents");
      // (a waking's or a program's turn: its sub-agents stop at the hour's ceiling, as its own steps)
      const step: Parameters<typeof runSubagents>[1] = async (m, fns, sig) =>
        tarsAgent.canSpend() ? openRouter.complete(m, fns, { signal: sig }) : null;
      return runSubagents(tasks, step, tarsTools, {
        lang,
        signal,
        context: [{ role: "system", content: `Flight data now: ${JSON.stringify(tarsNow())}` }],
        onUpdate: (u) => tarsPanel.subagent(u),
      });
    },
  });
  // the real weather (realweather.ts, PLAN-METEO W7, PLAN-CIEL C1): with "Real" chosen, at the camera's place and
  // the game's date — the METAR of a runway's station within 60 km when the date is now, else Open-Meteo's model
  // anywhere on the Earth (its forecast, its archive since 1940), out of their reach a plausible draw; checked
  // every 3 s (the requests cached: one per cell and day), redrawn when it changes
  const metarFeed = new MetarFeed();
  const realWeather = new RealWeather(metarFeed);
  const metarTick = () => {
    if (settings.weather !== "real") return;
    // (a state set by a script — the flight lab's, an e2e's — kept: the fog or the storm asked flown as it is)
    if (camera.weatherReal && !realWeather.owns(camera.weatherReal)) return;
    const p = camera.weatherPlace();
    if (!p) return;
    const { state, info } = realWeather.at(p, settings.wind);
    camera.weatherRealInfo = info;
    if (state === camera.weatherReal) return;
    camera.weatherReal = renderer.weatherReal = state;
    touch();
  };
  realWeather.onUpdate = metarTick;
  // (the sky in figures for TARS's telemetry: system/sky-now.ts)
  // (and the horizons' state — H4: the world's maps, the Earth's levels)
  (camera as unknown as { skyInfo: (o?: { layered?: boolean }) => unknown }).skyInfo = (o?: { layered?: boolean }) => {
    // (R1: the real weather's air for the layered model's figures, when the weather is the real one)
    const w = settings.weather === "real" ? renderer.weatherReal : undefined;
    const real = w?.model
      ? airOfModel(w.model)
      : w?.air
        ? {
            ...airOfModel({ T: w.air.T, Td: w.air.Td, p: w.air.qnh, pMsl: w.air.qnh }),
            source: `METAR (QNH, T, dew point): ${w.report?.split(" ")[0] ?? ""}`,
          }
        : undefined;
    const sky = skyNow(settings, sim.time, renderer.refractivity(settings), real, o?.layered !== false);
    return sky ? { ...sky, horizons: renderer.horizonStatus(settings) } : null;
  };
  // (the map's weather layer: the real weather's own — the day's clouds, each station's)
  flightHud.mapWeather = {
    real: () => camera.weatherReal,
    mosaic: () => renderer.dayCloudsMosaic(),
    at: (lat, lon) => {
      const p = camera.weatherPlace();
      return p ? realWeather.modelAt(lat, lon, p.days) : null;
    },
  };
  window.setInterval(metarTick, 3000);
  // the Kerr Bench (bench/runner.ts, kerr-bench/3): the environments of PLAN-REGLAGES-MACHINES §4 placed as the e2e place them, the
  // game played as shipped; __bh.bench, and its screen on …/#bench
  const benchFrame = () =>
    new Promise<void>((res) => {
      // (a hidden page has no animation frame: the bench goes on by the clock — the frames counted as hidden)
      const id = setTimeout(res, 250);
      requestAnimationFrame(() => {
        clearTimeout(id);
        res();
      });
    });
  const bench = new KerrBench({
    settings,
    hasScene: (name) => name in presets,
    preset: (name) => applyPreset(name),
    set: (key, value) => tools.set(key, value),
    setDate: (iso) => void tools.setDate(iso),
    flyAt: (lat, lon, agl, hdg, spd) => void tools.flyAt(lat, lon, agl, hdg, spd),
    refresh: () => {
      refreshGui();
      resize();
      touch();
      touchDisplay();
    },
    touch,
    craft: () => String(fleet.active),
    ourUniverse: () => camera.rigWorld()?.ours ?? true,
    jet: {
      modes: () => camera.jetModes,
      toggle: (what) => camera.jetToggle(what),
      hold: (alt, hdg, spd) => {
        camera.jetModes.alt = alt;
        camera.jetModes.hdg = hdg;
        camera.jetModes.spd = spd;
      },
      throttle: (v) => {
        camera.pilot.throttle = v;
        camera.pilot.engineNow = v;
      },
    },
    geo: () => {
      const g = camera.geoNow();
      return g ? { lat: g.lat, lon: g.lon, alt: g.alt, track: g.track } : null;
    },
    attitude: () => {
      const a = camera.attitudeNow() as { pitch?: number; bank?: number };
      return a.pitch === undefined ? null : { pitch: a.pitch, bank: a.bank ?? 0 };
    },
    viewReset: () => camera.viewReset(),
    kernelsIn: () => {
      const c = renderer.frameCompleteness();
      return c.complete && c.standIns.length === 0 && !renderer.skyWaiting && renderer.sceneFresh;
    },
    compiling: () => {
      const c = renderer.frameCompleteness();
      return [...c.compiling, ...c.standIns.map((s) => `stand-in ${s}`)].join(", ") || "the waiting sky";
    },
    earthSettled: () => renderer.earthSettled,
    frame: benchFrame,
    now: () => performance.now(),
    completedFrames: () => renderer.frameTelemetry.completedFrames,
    gpuDurations: () => renderer.frameTelemetry.durationsMs,
    disturbance: () => (document.hidden ? "hidden" : (session.holder() ?? (renderer.stage0Now ? "stage-0" : null))),
    env: () => envTracker.state.id,
    machine: () => machineNow.state,
    tier: () => ({ level: renderer.tier.level, label: renderer.tier.label }),
    block: () => renderer.realtimeBlockNow,
    budgetMs: () => renderer.frameBudget(settings),
    canvas: () => [canvas.width, canvas.height],
    profiler: (on) => {
      renderer.prof.enabled = on;
    },
    loads: (t0, t1) => {
      const w = loadTrace.window(t0, t1);
      return {
        spans: w.spans,
        stages: loading
          .list()
          .filter((s) => s.startedAt >= t0 && s.startedAt <= t1)
          .map((s) => s.label),
      };
    },
    tilesPending: () => renderer.earthTiles.pending,
    compilingCount: () => renderer.frameCompleteness().compiling.length,
    vramMiB: () => vram(),
    // (the voices being said and the score let go; the settings — bench/runner.ts SILENT — keep the rest silent)
    hush: () => {
      voice.stop();
      music.stop();
      if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    },
    system: () => systemInfo(renderer.adapter),
    firstImageMs: () => (firstFrameAt === null ? null : Math.round(firstFrameAt)),
    bootStages: () =>
      loading
        .list()
        .filter((s) => s.doneAt !== undefined)
        .map((s) => ({ id: s.id, ms: Math.round(s.doneAt! - s.startedAt) })),
    build: () => (appVersion === "dev" ? null : appVersion),
    lost: () => renderer.lost ?? null,
    gpuErrors: () => renderer.gpuErrors,
    caughtErrors: () => caughtErrors(),
  });
  // (the bench's « Apply » and « Remove » — bench/local-action.ts —: one action for its screen, the player's settings, __bh and TARS)
  localProfile = new LocalProfileAction({
    report: () => bench.lastReport,
    fingerprint: () => machineNow.state.fingerprint,
    stored: () => machineNow.localProfile,
    store: (lp) => {
      if (lp) store.setJSON(LOCAL_KEY, lp);
      else store.remove(LOCAL_KEY);
      machineNow.setLocal(lp);
    },
    now: () => new Date(),
  });
  if (benchPage) {
    // (a benchmark's scenes are not the player's flight: nothing autosaved on this page)
    settings.autosave = false;
    const local = localProfile;
    void splash.gone.then(
      () =>
        new BenchScreen(bench, {
          localProfile: local,
          onClose: () => {
            history.replaceState(null, "", location.pathname);
            location.reload();
          },
        }),
    );
  }
  // the air's limits (flightair.ts): the points to resume from — the lost flight's own, its craft's (game/resume-point.ts;
  // audit FX-10: a Ranger's entry was offered to an F-35 flown since, an aircraft had none) —, the craft lost past them
  const resumePoints = new ResumePoints();
  events.on("airEntry", () => resumePoints.onEntry(camera.flightGen, fleet.active));
  camera.onAirborne = (dt, g) => resumePoints.onAir(camera.flightGen, fleet.active, dt, g);
  // (taken once the step is whole — sim.ts afterStep —, not inside the flight's step)
  sim.afterStep = () => resumePoints.settle(camera.flightGen, () => cpuProf.time("resume point", () => tools.snapshot("a moment ago")));
  // (a helicopter lost, set down again — ⇧X, an exercise begun, __bh, TARS —: its screen gone, the time on)
  camera.onCraftBack = () => {
    if (settings.animate && !ownLoss.pending) return;
    ownLoss.drop();
    settings.animate = true;
    onSettingsChange(["animate"]);
  };
  events.on("craftLost", ({ why }) => {
    // (in a room: no pause, no going back in time — the others fly on —: said to them, set down again on the
    // nearest runway a few seconds later)
    const net = netPanel.net;
    if (net?.room) {
      netMatch.log.push(`${net.roomNow().toFixed(1)} lost: ${why}`);
      camera.onPilotMessage?.(why);
      panel.toast(tf("{0} — back on the nearest runway in 4 s", why));
      if (!lossTold) net.event({ kind: "crash", why, with: collidedWith });
      collidedWith = null;
      // (placed again meanwhile — beside another, the Place panel, the atlas —: that place kept, no runway)
      const placed = tools.placings;
      const setDown = () => {
        // (a helicopter, a drone set down again by its pilot — ⇧X, an exercise begun anew —: where they put it)
        const heli = camera.flownHeli();
        if (heli && !heli.lost) return;
        try {
          tools.lineUp();
          camera.airFlight.reset(fleet.active);
        } catch (e) {
          panel.toast(String((e as Error).message ?? e));
        }
      };
      // (another player followed by then: once we are back at our own controls)
      const kind = fleet.active;
      setTimeout(() => {
        if (tools.placings !== placed) return;
        const late = !!netSession.follow;
        ownLoss.owe(kind, () => (late && netMatch.inFight()) || setDown());
      }, 4000);
      return;
    }
    settings.animate = false;
    camera.onPilotMessage?.(why);
    const point = resumePoints.pick(camera.flightGen, fleet.active);
    const actions: CraftLostActions = {
      again: camera.flownHeli()
        ? {
            label: camera.heliTask ? t("Begin the exercise again (⇧X)") : t("Set down again where it took off (⇧X)"),
            go: () => panel.toast(camera.heliSystem("relaunch")),
          }
        : null,
      resume: point
        ? () => {
            tools.load(point.save, { quiet: true });
            camera.airFlight.reset(fleet.active);
            // (kept for the flight it begins: lost again, resumed from it again)
            resumePoints.adopt(point, camera.flightGen);
            settings.animate = true;
            onSettingsChange(["animate"]);
          }
        : null,
      resumeAgo: point?.kind === "recent" ? Math.max(1, Math.round(resumePoints.airTime - point.at)) : null,
      // (this flight only, the setting left as it is — audit FX-20, Sam's choice, 13 Nov 2026: before, the damage setting off for good,
      // saves included)
      undamaged: () => {
        camera.noDamageGen = camera.flightGen;
        camera.airFlight.failure = null;
        settings.animate = true;
        onSettingsChange(["animate"]);
        panel.toast(t("Damage off for this flight — the air's limits are alarms only until the next one"));
      },
      restart: currentScene ? () => applyPreset(currentScene!) : null,
    };
    ownLoss.raise({ why, actions });
  });
  // (B4: the keys the renderer reached kept for the next calibration — every 30 s and when the page goes)
  setInterval(() => calibrator.save(renderer, Date.now()), 30_000);
  addEventListener("pagehide", (e) => {
    const cached = (e as PageTransitionEvent).persisted;
    persistence.leaving();
    calibrator.save(renderer, Date.now());
    // (said in the report the next page reads — PLAN-REGLAGES-MACHINES M2, 9 Dec 2026)
    gpuDiagnostics.record("page-left", cached ? "kept in the back-forward cache: its GPU freed all the same" : "left");
    gpuDiagnostics.flush();
    // (the GPU's memory — the Earth's maps are hundreds of MB — freed now, not when the old page is collected: reloads in a row
    // would stack them. Also when the page goes into the back-forward cache (since 9 Dec 2026; before, kept there whole): on the
    // iPad, the pages after the first in one tab were refused their allocations — « Unable to create texture » — and lost the
    // GPU, the first one holding; a page taken back from the cache is reloaded, below). The browser's event only: a pagehide a
    // test dispatches — the preferences' writing checked, a film rendering on (saves-storage, studio-rv5) — leaves the GPU be
    if (e.isTrusted) renderer.release();
  });
  addEventListener("pageshow", (e) => {
    // (back from the back-forward cache: its GPU freed when it left — the page loaded again, as at its address)
    if ((e as PageTransitionEvent).persisted) location.reload();
  });

  // (the network's light in the top-left corner — Settings › Render › Show the network —: green while requests are in flight,
  // amber while data is asked and nothing downloads, red on failures; ui/net-light.ts)
  const netLight = new NetLight(
    () => {
      const et = renderer.earthTiles,
        mt = renderer.moonTiles;
      return et.pending > 0 || et.orthoPending > 0 || (mt.active && mt.pending > 0) || renderer.earthScenery.pending;
    },
    () => settings.showNetwork,
  );
  // Embedded Linux On-Board Computer (docs/PLAN-LINUX-OBC.md): lazy-booted on demand, zero startup overhead
  const obcConsole = new ObcConsoleOverlay(obc);
  document.body.append(obcConsole.el);
  // (a film's hold on the loop's drawing — __bh.film —: on, a frame drawn only while n > 0, each one drawn counted down)
  const filmHold = { on: false, n: 0, dt: 0 };
  // (the film's clock — studio/film-clock.ts, PLAN-RENDU-VIDEO-AAA RV2 —: the player's Studio and __bh.film step the flight through it,
  // one step of the frame clock, the simulation and what it renders — as __bh.step does)
  const filmClock = new FilmClock({
    renderer,
    camera,
    filmHold,
    freeze: (on) => (session.frozen = on),
    step: (dt) => {
      advanceFrameClock(dt * 1000);
      sim.step(dt);
      sim.applyRender(camera.piloting && !camera.cinematic ? camera.flightInfo() : null);
      sim.timeDirty = true;
      touch();
      return sim.time;
    },
    advance: (dt) => {
      advanceFrameClock(dt * 1000);
      touch();
    },
  });
  let recFullSaid: unknown = null;
  /** the loop's steps since the last frame a recording kept [s] */
  let recDt = 0;
  let studioPaths: { pathInView: boolean; hudPath: boolean } | null = null;
  // (the player's Studio — studio/studio.ts, PLAN-RENDU-VIDEO-AAA RV2 —: a film of everything on screen but the interface, each frame
  // complete — its data in (worldReadiness), its compiles landed (renderer.frameCompleteness) —, the cockpit's HUD kept at will)
  const studio = new Studio({
    renderer,
    settings: () => camera.viewSettings(),
    game: () => settings,
    clock: filmClock,
    readiness: () => worldReadiness({ renderer, zones: async () => (await pwa.zones?.list()) ?? [] }),
    awaited: () => renderer.nearSea?.awaited ?? null,
    frame: (f) => {
      // (the predicted paths drawn in the view are interface — D2 —: off while it films, back after)
      if (f && !studioPaths) {
        studioPaths = { pathInView: settings.pathInView, hudPath: settings.hudPath };
        settings.pathInView = settings.hudPath = false;
      } else if (!f && studioPaths) {
        Object.assign(settings, studioPaths);
        studioPaths = null;
      }
      studioFrame = f;
      FlightHud.studioPixels = f ? [Math.round(f.width * f.ratio), Math.round(f.height * f.ratio)] : null;
      const root = document.documentElement.style;
      if (f) {
        // (the view and the HUD letterboxed to the film's shape, centred in the window)
        const k = Math.min(innerWidth / f.width, innerHeight / f.height);
        const bw = f.width * k,
          bh = f.height * k;
        root.setProperty("--studio-l", `${(innerWidth - bw) / 2}px`);
        root.setProperty("--studio-t", `${(innerHeight - bh) / 2}px`);
        root.setProperty("--studio-w", `${bw}px`);
        root.setProperty("--studio-h", `${bh}px`);
      }
      // (one image — Render › image —: the view to its shape, the dialog and the page kept)
      document.body.classList.toggle("studio", !!f && !f.still);
      document.body.classList.toggle("studio-still", !!f?.still);
      // (the film's image at the scene's full scale: the governor would lower it, the frames being slow)
      // (RV5: under 1 for a film past the raster's pixel budget — a 4K film —, the temporal upsampling bringing it to the film's size)
      governor.force(f ? f.scale : null);
      resize();
    },
    hud: () => {
      const e = document.querySelector<HTMLCanvasElement>("canvas.fl-hud");
      return e && !e.hidden && getComputedStyle(e).display !== "none" && getComputedStyle(e).visibility !== "hidden" ? e : null;
    },
    inCockpit: () => {
      const v = camera.viewSettings();
      return v.shipMount === "cockpit" || v.shipMount === "cabin";
    },
    // (the film's sound — RV4 —: its calls played back on an offline engine, the player's mix of the engines and the ambience)
    // (RV3: a converged frame's scene at the film's time)
    time: () => sim.time,
    renderSound: (calls, seconds, preroll) => {
      return renderCalls(calls, {
        seconds,
        preroll,
        sampleRate: 48000,
        mix: filmMixOf(sound.mixNow()),
        make: (ctx) => new SoundEngine({ offline: ctx }),
      });
    },
    // (what the scene drew of the others — a measuring lever's, Studio.trace —: the room's craft as placed from the camera, the
    // others' places from the craft on the camera's axes, the traffic's lights)
    scene: () => sceneOthers(renderer, jetPcd, flightHud.runway?.() ?? null),
    // (the view as drawn: the pose's numbers, measured against a recording's — RV7)
    sample: () => {
      const v = viewPose;
      if (!v) return null;
      const out: Record<string, number> = { frame: v.frame, time: v.time };
      const at = recs.play?.at;
      if (at) {
        const now = camera.viewSettings();
        Object.assign(out, {
          recT: at.t,
          recI: at.i,
          recU: at.u,
          setD: at.distance,
          setI: at.inclination,
          setA: at.azimuth,
          nowD: now.distance,
          nowI: now.inclination,
          nowA: now.azimuth,
        });
      }
      for (const k of ["distance", "inclination", "azimuth", "yaw", "pitch", "roll", "fov", "shipLookYaw", "shipLookPitch"] as const) {
        const x = (v as unknown as Record<string, unknown>)[k] ?? (camera.viewSettings() as unknown as Record<string, unknown>)[k];
        if (typeof x === "number") out[k] = x;
      }
      return out;
    },
  });
  filmStudio = studio;
  // (its only interface while it films: the progress and Stop — the page's own hidden, the frames seen as they are made)
  mountStudioBar(studio);
  const cockpitScreenCapture = new CockpitScreenCapture(
    obc,
    () => a320Mcdus(),
    () => obcConsole.isOpen,
  );
  obc.setScreenCaptureHandlers(
    () => cockpitScreenCapture.current(),
    () => cockpitScreenCapture.release(),
  );

  // Unified UI Action Registry & side-effect tracer (Lot L0 — exposed on __bh.ui and used by TARS).
  const uiRegistry = new UiActionRegistry(() => ({ mode: gameMode(), held: !session.runs }));
  const regDomSurface = (id: string, sel: string, open: (arg?: unknown) => string | null | undefined | void, close?: () => void) =>
    uiRegistry.registerSurface({
      id,
      isOpen: () => !!document.querySelector(sel),
      open,
      close: close ?? (() => void closeTop()),
      sel,
    });
  regDomSurface("title", '[data-testid="title"]', () => titleScreen?.open());
  regDomSurface("pause", '[data-testid="pause"]', () => (pauseMenu ??= makePauseMenu()).open());
  regDomSurface("player-settings", '[data-testid="settings"]', (tab) =>
    playerSettings.open(undefined, { tab: tab as PlayerTab | undefined }),
  );
  regDomSurface("controls-screen", '[data-testid="controls"]', () => controlsScreen.open());
  regDomSurface("pads-screen", '[data-testid="pads"]', () => padsScreen.open());
  regDomSurface(
    "lab-panel",
    "#panel:not(.collapsed)",
    () => panel.toggle(true),
    () => panel.toggle(false),
  );
  regDomSurface(
    "gis-panel",
    '[data-testid="gis-panel"]:not([hidden])',
    () => gisPanel.show(),
    () => gisPanel.hide(),
  );
  regDomSurface(
    "obc-console",
    '[data-testid="obc-console"]:not([hidden])',
    () => obcConsole.open(),
    () => obcConsole.close(),
  );
  regDomSurface(
    "loads-debug",
    '[data-testid="loads-debug"]:not([hidden])',
    () => loadsDebug().toggle(true),
    () => loadsDebugWin?.toggle(false),
  );
  regDomSurface(
    "tars-panel",
    '[data-testid="tars-panel"]:not([hidden])',
    () => tarsPanel.show(),
    () => tarsPanel.close(),
  );
  regDomSurface(
    "gametools",
    ".gt-root:not([hidden])",
    () => toolsWin.toggle(true),
    () => toolsWin.toggle(false),
  );
  // (their own close: the default — closeTop — closes the FRONT surface, another when one is over them: V5c)
  regDomSurface(
    "camera-panel",
    "#cam-pop:not([hidden])",
    () => actions["btn-camera"]!(),
    () => {
      camPanel!.toggle(false);
      syncCameraButton();
    },
  );
  regDomSurface(
    "sky-panel",
    "#sky-pop:not([hidden])",
    () => actions["btn-sky"]!(),
    () => {
      skyPanel.toggle(false);
      syncButtons();
    },
  );
  regDomSurface(
    "music-panel",
    "#music-pop:not([hidden])",
    () => musicPanel.toggle(true),
    () => musicPanel.toggle(false),
  );
  regDomSurface(
    "sound-panel",
    "#sound-pop:not([hidden])",
    () => soundPanel.toggle(true),
    () => soundPanel.toggle(false),
  );
  regDomSurface(
    "render-dialog",
    "#render:not([hidden])",
    () => renderDialog.toggle(true),
    () => renderDialog.toggle(false),
  );
  regDomSurface(
    "atlas",
    '[data-testid="atlas"]',
    () => atlas.open(),
    () => atlas.hide(),
  );
  regDomSurface(
    "scenes",
    ".sg-backdrop:not([hidden])",
    () => scenes.open(),
    () => scenes.close(),
  );
  regDomSurface("time-panel", '[data-testid="time-panel"]', () => timePanel.open());
  regDomSurface("weather-panel", '[data-testid="weather-panel"]', () => weatherPanel.open());
  regDomSurface("sky-events", '[data-testid="sky-events"]', () => skyEvents.open());
  regDomSurface("eclipses", '[data-testid="eclipses"]', () => eclipses.open());
  // (the targets: the observe page, or — since the telescope took them — its targets' drawer; closed by its own way, V5c)
  regDomSurface(
    "observe-panel",
    '[data-testid="observe"], .tele-root:not([hidden]) .tele-drawer:not([hidden])',
    () => openObserve(),
    () => (observePage.isOpen ? observePage.hide() : telescopeCtrl.ui.setDrawer(null)),
  );
  regDomSurface("multi-exposure", '[data-testid="multi-exposure"]', () => openMultiExposure());
  regDomSurface("place-panel", '[data-testid="place-panel"]', () => placePanel.open());
  regDomSurface("flight-hub", '[data-testid="flight-hub"]', () => flightHub.open());
  // (the full-screen map, M — its four tabs: the system in 3D, the globe, the planisphere, the tactical map. Not in the registry
  //  before 9 Dec 2026: its Escape, its layer and its close were measured by nothing — V10 lot 11)
  regDomSurface(
    "map-view",
    "body.map-open",
    () => {
      if (!flightHud.mapView) flightHud.toggleMapView();
    },
    () => {
      if (flightHud.mapView) flightHud.toggleMapView();
    },
  );
  regDomSurface("route-panel", '[data-testid="route-panel"]', () => routePanel.open());
  regDomSurface(
    "fleet-panel",
    '[data-testid="fleet-panel"]',
    () => fleetPanel.open(),
    () => fleetPanel.shut(),
  );
  regDomSurface("challenge-panel", '[data-testid="challenge-panel"]', () => challengePanel.open());
  regDomSurface("mission-editor", '[data-testid="mission-editor"]', () => missionEditor.open());
  regDomSurface("space-missions", '[data-testid="space-missions"]', () => spaceMissionPanel(spaceMissionHost));
  regDomSurface("space-challenges", '[data-testid="space-challenges"]', () =>
    spaceChallengePanel(
      (id) => panel.toast(spaceChallengePlace(id)),
      netPanel.net?.room ? (id) => panel.toast(netSession.proposeChallenge(id)) : undefined,
    ),
  );
  regDomSurface("flight-school", '[data-testid="flight-school"]', () => flightSchool(instrHost));
  regDomSurface("views-exception", ".vw-grid", () => openViews(viewsHost));
  regDomSurface("net-panel", '[data-testid="net-panel"]', () => netPanel.open());
  // (its own modal — ".k-modal" was every kit modal: the registry said it open whenever another was, V5c)
  regDomSurface("help-shortcuts", '[data-testid="help"]', () => actions["btn-help"]!());
  // (the HUD's details: its toggle is "hud-toggle" — "btn-info" no longer existed, the open threw, V5c)
  regDomSurface(
    "hud-details",
    "#hud.open",
    () => setHudOpen(true),
    () => setHudOpen(false),
  );
  regDomSurface(
    "radial-wheel",
    '[data-testid="wheel"]',
    () => wheel.open(wheelItems(), { fr: "Actions", en: "Actions" }),
    () => wheel.close(),
  );
  regDomSurface(
    "visual-assist",
    '[data-testid="visual-assist"]',
    () => {
      panel.setValue("visualAssist", true);
      visualAssistDeck.open();
    },
    () => {
      panel.setValue("visualAssist", false);
      visualAssistDeck.close();
    },
  );
  regDomSurface("photo-mode", ".ph-bar", () => void setGameMode("photo"));
  regDomSurface(
    "telescope-ui",
    ".tele-root:not([hidden])",
    () => {
      if (!camera.viewSettings().telescope) toggleTelescope();
    },
    () => {
      if (camera.viewSettings().telescope) toggleTelescope();
    },
  );
  regDomSurface(
    "replay-bar",
    ".rp-bar",
    () => replayOpen(false),
    () => replay.close(),
  );
  uiRegistry.register({ id: "topbar.gisFlight", label: "Toggle GIS data in flight", run: () => setGisFlight(!settings.gisFlight) });
  uiRegistry.register({ id: "topbar.tripod", label: "Toggle tripod", run: () => keyActions.standOn(new KeyboardEvent("keydown")) });
  uiRegistry.register({ id: "topbar.sound", label: "Toggle sound mute", run: () => document.getElementById("btn-sound")?.click() });
  uiRegistry.register({ id: "topbar.capture", label: "Capture PNG", run: () => renderDialog.capture() });

  // Unified AAA WindowManager attachment for floating panels & popovers (Lot L1).
  const attachWmEl = (
    id: string,
    sel: string,
    opts: { handle?: string; minW?: number; minH?: number; noDrag?: boolean; noResize?: boolean; manageZ?: boolean } = {},
  ) => {
    const el = document.querySelector<HTMLElement>(sel);
    if (el) wm.attach({ id, el, lazyPosition: true, ...opts });
  };
  attachWmEl("camera-panel", "#cam-pop", { handle: ".cp-head", minW: 300, minH: 220 });
  attachWmEl("sky-panel", "#sky-pop", { handle: ".sp-head", minW: 300, minH: 220 });
  attachWmEl("render-dialog", "#render", { handle: "header", minW: 340, minH: 240 });
  attachWmEl("gametools", ".gt-root", { handle: ".gt-head", minW: 340, minH: 240 });
  attachWmEl("lab-panel", "#panel", { noDrag: true, noResize: true, manageZ: false });
  obc.setAdapter(
    createSimObcAdapter({
      camera,
      sim,
      settings,
      tools,
      voice,
      isFrozen: () => session.frozen,
      lastDt: () => 1 / 60,
      gameTools: () => tarsTools,
      credit: new PlayerCredit({
        budget: tarsBudget,
        perHour: () => settings.tarsBudget,
        sync: tarsCount,
        charge: (usd) => void (openRouter.spent += usd),
        tell: (text) => panel.toast(text),
      }),
    }),
  );
  // the automation handle (devtools, tests, scripts): debug/bh.ts
  /**
   * The free camera set at a place — its height over the ellipsoid [m], its heading, pitch and roll [°], its vertical field [°] — as a
   * cut, nothing of its own left to move it (`__bh.film.eye` — PLAN-VIDEOS-PROMO PV1 —, and a photo's « voir depuis » — PLAN-DRONE-AAA
   * D3). False: not placed (a craft flown and the spectator refused).
   */
  function placeEye(lat: number, lon: number, hM: number, heading: number, pitch: number, fov?: number, roll = 0, body = "earth") {
    // (a craft flown: the spectator out, the craft flying on; none — `settings.ship` off —: the main camera is the free one, set
    // itself. The spectator asked for anyway refused there and the eye was never placed: the solar system's film kept every world
    // far and still, 3 Dec 2026; the craft kept flown instead, the spectator's voyage to Mars saw it twice — its near ground and,
    // ~4 000 km off, its globe: docs/PROBLEMES-A-REGLER.md SPECTATEUR-VOYAGE-DOUBLE)
    if (camera.piloting && !camera.spectating) {
      setSpectator(true);
      if (!camera.spectating) return false;
    }
    // (the free camera's follow of the craft let go — it kept its own offset to the jet and took only the look from here: the orbit's
    // eye stayed 39 m off while 40 → 25 m were asked, its look aimed at a place the jet was not, the jet sliding out of the frame and
    // back — Sam saw it vanish, 2 Dec 2026)
    releaseFollow();
    const vc = camera.viewController();
    const time = vc.viewTime();
    // (one of Gargantua's worlds — Edmunds' film, 20 Dec 2026 —: placed on the hole's map, at rest on the turning world, `hM` over its
    // sphere; our side's bodyView knows only ours)
    if (universeOf(body) === "gargantua" && body !== "gargantua") {
      const e = theirEyePose(body, lat, lon, hM, heading, pitch, roll, time, settings.spin, settings.massSolar);
      vc.s.target = body as Target;
      vc.rig.turn = null;
      vc.vYaw = vc.vPitch = vc.vAz = vc.vInc = 0;
      vc.leveling = false;
      vc.setCinematic(null);
      vc.s.lookAt = false;
      vc.s.telescope = false;
      vc.setRotation("free");
      vc.rig.cut = true;
      vc.rigPlace(false, e.X, e.fwd, e.up, e.V);
      // (its place on the world held exactly, body-fixed, as the rig's free camera near a ground holds it — its key the rig's
      // own, so its next step keeps it: re-keyed, the rig took it again from the map's coordinates, 2 026 M from the hole, and
      // their last bits, centimetres, made the ground shake under the film's low eye — Sam, 21 Dec 2026)
      vc.rig.ref = body as Body;
      vc.rig.fixed = e.xi;
      vc.rig.look = null;
      vc.rig.off = [0, 0, 0];
      vc.rig.key = `free|${body}|${body}|false`;
      if (fov) {
        vc.s.fov = fov;
        vc.setFov(fov);
      }
      touch();
      return true;
    }
    const v = bodyView(time, { body, at: [lat, lon], altKm: hM / 1e3, heading });
    const a = (pitch * Math.PI) / 180;
    const fwd = v.fwd.map((f, i) => f * Math.cos(a) + v.up[i]! * Math.sin(a)) as Vec3;
    const up0 = v.up.map((u, i) => u * Math.cos(a) - v.fwd[i]! * Math.sin(a)) as Vec3;
    // (rolled about the look: `roll` [°], positive the camera banked right — as a craft in a right turn: the horizon rising on the
    // right of the picture)
    const r = (roll * Math.PI) / 180;
    const right = [fwd[1]! * up0[2]! - fwd[2]! * up0[1]!, fwd[2]! * up0[0]! - fwd[0]! * up0[2]!, fwd[0]! * up0[1]! - fwd[1]! * up0[0]!];
    const up = up0.map((u, i) => u * Math.cos(r) + right[i]! * Math.sin(r)) as Vec3;
    vc.s.target = body as Target;
    // (nothing of the view's own left to move it after the placing: a turn under way, a drag's momentum, the roll's levelling)
    vc.rig.turn = null;
    vc.vYaw = vc.vPitch = vc.vAz = vc.vInc = 0;
    vc.leveling = false;
    vc.setCinematic(null);
    vc.s.lookAt = false;
    vc.s.telescope = false;
    vc.setRotation("free");
    vc.rig.cut = true;
    vc.rigPlace(true, v.X, fwd, up, groundVelocity(body, v.X, time));
    vc.rig.key = "";
    if (fov) {
      vc.s.fov = fov;
      vc.setFov(fov);
    }
    touch();
    return true;
  }
  installBh({
    boot: () => bootReport(firstFrame ? firstFrameAt : null),
    intro: () => splash.status(),
    // the way into the game (ui/entry.ts, E10): its veil up or not; `compile(ms)` holds the scene tracer's stage that
    // long — the scene loading screen seen on a machine that compiles too fast to show it
    entry: {
      get busy() {
        return gameEntry.busy;
      },
      // (CM3: what the last entry waited for — the departure's ground — and how long)
      get lastWait() {
        return gameEntry.lastWait;
      },
      compile: (ms: number) => {
        loading.stage("scene-tracer", t("Compiling the ray tracer for this scene"), { indeterminate: true, eta: ms / 1000 });
        setTimeout(() => loading.done("scene-tracer"), ms);
        return true;
      },
    },
    menu: {
      state: () => ({
        title: titleScreen.screen,
        pause: pauseMenu?.screen ?? null,
        settings: playerSettings.tabNow,
        entry: gameEntry.busy,
      }),
      title: (mode) => (mode ? titleScreen.openMode(mode, () => (pauseMenu ??= makePauseMenu()).open()) : titleScreen.open()),
      pause: () => (pauseMenu ??= makePauseMenu()).open(),
      settings: (tab) => playerSettings.open(undefined, { tab: tab as PlayerTab | undefined }),
    },
    ui: uiRegistry,
    settings,
    renderer,
    camera,
    a320Mcdu: (side) => (fleet.active === "a320" ? a320Mcdus()[side] : null),
    shuttleDeck: { props: shuttleDeck.props, pages: shuttlePages },
    heliDeck,
    sim,
    tools,
    bench,
    localProfile: () => localProfile,
    scanner: scannerApi,
    lighthouses: lighthouseApi,
    pupitre: pupitreApi(pupitre),
    soho: sohoTour,
    mission,
    cockpitScreens,
    pcd: { pcd: jetPcd, stats: pcdStats },
    flight: {
      hub: flightHub,
      hud: flightHud,
      route: routePanel,
      /** the air fleet's panel (ui/fleetpanel.ts — PLAN-GUERRE-AAA W2) */
      fleet: fleetPanel,
      challenges: challengePanel,
      missions: airMissions,
      views: { open: () => openViews(viewsHost), fly: (id: string) => viewsHost.fly(id), list: () => EXCEPTIONAL_VIEWS.map((v) => v.id) },
      /** the replay (S3): opened, its trailer, a camera held ("auto", "chase", "orbit", "flyby", "cockpit"), sought (s from
       *  the tape's end, ≤ 0), played or paused, its trailer as a video, closed; where it is */
      replay: {
        open: () => replayOpen(false),
        trailer: () => replayOpen(true),
        shot: (m: "auto" | "chase" | "orbit" | "flyby" | "cockpit" | "target") => replay.setMode(m),
        seek: (s: number) => replay.at(tape.end + s),
        play: (on: boolean) => {
          replay.playing = on;
        },
        video: (draft = true) => replay.video(draft),
        close: () => replay.close(),
        state: () => replay.state(),
        tape: () => {
          const trailMs = replayTrails.worstMs;
          replayTrails.worstMs = 0;
          return { seconds: tape.length, frames: tape.frames.length, end: tape.end, trailMs };
        },
        /** the trailer's video: rendering (its frame, of how many), stopped */
        videoState: () => renderDialog.videoState(),
        videoStop: () => renderDialog.stopVideo(),
      },
      school: {
        open: () => flightSchool(instrHost),
        demo: (id: LessonId) => lessonPlace(id, true),
        tryIt: (id: LessonId) => lessonPlace(id, false),
        guided: (id: LessonId) => lessonPlace(id, "guided"),
        /** the lesson flown now: its step, its time, what is left of it, how long stalled; the last one's end */
        state: () => camera.courseState(),
        /** the space school's lesson set up and begun (PLAN-VAISSEAUX X9) */
        space: (id: SpaceLessonId, mode: "guided" | "demo" | "try") => spaceLessonPlace(id, mode),
      },
      /** the spacecraft's challenges (PLAN-VAISSEAUX X10): their panel, one set up and begun */
      spaceChallenges: {
        open: () =>
          spaceChallengePanel(
            (id) => panel.toast(spaceChallengePlace(id)),
            netPanel.net?.room ? (id) => panel.toast(netSession.proposeChallenge(id)) : undefined,
          ),
        go: (id: SpaceChallengeId) => spaceChallengePlace(id),
      },
      /** the spacecraft's missions and the Interstellar campaign (PLAN-VAISSEAUX X11): their panel, one set up and begun */
      spaceMissions: {
        open: () => spaceMissionPanel(spaceMissionHost),
        go: (id: SpaceMissionId) => spaceMissionPlace(id),
        /** one made (the editor's, a link's) set up and begun */
        fly: (M: SpaceMission) => spaceMissionPlace(M),
        /** a mission's link (#smission=…) */
        link: (M: SpaceMission) => spaceMissionLink(M),
      },
    },
    net: netPanel,
    audio,
    voice,
    capcom,
    mixer: soundConsole,
    music,
    tars: {
      agent: tarsAgent,
      memory: tarsMemory,
      tools: () => tarsTools,
      spent: () => openRouter.spent,
      earTrail: () => tarsTalk.trail,
      // (a line's Deepgram sound asked: its length in samples — the tests)
      voiceSynth: async (text: string, model: string) => (await deepgramVoice.synth(text, model))?.length ?? 0,
      // (a line said by a Deepgram voice as the game says it — played as it comes —: resolved once heard)
      voiceSay: (text: string, model: string) => deepgramSay(text, model, false, "clean", () => null),
      panel: tarsPanel,
    },
    skyLoading,
    mx: {
      runAnalemma,
      runEclipse,
      runTrails,
      runMoonPath,
      runIss,
      issPasses: issPassesHere,
      planEclipse,
      host: mxHost,
      dialog: mxDialog,
      /** the view framed on the Earth's ground ("from this view"), or null */
      framedView,
    },
    touch,
    resize,
    refreshGui,
    applyPreset,
    goTo,
    skyGoTo,
    updateChart,
    chart: () => chart,
    lastStats: () => lastStats,
    phase: () => phaseWatch.current,
    mapView: () => flightHud.mapCamera(),
    freeze: (on: boolean) => (session.frozen = on),
    filmHold,
    filmClock,
    studio,
    recordings: {
      toggle: () => toggleRecording(),
      state: () => ({
        on: recs.recorder.active,
        seconds: recs.recorder.seconds,
        frames: recs.recorder.count,
        last: recs.last
          ? {
              id: recs.last.id,
              seconds: recs.last.seconds,
              frames: recs.last.frames.length,
              soundCalls: recs.last.sound?.length ?? 0,
              route: trackOf(recs.last.frames.map((f) => f.r.geo)).length,
            }
          : null,
      }),
      list: () => recordingStore.list(),
      film: (o) => renderDialog.startVideo({ ...o, shot: "recording" }),
      lastVideo: () => lastVideoDone,
      reapply: (on) => (recs.reapplyOn = on),
      probe: (fn) => (recs.probe = fn),
      hudRunway: () => flightHud.runway?.() ?? null,
    },
    held: () => session.holder(),
    viewPose: () => viewPose,
    simState: () => simState,
    spectate: (on: boolean) => {
      setSpectator(on);
      return camera.spectating;
    },
    // (a photograph's view on the Earth: the tripod on the ground there, or the free camera at altM over the ellipsoid — facing
    // heading [°], pitched [°], through a vertical field [°]; the craft flown left to fly on. Why not, or null)
    // (body: another of ours — Jupiter's auroras, AM3 —; latitude and east longitude on its own axes)
    // (a film's eye — __bh.film.eye, PLAN-VIDEOS-PROMO PV1 —: the free camera set at a place each frame as a cut — its height over the
    // ellipsoid, its heading and pitch —, no subject to take it over, no rig easing it: the director's orbits and framings computed
    // about the craft and placed exactly)
    filmSubjects: () => subjectsEcef(),
    // (PV5: on another of ours too — `body`, its latitude and east longitude on its own axes, `hM` over its figure: the solar system's
    // film — the Moon, Mars, the giants up close)
    filmEye: (lat: number, lon: number, hM: number, heading: number, pitch: number, fov?: number, roll = 0, body = "earth") =>
      placeEye(lat, lon, hM, heading, pitch, fov, roll, body),
    viewAt: (
      lat: number,
      lon: number,
      o: { altM?: number; heading?: number; pitch?: number; fov?: number; tripod?: boolean; body?: string } = {},
    ) => {
      const why = cameraAt(o.body ?? "earth", lat, lon, {
        ground: !!o.tripod,
        here: !o.tripod,
        altKm: o.altM !== undefined ? o.altM / 1e3 : undefined,
        heading: o.heading,
        pitch: o.pitch,
      });
      // (the field of the view placed: the spectator's own lens when a craft is flown — its settings its own)
      if (!why && o.fov) camera.viewController().setFov(o.fov);
      return why;
    },
    issCamera: (id: IssCameraId | "back") => issCameraView(id),
    mode: {
      get: () => gameMode(),
      set: (m: GameMode) => setGameMode(m, true),
      state: () => modeState(true),
      bar: () => ({ mode: topBar.mode, hidden: topBar.hidden }),
      hideBar: (on: boolean) => topBar.hide(on),
    },
    machineSheet,
    loadsAction,
    loadsDebug: { win: loadsDebug, sources: loadsDebugSources, trace: loadsTraceDump },
    pwa,
    netLight,
    gis: gisHandle,
    drone: droneHandle,
    heli: heliHandle,
    // (the Parrot Flypad read from Flypad Studio — input/flypad.ts)
    flypad: flypadApi({
      on: () => settings.flypad,
      set: (on) => {
        settings.flypad = on;
        refreshGui();
      },
    }),
    telescope: telescopeHandle,
    // (an itinerary: its stops voyaged to in turn, through the wormhole where one lies beyond it; null: begun)
    tour: (stops: Target[], hold?: number) => startTour(stops, hold),
    touring: () => (tour ? { stop: tour.stops[Math.max(0, tour.i - 1)] ?? null, i: tour.i, of: tour.stops.length } : null),
    // (the real traffic's focus — traffic/focus.ts —: where it is asked, whom it follows, its re-centrings; the feed's state)
    trafficFocus: () => ({
      focus: trafficFocus.now && { ...trafficFocus.now },
      here: trafficFocus.here && { ...trafficFocus.here },
      moves: trafficFocus.moves,
      status: trafficFeed.status,
      at: trafficFeed.at && { ...trafficFeed.at },
      asks: { ...trafficFeed.asks },
      planes: trafficFeed.planes.size,
      ships: trafficFeed.ships.size,
    }),
    // (the voyage under way — camera/voyager.ts —: its figures, null when none)
    voyage: () => {
      const v = camera.viewController().voyage;
      return v ? voyageFigures(v) : null;
    },
    // (the camera's smoothness sensor — src/camera/metrics.ts, PLAN-CAMERA-AAA CAM0 —: jumps, snapped aims, fov jumps)
    cam: {
      start: (max?: number) => (camProbe.start(max), true),
      stop: () => (camProbe.stop(), true),
      mark: (label: string) => (camProbe.mark(label), true),
      get active() {
        return camProbe.active;
      },
      get recorded() {
        return camProbe.recorded;
      },
      samples: () => camProbe.samples(),
      report: (o?: CamAnalyseOptions) => analyseCam(camProbe.samples(), camProbe.marks, o),
    },
    // (the flight's jitter probe — src/jitter, docs/progress/JITTER-VOL.md —: what moved the image each frame, by layer)
    jitter: {
      start: (max?: number) => (jitterProbe.start({ max }), true),
      stop: () => (jitterProbe.stop(), true),
      mark: (label: string) => (jitterProbe.mark(label), true),
      get active() {
        return jitterProbe.active;
      },
      get recorded() {
        return jitterProbe.recorded;
      },
      marks: () => jitterProbe.marks,
      samples: (from?: number) => jitterProbe.samples().filter((s) => from === undefined || s.t >= from),
      report: (o?: AnalyzeOptions) => analyzeJitter(jitterProbe.samples(), o),
      /** the levers that take a cause out: the display shake's gain, the flight's step held [s] (null: the loop's
       *  interval); the camera shake is the setting flightShake. Returns them. */
      levers: (o: { airShake?: number; step?: number | null } = {}) => {
        if (o.airShake !== undefined) sim.airShakeGain = o.airShake;
        if (o.step !== undefined) jitterStep = o.step;
        return { airShake: sim.airShakeGain, step: jitterStep };
      },
    },
    forceScale: (x: number | null) => governor.force(x),
    // (the playable floor's proposal shown now, as the governor shows it under 15 images a second held 12 s — the e2e's way to it)
    offerLighter: (rate = 10) => offerLighter(rate),
  });

  // -------------------------------------------------------------------- loop
  const viewOverlay = new ViewOverlay(overlay, settings, camera, renderer);
  viewOverlay.telescopeExtras = (cam) => {
    const ex = telescopeCtrl.overlayOptions;
    const comp = telescopeCtrl.celestialCompass(cam);
    return {
      reticle: ex.reticle,
      showMeasures: ex.showMeasures,
      vignette: ex.vignette,
      cleanView: ex.cleanView,
      nightVision: ex.nightVision,
      splitX: ex.splitX,
      northAngleRad: comp.north,
      eastAngleRad: comp.east,
      domHud: telescopeCtrl.ui.isOpen,
    };
  };
  let last = performance.now();
  const loopIv: number[] = [];
  let renderedAt = 0;
  const fpsMeter = Object.assign(document.createElement("div"), { className: "fps-meter", hidden: true });
  fpsMeter.dataset.testid = "fps-meter";
  document.body.append(fpsMeter);
  // (the shaders compiling in the background — the scene's kernels, the raster's, a still view's quality one —: a thinking orb
  // and their count under the frame rate, gone once all are in; data-pending for the tests)
  const compileMeter = Object.assign(document.createElement("div"), { className: "compile-meter", hidden: true });
  compileMeter.dataset.testid = "compile-meter";
  compileMeter.dataset.pending = "0";
  const compileText = document.createElement("span");
  // (B4: the calibration announced under the compiles — what, the keys done of all, the time announced — and its Stop, the loads'
  // one action; "Shaders ready" a few seconds once in — ui/loads-ui.ts)
  const calibNotice = new CalibNotice(() => {
    if (loadsAction.stopCalibration("player").stopped > 0) panel.toast(tr(STOPPED_TEXT));
    calibNotice.update(loadsAction.notice());
  });
  compileMeter.dataset.compiling = "0";
  compileMeter.append(TarsOrb.mark("solving", TINT.blue, 14), compileText, calibNotice.el);
  document.body.append(compileMeter);
  // (the compiles' light beside the network's, always shown — Sam, 6 Nov 2026: « un indicateur de compilation, une couleur et
  // le nombre de compilations restantes, toujours visible » —: grey 0 when none, blue with the count while shaders compile)
  const compileLight = Object.assign(document.createElement("div"), { className: "compile-light", textContent: "0" });
  compileLight.dataset.testid = "compile-light";
  compileLight.dataset.pending = "0";
  compileLight.setAttribute("aria-hidden", "true");
  document.body.append(compileLight);
  // (the world's data coming in — Settings › Render › Show the data's loading —: under the compiles, one segment per source still
  // loading — the relief's tiles, the photographs', another world's, the scenery's step, a world's finer maps, the horizons'
  // bake —, what failed lately in amber; gone once all is in. data-state and data-* for the tests)
  const dataMeter = Object.assign(document.createElement("div"), { className: "data-meter", hidden: true });
  dataMeter.dataset.testid = "data-meter";
  dataMeter.dataset.state = "idle";
  document.body.append(dataMeter);
  const pulseDots = (ms: number) => dataMeter.style.setProperty("--pulse-at", `${-Math.round(ms)}ms`);
  let failSeen = { moon: 0, scenery: "" as string | null },
    failUntil = 0,
    failText = "",
    horizonMax = 0;
  const SCENERY_STEP: Record<string, string> = {
    start: "starting",
    cover: "land cover",
    osm: "roads and water",
    buildings: "buildings",
    forest: "forest",
    pack: "assembling",
  };
  // (the top bar's and the compile meter's bottoms, read when their boxes change — a ResizeObserver's callback, the layout
  // done there — and not in the loop: read there, after the frame's meters were written, they forced the page's layout,
  // ~6 ms each half second in a flight — T8c)
  const meterAnchor = { bar: 15, compile: 0, watched: false };
  const anchorObs = new ResizeObserver(() => {
    const bar = document.getElementById("topbar");
    // (fixed: its offsetParent always null — shown is its having boxes)
    meterAnchor.bar = bar && bar.getClientRects().length > 0 ? bar.getBoundingClientRect().bottom + 6 : 15;
    // (without the alarm strip's height, which moves both without resizing either: added below, live)
    const alarmH = Number.parseFloat(document.documentElement.style.getPropertyValue("--alarm-h")) || 0;
    meterAnchor.compile = compileMeter.hidden ? 0 : compileMeter.getBoundingClientRect().bottom + 4 - alarmH;
  });
  anchorObs.observe(compileMeter);
  const updateDataMeter = (now: number) => {
    const segs: { text: string; kind: string }[] = [];
    const et = renderer.earthTiles,
      mt = renderer.moonTiles;
    const relief = et.pending,
      photos = et.orthoPending,
      moon = mt.active ? mt.pending : 0;
    if (relief) segs.push({ text: `${t("Relief")} · ${relief} ${t("tiles")}`, kind: "relief" });
    if (photos) segs.push({ text: `${t("Photos")} · ${photos} ${t("tiles")}`, kind: "photos" });
    if (moon) segs.push({ text: `${t("Terrain")} · ${moon} ${t("tiles")}`, kind: "tiles" });
    const sc = renderer.earthScenery.stats();
    if (sc.status === "loading" || sc.status === "refreshing") {
      const p = sc.progress;
      const step = p ? t(SCENERY_STEP[p.step] ?? p.step) : t("starting");
      const n = p?.of ? ` ${p.done ?? 0}/${p.of}` : "";
      segs.push({ text: `${t("Scenery")} · ${step}${n}`, kind: "scenery" });
    }
    const hd = renderer.hdLoadingName;
    if (hd) segs.push({ text: `${t("Maps")} · ${t(hd[0]!.toUpperCase() + hd.slice(1))}`, kind: "maps" });
    const hz = renderer.horizonMaps.stats();
    if (hz.state === "baking" && hz.left > 0) {
      horizonMax = Math.max(horizonMax, hz.left);
      segs.push({ text: `${t("Horizons")} ${Math.round(100 * (1 - hz.left / horizonMax))} %`, kind: "horizons" });
    } else horizonMax = 0;
    // (the failures since the last look: shown 12 s — the tiles' (their heights then from the coarser map), the scenery's)
    const err = sc.status === "degraded" ? (sc.lastError ?? "degraded") : null;
    const fails: string[] = [];
    // (the relief's: the tiles failing now — wanted, refused FAIL_SHOWN times in a row —, shown while they last; a refusal
    // retried and in since never shown — earth-tiles.ts failing)
    const reliefFailing = et.failing;
    if (reliefFailing > 0) segs.push({ text: `⚠ ${t("Relief")} ${reliefFailing} ${t("failed")}`, kind: "failed" });
    if (mt.failed > failSeen.moon) fails.push(`${t("Terrain")} ${mt.failed - failSeen.moon} ${t("failed")}`);
    if (err && err !== failSeen.scenery) fails.push(`${t("Scenery")} ${t("degraded")}`);
    failSeen = { moon: mt.failed, scenery: err };
    if (fails.length) {
      failText = fails.join(" · ");
      failUntil = now + 12_000;
    }
    if (now < failUntil) segs.push({ text: `⚠ ${failText}`, kind: "failed" });
    const on = settings.showLoading && segs.length > 0;
    dataMeter.hidden = !on;
    dataMeter.dataset.state = segs.some((s) => s.kind !== "failed") ? "loading" : segs.length ? "failed" : "idle";
    // (under the top bar — over it, among its buttons, it was hard to read —, and under the compiles when they show: their
    // bottoms read when their boxes change, meterAnchors)
    const bar = document.getElementById("topbar");
    if (bar && !meterAnchor.watched) {
      meterAnchor.watched = true;
      anchorObs.observe(bar);
    }
    const top = Math.max(meterAnchor.bar, meterAnchor.compile);
    if (dataMeter.dataset.top !== String(top)) {
      dataMeter.dataset.top = String(top);
      dataMeter.style.top = `calc(${top}px + var(--alarm-h, 0px))`;
    }
    if (!on) return;
    dataMeter.replaceChildren(
      ...segs.map((s) => {
        const e = Object.assign(document.createElement("span"), { textContent: s.text, className: `dm-${s.kind}` });
        e.dataset.kind = s.kind;
        return e;
      }),
    );
  };
  const sceneryCredit = Object.assign(document.createElement("div"), { className: "scenery-credit", hidden: true });
  const creditLink = (label: string, href: string) =>
    Object.assign(document.createElement("a"), { textContent: label, href, target: "_blank", rel: "noopener" });
  sceneryCredit.append(
    "© ESA WorldCover / Copernicus 2021 · ",
    creditLink("CC BY 4.0", "https://creativecommons.org/licenses/by/4.0/"),
    " · © OpenMapTiles · ",
    creditLink("© OpenStreetMap", "https://www.openstreetmap.org/copyright"),
    " · ",
    creditLink("OpenFreeMap", "https://openfreemap.org"),
  );
  // (Overture Maps' buildings in the scene — B7 —: credited while they are)
  const overtureCredit = Object.assign(document.createElement("span"), { hidden: true });
  overtureCredit.dataset.testid = "overture-credit";
  overtureCredit.append(" · ", creditLink("© Overture Maps Foundation", "https://docs.overturemaps.org/attribution/"));
  sceneryCredit.append(overtureCredit);
  // (CP6: the cadastre's plots — the plausible walls and fences — credited while they are drawn)
  const cadastreCredit = Object.assign(document.createElement("span"), { hidden: true });
  cadastreCredit.dataset.testid = "cadastre-credit";
  cadastreCredit.append(" · ", creditLink("© DGFiP — cadastre (Etalab)", "https://cadastre.data.gouv.fr/"));
  sceneryCredit.append(cadastreCredit);
  // (the sea's measured depths — shore-relief.ts —: credited once some are in)
  const depthCredit = Object.assign(document.createElement("span"), { hidden: true });
  depthCredit.dataset.testid = "depth-credit";
  depthCredit.append(
    " · ",
    creditLink("© EMODnet Bathymetry", "https://emodnet.ec.europa.eu/en/bathymetry"),
    " / ",
    creditLink("NOAA NCEI", "https://www.ncei.noaa.gov/"),
  );
  sceneryCredit.append(depthCredit);
  const hudRails = getHudRails();
  hudRails["rail-br"].append(sceneryCredit);
  // (the IGN's orthophotos drawn — I1 —: their source credited while they are)
  const orthoCredit = Object.assign(document.createElement("div"), { className: "scenery-credit ortho-credit", hidden: true });
  orthoCredit.dataset.testid = "ortho-credit";
  orthoCredit.append(
    t("© IGN — aerial photographs, relief, buildings (BD ORTHO, RGE ALTI, LiDAR HD, BD TOPO) · "),
    creditLink(t("Licence Ouverte 2.0"), "https://www.etalab.gouv.fr/licence-ouverte-open-licence/"),
  );
  hudRails["rail-br"].append(orthoCredit);
  // (swisstopo's over Switzerland — I7)
  const swissCredit = Object.assign(document.createElement("div"), { className: "scenery-credit ortho-credit", hidden: true });
  swissCredit.dataset.testid = "swiss-credit";
  swissCredit.append(
    t("© swisstopo — aerial photographs, relief (SWISSIMAGE, swissALTI3D) · "),
    creditLink(t("free geodata"), "https://www.swisstopo.admin.ch/en/terms-of-use-free-geodata-and-geoservices"),
  );
  hudRails["rail-br"].append(swissCredit);
  // (ACT Luxembourg's — PLAN-LUXEMBOURG-AAA LU-1/LU-2)
  const luxCredit = Object.assign(document.createElement("div"), { className: "scenery-credit ortho-credit", hidden: true });
  luxCredit.dataset.testid = "lux-credit";
  luxCredit.append(
    t(
      "© ACT Luxembourg — aerial photographs, relief, buildings, bridges (orthophoto 2025, LiDAR 2024, BD-L-Bati3D 2023, LOD3 bridges 2019; CC0) · ",
    ),
    creditLink("data.public.lu", "https://data.public.lu/"),
  );
  hudRails["rail-br"].append(luxCredit);
  // (the USA's — lot D —: the National Map's imagery, 3DEP's relief through Mapterhorn)
  const usaCredit = Object.assign(document.createElement("div"), { className: "scenery-credit ortho-credit", hidden: true });
  usaCredit.dataset.testid = "usa-credit";
  usaCredit.append(
    t("USGS The National Map — aerial photographs (NAIP), relief (3DEP) · "),
    creditLink("Mapterhorn", "https://mapterhorn.com/attribution/"),
  );
  hudRails["rail-br"].append(usaCredit);
  // (the world's relief from Mapterhorn — lot E —: its national surveys, credited by its own page)
  const mapterhornCredit = Object.assign(document.createElement("div"), { className: "scenery-credit ortho-credit", hidden: true });
  mapterhornCredit.dataset.testid = "mapterhorn-credit";
  mapterhornCredit.append(t("Relief: national surveys through "), creditLink("Mapterhorn", "https://mapterhorn.com/attribution/"));
  hudRails["rail-br"].append(mapterhornCredit);
  // (the day's aerosols — Q5 C3 —: CAMS's through Open-Meteo, credited while the air is drawn with them)
  const aerosolCredit = Object.assign(document.createElement("div"), { className: "scenery-credit aerosol-credit", hidden: true });
  aerosolCredit.dataset.testid = "aerosol-credit";
  aerosolCredit.append(
    t("Aerosols: Copernicus Atmosphere Monitoring Service (CAMS) · "),
    creditLink("Open-Meteo", "https://open-meteo.com/en/docs/air-quality-api"),
  );
  hudRails["rail-br"].append(aerosolCredit);
  // (the real traffic — traffic/feed.ts, T1 —: asked of the relay about the flown craft, its sources credited)
  // (a report on the ground its source did not flag — parked, taxiing: traffic/feed.ts GROUNDED — told by the ground
  // of the airfield about it, 5 km at most, from the runways' tiles: its elevation over the sea raised by the geoid)
  const trafficFeed = new TrafficFeed(undefined, undefined, undefined, (lat, lon) => {
    const f = fieldsNearCached("traffic-ground", lat, lon, 5000, (a) => a.kind !== "seaplane", 5000)[0];
    return f ? f.elev + geoidDeg(f.lat, f.lon) : null;
  });
  camera.traffic = trafficFeed;
  // (its focus — traffic/focus.ts —: the flown craft, else the view's eye; re-centred with hysteresis)
  const trafficFocus = new TrafficFocus();
  const trafficCredit = Object.assign(document.createElement("div"), { className: "scenery-credit traffic-credit", hidden: true });
  trafficCredit.dataset.testid = "traffic-credit";
  hudRails["rail-br"].append(trafficCredit);
  // (a phone held upright, flown by the fingers: the credits' lines lay on the stick, their links under the thumb — folded under a
  // « © » between the stick and the roll keys, a tap opens them over the controls; style.css shows it there alone)
  const creditsFold = Object.assign(document.createElement("button"), { className: "credits-fold", textContent: "©" });
  creditsFold.dataset.testid = "credits-fold";
  creditsFold.setAttribute("aria-label", t("Data credits"));
  creditsFold.setAttribute("aria-expanded", "false");
  creditsFold.addEventListener("click", () =>
    creditsFold.setAttribute("aria-expanded", String(document.body.classList.toggle("credits-open"))),
  );
  document.body.append(creditsFold);
  // (the airport view's broadcast caption — controller/airportview.ts, PLAN-AEROPORT-AAA)
  const airportCap = Object.assign(document.createElement("div"), { className: "airport-caption", hidden: true });
  airportCap.dataset.testid = "airport-caption";
  hudRails["rail-bc"].append(airportCap);
  // CAM-10: Guaranteed Escape + 1-click exit pill whenever F-35 EOTS Head Display (GAZE / HMD) is active.
  const eotsHeadExit = Object.assign(document.createElement("button"), {
    type: "button",
    className: "eots-head-exit",
    hidden: true,
  });
  eotsHeadExit.dataset.testid = "eots-head-exit";
  let eotsHeadUnEsc: (() => void) | null = null;
  const leaveEotsHead = () => {
    jetPcd.eots.gaze = false;
    jetPcd.eots.hmd = false;
    renderer.seeThrough = false;
    syncEotsHeadExit(false, false);
    panel.toast(tr({ fr: "EOTS Head Display désactivé", en: "EOTS Head Display off" }));
  };
  eotsHeadExit.onclick = leaveEotsHead;
  hudRails["rail-tc"].append(eotsHeadExit);
  function syncEotsHeadExit(active: boolean, gaze: boolean) {
    eotsHeadExit.hidden = !active;
    if (active) {
      const lbl = gaze
        ? tr({ fr: "EOTS GAZE (cockpit transparent) · Esc pour quitter", en: "EOTS GAZE (see-through) · Esc to exit" })
        : tr({ fr: "EOTS HMD · Esc pour quitter", en: "EOTS HMD · Esc to exit" });
      if (eotsHeadExit.textContent !== lbl) eotsHeadExit.textContent = lbl;
      if (!eotsHeadUnEsc) eotsHeadUnEsc = onEscape(leaveEotsHead);
    } else if (eotsHeadUnEsc) {
      eotsHeadUnEsc();
      eotsHeadUnEsc = null;
    }
  }
  const fmtClock = (s: number) => {
    const x = Math.max(0, Math.round(Math.abs(s)));
    return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, "0")}`;
  };
  // (the airport view on: the game's clock on the moment its live traffic is drawn at, real time — controller/airportview.ts)
  // (the airport view prepared — PLAN-AEROPORT-AAA V14: the craft flown an A320 parked at that airport — at a stand, else set down on
  // the field —, unless one is there already: the airliners' effects, the weather and the distances are reckoned from the craft)
  airportHooks.visible = (id) => renderer.labelSeen.get(id) !== false;
  airportHooks.prepare = async (f) => {
    const g = camera.geoNow();
    const D = Math.PI / 180;
    const near =
      settings.vessel === "a320" &&
      !!g &&
      2 *
        6371e3 *
        Math.asin(
          Math.sqrt(
            Math.sin(((f.lat - g.lat) * D) / 2) ** 2 + Math.cos(f.lat * D) * Math.cos(g.lat * D) * Math.sin(((f.lon - g.lon) * D) / 2) ** 2,
          ),
        ) <
        20_000;
    if (near) return;
    if (camera.spectating) setSpectator(false);
    if (settings.vessel !== "a320") {
      settings.vessel = "a320";
      onSettingsChange(["vessel"]);
      camera.switchVessel("a320");
    }
    tools.land("earth", f.lat, f.lon);
  };
  let airportPreviousWeather: typeof settings.weather | null = null;
  airportHooks.live = () => {
    airportPreviousWeather ??= settings.weather;
    settings.weather = "real";
    metarTick();
    tools.setDate(new Date(Date.now() - Math.max(0, settings.trafficDelay ?? 0) * 1000).toISOString());
    tools.warp(1);
  };
  let airportMetarCode = "",
    airportMetarAt = -Infinity;
  let airportMetar: WeatherState | null = null;
  let airportMetarPending = false;
  const airportWeather = () => {
    const S = airportState();
    if (!S) return { summary: "", metar: "" };
    if (airportMetarCode !== S.code) {
      airportMetarCode = S.code;
      airportMetarAt = -Infinity;
      airportMetar = null;
      airportMetarPending = false;
    }
    if (!airportMetarPending && performance.now() - airportMetarAt > 30_000) {
      const code = S.code;
      airportMetarPending = true;
      airportMetarAt = performance.now();
      void realWeather.stationWeather(code).then((w) => {
        if (airportMetarCode !== code) return;
        airportMetar = w;
        airportMetarPending = false;
      });
    }
    const w = camera.weatherNow;
    const place = camera.weatherPlace();
    const U = unitsFor(settings);
    const wind = w
      ? `${Math.round(windFromAt(w, S, place?.days ?? 0))
          .toString()
          .padStart(3, "0")}° / ${U.fSpd(w.wind.u10)}${w.wind.gust > 0 ? ` G ${U.fSpd(w.wind.u10 + w.wind.gust)}` : ""}`
      : "—";
    const sky = w?.layers.map((l) => `${coverWord(l.cover)} ${U.fAlt(l.base)} AGL`).join(" · ") || "—";
    const air = w?.air;
    return {
      state: w ?? undefined,
      direction: w ? windFromAt(w, S, place?.days ?? 0) : 0,
      summary: `${t("Simulated weather")} (${tr(WEATHER_NAMES[settings.weather])}) · ${t("Wind")} ${wind} · VIS ${w ? (w.visibility / 1000).toFixed(1) : "—"} km · ${sky}${air ? ` · ${air.T} °C · QNH ${Math.round(air.qnh)} hPa` : ""}`,
      metar: airportMetar?.report ?? `${S.code} · ${t(airportMetarPending ? "METAR loading…" : "METAR unavailable")}`,
    };
  };
  const airportSceneFrame = () => {
    const S = airportState();
    if (!S) {
      if (airportPreviousWeather !== null) {
        settings.weather = airportPreviousWeather;
        airportPreviousWeather = null;
        touch();
      }
      camera.trafficAirport = undefined;
      return;
    }
    if (camera.trafficAirport?.code !== S.code) {
      const state = {
        code: S.code,
        net: null as import("./game/airportnet").AirportNet | null,
        weather: null as WeatherState | null,
        activity: null as AirportActivity | null,
      };
      camera.trafficAirport = state;
      void loadAirportNet(S.code, S.lat, S.lon).then((net) => {
        if (camera.trafficAirport !== state) return;
        state.net = net;
        state.activity = net ? new AirportActivity(net, S.code) : null;
      });
    }
    const place = camera.weatherPlace();
    const real = place ? realWeather.at({ ...place, lat: S.lat, lon: S.lon, h: 0 }, settings.wind).state : null;
    const w = airportMetarCode === S.code && airportMetar ? airportMetar : real;
    camera.trafficAirport!.weather =
      settings.weather === "real" ? w : place ? weatherAt(settings, { ...place, lat: S.lat, lon: S.lon }, place.days, null) : null;
    if (w && camera.weatherReal !== w) {
      camera.weatherReal = renderer.weatherReal = w;
      touch();
    }
  };
  // (the eye off the view's frame's origin on the camera's axes — as the renderer adds it to the traffic's meshes and lamps: the traffic's
  // lights' sectors and sounds from there, 2 Dec 2026)
  const viewEye = (): readonly number[] => {
    const s = camera.viewController().s;
    return s.ship && renderer.shipPose ? shipToCamera(renderer.shipPose, s.shipLookYaw, s.shipLookPitch).t : [0, 0, 0];
  };
  const airportUi = new AirportUi({
    settings,
    quit: () => panel.toast(t("Airport view left — the free camera stays here")),
    radio: () => airportRadio,
    clock: () => (camera.trafficClock ? camera.trafficClock() : Date.now() / 1000),
    network: () => camera.trafficAirport?.net ?? null,
    activity: (enabled) => airportExperience(camera, enabled),
    weather: airportWeather,
    cameraSettings: () => camPanel?.toggle(true),
    changeWeather: (preset, wind) => {
      settings.weather = preset;
      if (wind !== undefined) settings.wind = wind;
      touch();
    },
  });
  // (the airport's radio — traffic/atc.ts, PLAN-AEROPORT-AAA V10: the tower's and the crews' exchanges made from its movements, said
  // through the radio's band; the last lines on its panel)
  let airportAtc: AirportAtc | null = null;
  const airportRadio: AtcLine[] = [];
  const airportAtcFrame = () => {
    const S = airportState();
    if (!S) {
      airportAtc = null;
      return;
    }
    // (made again when the airport or the radio's language changes — settings.atcRadio: French to French crews at a French airfield,
    // or every exchange in French, or in English)
    if (!airportAtc || airportAtc.tower !== towerName(S.name) || airportAtc.radio !== settings.atcRadio)
      airportAtc = new AirportAtc(towerName(S.name), S.code, settings.atcRadio);
    const lines = airportAtc.step(
      S.queue.map((q) => ({
        id: q.c.id,
        cs: q.c.cs,
        reg: q.c.reg,
        dep: !!q.dep,
        gnd: q.c.gnd,
        eta: q.eta,
        speed: Math.hypot(...q.c.v),
        over: q.c.over,
        runway: q.way.name.split(" ").pop() ?? "",
      })),
    );
    for (const l of lines) {
      airportRadio.push(l);
      if (airportRadio.length > 8) airportRadio.shift();
      // (a film's: the line kept with its frame — its voice made after the film, said in step with it: VIDEOS-PROMO §10)
      sound.tape?.voice({ who: l.who, text: l.text, lang: l.lang, id: l.id });
      voice.say({
        id: `atc:${l.id}:${l.text}`,
        text: l.text,
        speaker: l.who === "tower" ? "tower" : "pilot",
        priority: 3,
        radio: true,
        ttl: 25_000,
        lang: l.lang,
        voiceKey: l.who === "pilot" ? l.id : undefined,
      });
    }
  };
  // (the airliners' engines heard from the view — PLAN-AEROPORT-AAA V16 —: the airport view's; not asked — it is left, the time held —,
  // they fall silent: engine.ts settle())
  const airportSoundFrame = () => {
    if (airportState() && settings.sound && settings.animate && session.moving)
      sound.trafficFrame(camera.trafficSounds(camera.viewController(), viewEye()));
  };
  const airportCaptionFrame = () => {
    airportAtcFrame();
    airportSoundFrame();
    airportUi.frame(performance.now());
    const A = airportState();
    const cap = A ? airportCaption() : null;
    const lines = A
      ? [
          `${A.code} · ${cap?.free ? t("About the airport").toUpperCase() : cap?.dep ? t("DEPARTURES") : t("ARRIVALS")}`,
          cap ? cap.title : t("Waiting for the next movement"),
          cap
            ? cap.free
              ? [cap.line, t("Following aircraft")].filter(Boolean).join(" · ")
              : [
                  cap.line,
                  tf("Runway {0}", cap.runway.split(" ").pop() ?? ""),
                  cap.dep
                    ? cap.eta > 0
                      ? tf("Lift-off in {0}", fmtClock(cap.eta))
                      : t("Airborne")
                    : cap.eta > 0
                      ? tf("Touchdown in {0}", fmtClock(cap.eta))
                      : t("Landed"),
                ]
                  .filter(Boolean)
                  .join(" · ")
            : A.name,
          `● ${AIRPORT_MODE_LABEL[A.dir.mode].toUpperCase()}${A.dir.mode === "auto" ? ` · ${AIRPORT_MODE_LABEL[A.shot]}` : ""}`,
        ]
      : null;
    const key = lines ? lines.join("|") : "";
    if (airportCap.dataset.key === key) return;
    airportCap.dataset.key = key;
    airportCap.hidden = !lines;
    if (!lines) return;
    const [tag, title, line, shot] = lines;
    airportCap.replaceChildren(
      Object.assign(document.createElement("div"), { className: "ac-tag", textContent: tag }),
      Object.assign(document.createElement("div"), { className: "ac-title", textContent: title }),
      Object.assign(document.createElement("div"), { className: "ac-line", textContent: line }),
      Object.assign(document.createElement("div"), { className: "ac-shot", textContent: shot }),
    );
  };
  let fpsAcc = 0;
  let fpsN = 0;
  let fps = 0;
  /** the flight's time and the wall's, this meter's window, while it runs [s]; their rate; its windows under 0.9 in a row;
   *  said, when [ms] */
  let slowSim = 0;
  let slowWall = 0;
  let slowRate = 1;
  let slowRun = 0;
  let slowSaid = false;
  let slowSaidAt = -1e9;
  let hudTimer = 0;
  /** the ground's heights last seen (renderer.groundStamp) */
  let groundSeen = "";
  /** the time played this visit — the game running, no menu over it [ms] (the pause's context) */
  let playedMs = 0;
  const menuPad = new MenuPad();
  // the game out of view — the tab put aside, the window minimised (src/game/out-of-view.ts; audit AR-02, NET-14; Sam's
  // choice of 13 Nov 2026): saved as it goes; alone, a flight paused and the pause saying how long at the return; in a
  // room nothing stops — the others told, our scene on the room's hour at the return, said
  const outOfView = new OutOfView(
    {
      inRoom: () => !!netPanel.net?.room,
      playing: () =>
        firstFrame &&
        !startupFailed &&
        !session.paused &&
        !session.frozen &&
        !titleScreen.isOpen &&
        !renderer.offlineActive &&
        !replay.active &&
        !playerSettings.isOpen &&
        !pauseMenu?.isOpen,
      save: () => persistence.leaving(),
      pause: (why) => (pauseMenu ??= makePauseMenu()).open(why),
      repause: (why) => {
        panel.toast(why);
        return !!pauseMenu?.setWhy(why);
      },
      presence: (away, s) => netSession.outOfView(away, s),
    },
    () => ({
      away: tr({
        fr: "Le jeu s'est mis en pause en passant hors de vue (onglet ou fenêtre masqués).",
        en: "The game paused as it went out of view (its tab or window hidden).",
      }),
      back: tr({
        fr: "En pause pendant {0} hors de vue : rien n'a avancé. Reprenez quand vous êtes prêt.",
        en: "Paused for {0} out of view: nothing moved on. Resume when ready.",
      }),
    }),
  );
  outOfView.watch(document);
  let lastStats: FrameStats | null = null;
  // (the images finished at the last look of the hot machine's cadence)
  let cadenceFrames = -1;
  /** the loop's frames; this frame's view pose and the flight's accepted state (game/view-pose.ts — audit AR-07) */
  let frameNo = 0;
  let viewPose: ViewPose | null = null;
  let simState: SimState | null = null;
  /** a network step of the frame on its own: an exception caught, counted (`__bh.net.net.inbound.failed` with the
   *  events'), told once by its message (debug.ts caught) */
  // the craft's poses and instruments for the renderer, made before its image is encoded (game/craft-feed.ts — AR-04, AR-12)
  const craftFeed: CraftFeed = new CraftFeed({
    renderer,
    camera,
    settings,
    sim,
    session,
    canvas,
    netSession,
    cockpitScreens,
    cockpitChrono,
    cockpitTravel,
    jetPoser,
    jetPcd,
    pcdStats,
    a320Poser,
    a320GlassSim,
    a320Mcdus,
    deckPoser,
    shuttleDeck,
    shuttlePages,
    shuttleDeckCtl: () => (fleet.active === "shuttle" ? shuttleControls() : null),
    heliDeck,
    heliDeckCtl: () => (isHeli(fleet.active) ? heliControls() : null),
    deckGame,
    deckMarker,
    deckCtl: () => deckCtl,
    taxiGuide,
    film: () => recs.screens,
  });
  // the frame's stages in their guards (game/frame.ts — audit AR-03, wave 4.8): a stage that throws said once (a toast, the
  // journal, the graphics diagnostic), set aside, tried again every 5 s; back, said so
  const STAGE_NAMES: Record<string, { fr: string; en: string }> = {
    flight: { fr: "le vol", en: "the flight" },
    "on foot": { fr: "à pied", en: "on foot" },
    "flight figures": { fr: "les chiffres du vol", en: "the flight's figures" },
    missions: { fr: "les missions", en: "the missions" },
    traffic: { fr: "le trafic", en: "the traffic" },
    overlays: { fr: "les repères de la vue", en: "the view's marks" },
    "the flight's drawing": { fr: "le dessin du vol", en: "the flight's drawing" },
    replay: { fr: "le replay", en: "the replay" },
    sky: { fr: "le ciel", en: "the sky" },
    voyage: { fr: "le voyage", en: "the voyage" },
    instruments: { fr: "les instruments", en: "the instruments" },
    music: { fr: "la musique", en: "the music" },
    alarms: { fr: "les alarmes", en: "the alarms" },
    "the frame's state": { fr: "l'état de l'image", en: "the frame's state" },
    "the craft's poses": { fr: "les poses de l'appareil", en: "the craft's poses" },
  };
  const frameGuard = new FrameGuard({
    say: ({ stage, error, back }) => {
      const name = STAGE_NAMES[stage] ? tr(STAGE_NAMES[stage]) : stage;
      if (back) return panel.toast(tf("{0}: working again", name));
      caught(`frame (${stage})`, error);
      gpuDiagnostics.record("frame-stage", `${stage}: ${error instanceof Error ? error.message : String(error)}`);
      panel.toast(tf("A part of the game failed ({0}) — set aside, the image goes on; tried again every 5 s", name));
    },
  });
  const netGuard = (what: string, f: () => void) => {
    try {
      f();
    } catch (e) {
      const I = netPanel.net?.inbound;
      if (I) {
        I.failed++;
        I.lastFailure = `frame ${what}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 200);
      }
      caught(`net frame (${what})`, e);
    }
  };
  // (the jitter probe: off, nothing gathered; its own clock — the steps the flight was given)
  const jitterProbe = new JitterProbe();
  const camProbe = new CamProbe();
  let jitterClock = 0;
  // (D1: the Sun's height at the eye, asked again every 5 s or 20 km — it moves slowly)
  let envSunAt = Number.NEGATIVE_INFINITY;
  let envSun = { lat: 0, lon: 0, deg: 0 };
  /** the probe's lever: the flight stepped by this each turn whatever the loop's interval [s] (null: the interval) */
  let jitterStep: number | null = null;
  renderer.onSubmitDone = (sub, done) => jitterProbe.submitted(sub, done);

  // (a Windows laptop drawing on its integrated GPU — Chrome ignores the page's "high-performance" there —: said as soon as
  // the adapter is known, never tied to the first image — on such a chip the shaders compile for minutes, the player in front
  // of the loading screen, then of a game whose sky stays black while the tracer compiles (louis-pc's Intel, 22 Dec 2026:
  // first image 15 s, the tracer's kernel 196 s, the Earth not settled at 600 s). The loading screen's line while it is up
  // — where the wait is —; a toast once the game shows (the intro
  // gone), pointing to Settings › Graphics › Graphics card, each start until put away — unless the title shows its card;
  // the next start on the dedicated GPU confirmed once. gpu-choice.ts, ui/gpu-tip.ts; TARS's state: game/tools.ts)
  let gpuTold = false;
  const gpuTip = () => {
    const v = gpuChoice.verdict;
    if (v?.kind === "integrated") {
      if (!v.dismissed && !titleScreen.isOpen) panel.toast(gpuToastText());
    } else if (v?.kind === "fixed") {
      panel.toast(gpuFixedText(v.label));
      gpuChoice.acknowledge();
    }
  };
  gpuChoice.onChange((v) => {
    splash.gpuNote(v?.kind === "integrated" && !v.dismissed ? gpuIntroText() : null);
    if (!v || gpuTold || v.kind === "ok") return;
    gpuTold = true;
    if (v.kind === "integrated") gpuDiagnostics.record("integrated-gpu", v.label);
    void splash.gone.then(gpuTip);
  });
  const loop = (now: number) => {
    if (startupFailed) return;
    requestAnimationFrame(loop);
    cpuProf.begin();
    // (the invariants watching the game — src/verify/runtime.ts, __bh.verify: the last frame's state, read once; Labo › Verification)
    verifyMonitor.watching = settings.verifyWatch;
    verifyMonitor.tick(camera);
    // (a film's sound — PV3, audio/film-sound.ts —: the pass after a captured frame's step tapes its calls, no other)
    sound.tape?.pass();
    // (a recording's sound — RV4 —: every pass taped, into the frame it keeps next)
    recs.pass();
    // (never back: the first frame's stamp — its vsync's — may precede the performance.now() taken as the loop
    // began; a negative step put the clock 0.06 s back with the ship's place left where it was — at 7.7 km/s,
    // the station's scene started a kilometre off it, drifting away at a metre a second)
    // (the wall's time since the last frame, whole — the frame rate's (audit AR-06: counted on the bounded step, a 400 ms gap
    // was 100 ms and the rate shown optimistic exactly when it stuttered) —, and the step's, bounded to 0.1 s)
    const wallDt = Math.max(0, (now - last) / 1000);
    const dt = Math.min(0.1, wallDt);
    // (the flight's clock: the frame's time while it runs — frozen, only the steps move it)
    if (!session.frozen && !session.paused && !session.gpuHeld && !session.waitHeld && !replay.active && !renderer.offlineActive)
      advanceFrameClock(dt * 1000);
    if (!session.paused && firstFrame) playedMs += dt * 1000;
    // (the flight's time against the wall's while it runs — under 10 images/s the step's bound slows it: said, below)
    if (session.runs) {
      slowSim += dt;
      slowWall += wallDt;
    }
    // (the rain's: only while the time runs — paused, the drops stand still)
    if (session.moving && settings.animate) renderer.rainClock += dt;
    // (the display's refresh: the shortest of the loop's intervals, found once — the frame budget is fitted to it; quality-policy
    // displayRefresh)
    loopIv.push(now - last);
    if (loopIv.length > 31) loopIv.shift();
    if (loopIv.length >= 15) renderer.refreshMs = displayRefresh(loopIv, renderer.refreshMs);
    last = now;
    fpsAcc += wallDt;
    if (fpsAcc > 0.5) {
      fps = fpsN / fpsAcc;
      // (under 10 images/s the flight runs slower than the wall's time — the step bounded at 0.1 s (audit AR-02, wave 4.2):
      // said once it lasts 2 s — four meter windows in a row: a compile's single long frame is one, not said —, again once
      // it has come back and a minute has passed; its rate on the frame-rate meter while it lasts)
      slowRate = slowWall > 0.4 ? slowSim / slowWall : 1;
      slowRun = slowRate < 0.9 ? slowRun + 1 : slowRate > 0.95 ? 0 : slowRun;
      if (slowRun === 0) slowSaid = false;
      if (slowRun >= 4 && !slowSaid && now - slowSaidAt > 60_000) {
        slowSaid = true;
        slowSaidAt = now;
        panel.toast(tf("Under 10 images/s: the flight runs at {0} of real time", `${Math.round(slowRate * 100)} %`));
      }
      slowSim = slowWall = 0;
      fpsAcc = 0;
      fpsN = 0;
      // (the frame rate in its corner, when asked — Settings › Render › Show the frame rate)
      fpsMeter.hidden = !settings.showFps;
      if (settings.showFps)
        fpsMeter.textContent =
          fps > 0
            ? `${fps.toFixed(0)} fps · ${(1000 / fps).toFixed(1)} ms${slowRun > 0 ? ` · ${t("time")} ${Math.round(slowRate * 100)} %` : ""}`
            : "— fps";
      const compiling = renderer.compilesPending;
      // (B4: the calibration's line — shown while it runs, its Stop, and "ready" a few seconds —; the meter shown for it alone too)
      const notice = loadsAction.notice();
      calibNotice.update(notice);
      compileMeter.hidden = compiling === 0 && !notice.shown;
      compileMeter.dataset.compiling = compiling ? "1" : "0";
      compileMeter.dataset.pending = String(compiling);
      // (C1: the Labo's « Loads », the register A1 and the wait state, while it shows them)
      if (labLoads.el.isConnected && panel.isOpen) labLoads.update(loadsAction.summary());
      if (compileLight.dataset.pending !== String(compiling)) {
        compileLight.dataset.pending = String(compiling);
        compileLight.textContent = String(compiling);
      }
      // (which: the kernel and the features of its variant — the first one, the others counted)
      if (compiling) {
        const now = renderer.compilingNow;
        // (and the time left: the wait state's — C1: the scene's tracer's once a compile's pace is known, a stage's own —, or the
        // scene's tracer's for a background compile)
        const w = waitTracker.state;
        const eta = w.waiting && w.etaS !== null ? w.etaS : renderer.sceneCompileEta();
        const left = eta && eta > 0 ? ` · ~${clock(eta)}` : "";
        compileText.textContent = now.length
          ? `${t("Compiling shaders")} · ${now[0]}${compiling > 1 ? ` · +${compiling - 1}` : ""}${left}`
          : `${t("Compiling shaders")} · ${compiling}${left}`;
      }
      updateDataMeter(now);
    }
    // (frozen: an automation steps the simulation itself, frame by frame — see __bh.step)
    // (frozen: an automation steps the simulation itself — __bh.step; an offline render or a video: the
    // scene held, or stepped by the video itself)
    // (a menu holding the game — the title, the pause, the missions: the pad moves in it, the flight
    // does not read it meanwhile)
    // (in a room the pause does not hold the game — its clock is the room's —: the pad moves in the menu all the
    // same, and the craft reads none of it meanwhile)
    const pauseUp = !!pauseMenu?.isOpen || playerSettings.isOpen;
    if (session.paused || pauseUp) menuPad.tick(camera.pad.poll(), now, titleScreen.isOpen || pauseUp);
    camera.padFrame = !session.paused && pauseUp ? null : undefined;
    // (each stage of the frame in its guard — game/frame.ts, audit AR-03: an exception in one costs that stage, said once, set
    // aside and tried again every 5 s; never the image — before 13 Nov 2026 the flight's step throwing froze it, 0 frames in 2 s)
    // (a GIS track played — PLAN-DRONE-AAA D2 —: its clock stepped by the game's before the camera is placed, the drone's pose the
    // one of the instant this frame shows; stopped with the game's time)
    frameGuard.run("drone playback", () =>
      droneSession.frame(session.paused || session.frozen || !settings.animate || replay.active ? 0 : dt),
    );
    frameGuard.run("flight", () => {
      if (session.runs) {
        // (the flight plan's guidance speaking: a waypoint passed, its end, the bingo)
        if (camera.nav.say) {
          panel.toast(camera.nav.say);
          camera.nav.say = null;
        }
        if (camera.chal?.say) {
          panel.toast(camera.chal.say);
          camera.chal.say = null;
        }
        // (an aerobatic figure: its cues, its marks)
        if (camera.aero?.say) {
          panel.toast(camera.aero.say);
          camera.aero.say = null;
        }
        // (the gamepad felt in the hands — V5: the buffet's shaking, a touchdown's jolt; six times a second at most)
        padFeel(now);
        // (a fight: what it says, what is heard — the gun, the launches, the explosions at their distance, the
        // missile warning)
        const CB = camera.combat;
        leftBehind.step(fleet.active, !!CB);
        if (CB) {
          if (CB.say) {
            panel.toast(CB.say);
            CB.say = null;
          }
          sound.combatFrame(CB.world.firing && CB.world.stores.gun > 0);
          for (const e of CB.events) {
            if (e.kind === "launch") {
              if (e.who === "blue") {
                sound.combatCue("launch");
                replayEv |= EV.LAUNCH;
              } else alarms.event("launch");
            } else if (e.kind === "explode" && CB.last) {
              const d = Math.hypot(e.p[0] - CB.last.p[0], e.p[1] - CB.last.p[1], e.p[2] - CB.last.p[2]);
              if (d < 8000) replayEv |= EV.BOOM;
              sound.combatCue("explode", { dist: d, size: e.size });
            } else if (e.kind === "hit" && e.on === "player") sound.combatCue("hit");
          }
          // (TARS as the backseater — I2 —: the missiles at us, the bandits by their BRAA, a hit, a kill called)
          if (settings.f35ThreatCalls && camera.piloting)
            for (const c of camera.threatsStep()) {
              // (the picture Darkstar's — I4 —, the missiles at us TARS's)
              const awacs = settings.f35RadioRoles !== false && threatRole(c.kind) === "awacs";
              voice.say({
                text: c.text,
                speaker: awacs ? "awacs" : "tars",
                priority: c.priority,
                ttl: c.priority === 1 ? 6000 : 12_000,
                radio: awacs,
                about: "fight",
              });
            }
          CB.events = [];
        } else sound.combatFrame(false);
        if (cpuProf.time("flight (camera.update)", () => sim.step(jitterStep ?? dt))) {
          changed = true;
          guiDirty = true;
        }
      }
    });
    // (C3 — the flight held by a wait — the world not shown, D7 —: the view's own blend between mounts goes on on the frame's time, the
    // flight not stepped: the cockpit forced at the wait's start was never reached — the camera.update that eases it runs with the
    // flight's step, held —, the chase's pose kept the whole wait (RM11's e2e, 16 Dec 2026))
    if (session.holder() === "wait" && camera.piloting && !camera.spectating)
      frameGuard.run("wait view", () => {
        const easing = !!camera.mountAnim || settings.shipMount !== camera.lastMount;
        camera.stepMount(dt, true);
        if (easing || camera.mountAnim) changed = true;
      });
    // what the renderer draws of the flight (the ship, its flames, the predicted path) — an offline job
    // or a video holds its own
    frameGuard.run("on foot", () => {
      characterHud.update(now);
      padCard.update(now);
      armCard.update(now);
      autoStrip.update(now);
      footStep();
      flightHud.onFoot(camera.character.active);
      footHud.show(camera.character.active && !flightHud.mapView);
      footHud.update(now);
      sceneryHitboxes.update(
        now,
        camera.character,
        renderer.earthScenery.contact,
        settings.fov,
        settings.sceneryHitboxes && !flightHud.mapView,
        canvas,
      );
    });
    const pil = flying();
    // (a recording filmed — RV7 —: its figures, the HUD's and the cockpit's screens', in place of the held flight's)
    const info = pil
      ? recs.play
        ? recs.play.info
        : (frameGuard.run("flight figures", () => cpuProf.time("flight figures (flightInfo)", () => camera.flightInfo()), null) ?? null)
      : null;
    // (flying together: ours sent, the others placed — before the render's figures: their contrails come with ours — ui/netsession.ts)
    // (each in its own guard — RD1, audit AR-03: what another member sent, if it slipped past the input's reading, costs
    // its own step, counted and told once, never the image: before 13 Nov 2026 one malformed event froze every member's)
    // (a recording filmed — RV7 —: the room left as when the game is out of view — the scene's time the recording's, never set on the
    // room's hour, nor our craft sent; its craft drawn as recorded (recs.reapply) —; the film over, the scene set on the room's hour)
    if (!!recs.play !== filmAway.on) {
      filmAway.on = !!recs.play;
      const s = (performance.now() - filmAway.at) / 1000;
      filmAway.at = performance.now();
      netGuard("session", () => netSession.outOfView(filmAway.on, s));
    }
    if (!recs.play) netGuard("session", () => netSession.frame(dt));
    // (his controls handed to us: we fly his craft, our loss is over with)
    if (netSession.helmTaken !== helmSeen) {
      helmSeen = netSession.helmTaken;
      ownLoss.drop();
    }
    if (!netSession.follow) ownLoss.end();
    const inRoom = !!netPanel.net?.room;
    if (wasInRoom && !inRoom) ownLoss.left();
    wasInRoom = inRoom;
    frameGuard.run("war autopilot", () => warWatchFrame());
    frameGuard.run("missions", () => {
      missionHud.tick();
      instructorPanel.tick();
    });
    // (the real traffic about its focus — traffic/focus.ts (Sam, 24 Nov 2026: always on, the free camera with no craft too) —:
    // the flown craft, else the view's eye (a spectator's, the free camera's, a subject's or a tour's view — its final pose
    // over the WGS84 Earth); asked when due — off by the setting, offline, far from the Earth, under the title screen: its
    // scene is no flight, and its menus would sit over the labels — the relay's and its sources' quota kept for play)
    frameGuard.run("traffic", () => {
      const vc = camera.viewController();
      const craft = camera.piloting ? camera.geoNow() : null;
      const view = vc === camera && camera.piloting ? craft : vc.geoNow();
      // (SOHO's visit goes through 1995 to 2026: none of today's traffic in it)
      const traffic = settings.traffic && sohoTour.visit.mode === "off";
      const F = trafficFocus.update({ on: traffic && !titleScreen.isOpen, craft, view });
      const here = trafficFocus.here;
      camera.trafficAt = here ? { lat: here.lat, lon: here.lon, alt: here.alt, airR: F?.airR } : null;
      trafficFeed.delay = settings.trafficDelay ?? 0;
      // (a film's clock behind the wall's: what its frames still draw kept — VIDEOS-PROMO §10)
      trafficFeed.lag = camera.trafficClock ? Math.max(0, Date.now() / 1000 - camera.trafficClock()) : 0;
      trafficFeed.airEvery = airportState() ? 10 : TRAFFIC_FEED.airEvery;
      // (the airport view's queue: those whose history does not reach the moment drawn — a launch's first minutes — their traces asked;
      // PLAN-AEROPORT-AAA D7)
      {
        const AS = airportState();
        if (AS && AS.queue.length) {
          // (the moment drawn on the traffic's own clock — controller/traffic.ts —, not the page's)
          const drawn =
            (camera.trafficClock ? camera.trafficClock() : (camera.trafficT ?? Date.now() / 1000)) - (settings.trafficDelay ?? 0);
          const short = AS.queue
            .map((x) => x.c.id)
            .filter((id) => {
              const T = trafficFeed.planes.get(id);
              return !!T && (T.hist[0]?.t ?? Number.POSITIVE_INFINITY) > drawn - 10;
            });
          if (short.length) trafficFeed.backfill(short.slice(0, 6));
        }
      }
      trafficFeed.tick(now / 1000, F, traffic);
      {
        const live =
          traffic &&
          trafficFeed.status === "live" &&
          trafficFeed.attribution.length > 0 &&
          (trafficFeed.planes.size > 0 || trafficFeed.ships.size > 0);
        const txt = live ? trafficFeed.attribution.join(" · ") : "";
        if (trafficCredit.textContent !== txt) trafficCredit.textContent = txt;
        trafficCredit.hidden = !settings.showLicenses || !live;
      }
      airportSceneFrame();
      airportCaptionFrame();
    });
    netGuard("match", () => netMatch.frame());
    netGuard("voice", () => netVoice.frame());
    // (who speaks: a mark before his name)
    // (the real traffic's labels and lights — controller/traffic.ts —, from the view: the craft's, a spectator's, the free
    // camera's with no craft; none under the title screen nor in a replay)
    frameGuard.run("overlays", () => {
      const vc = camera.viewController();
      const u = unitsFor(settings);
      // (SC5: the radar's locked and designated tracks, tagged by the scanner's labels)
      viewOverlay.scanRadar = { lock: camera.radar.lock ?? null, selected: camera.pictureSelected ?? null };
      viewOverlay.trafficMarks =
        !replay.active && !titleScreen.isOpen
          ? [
              ...(settings.traffic && sohoTour.visit.mode === "off"
                ? [...camera.trafficOverlay(u.fAlt, vc, viewEye()), ...camera.seaOverlay(u.fSpd, vc)]
                : []),
              ...camera.carrierOverlay(u.fSpd, vc),
            ]
          : [];
      // (PLAN-PHARES-AAA PH7: the lighthouses about the view — the scanner's ident labels)
      viewOverlay.lighthouseMarks = !replay.active && !titleScreen.isOpen ? lighthouseMarks(vc, settings) : [];
      // (the GIS viewer's points — gis/marks.ts —: in the free camera without a craft, near Earth, Moon or Mars)
      gisMarkCount = 0;
      if (!gisHidden() && !replay.active && !titleScreen.isOpen && gis.features.size) {
        const b = activeGisBody(vc);
        const E = b ? bodyViewOf(vc, b) : null;
        const g = E ? vc.geoNow() : null;
        if (E && b && g) {
          const marks = gisMarks(
            gis,
            {
              body: b,
              p0: E.p0 as [number, number, number],
              toCam: (v) => E.toCam(E.toHome(v)) as [number, number, number],
              lat: g.lat,
              lon: g.lon,
            },
            {
              ground: (lat, lon) => groundRelief(b, bodyFixedOf(b, lat, lon, 0)),
              geoid: (lat, lon) => (b !== "earth" ? 0 : geoidMap() ? geoidN((lat * Math.PI) / 180, (lon * Math.PI) / 180) : null),
            },
          );
          gisMarkCount = marks.length;
          viewOverlay.trafficMarks.push(...marks);
        }
      }
      gisDrapeFrame(vc);
      gisLinesFrame(vc);
      // (the airport view's tags over its aircraft — ui/airportui.ts, PLAN-AEROPORT-AAA AAA-3)
      if (airportState())
        for (const m of viewOverlay.trafficMarks) if (!m.id.startsWith("sea:") && !m.id.startsWith("gis:")) m.tag = airportUi.tagOf(m.id);
      // (the ships' lamps, drawn by the overlay: what the sea mirrors of them — world/shore-lights)
      renderer.shipLamps = shipLampsOf(viewOverlay.trafficMarks);
      renderer.trafficLamps = viewOverlay.trafficMarks.flatMap((m) =>
        m.id.startsWith("sea:") || m.id.startsWith("gis:")
          ? []
          : m.lights
              .filter((l) => l.on)
              .map((l) => {
                const c = (l.colour.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
                return { at: l.at, colour: c.map((x) => (x / 255) ** 2.2 * 3), size: l.size };
              }),
      );
      viewOverlay.netTags = netSession.tags.map((g) => (netVoice.speaking(g.slot) ? { ...g, name: `◉ ${g.name}` } : g));
    });
    if (netSession.ships.length) changed = true;
    if (
      !renderer.offlineActive &&
      !replay.active &&
      // (a recording filmed — RV7 —: the flight drawn is the recording's, set by its source)
      !recs.play &&
      frameGuard.run("the flight's drawing", () => cpuProf.time("free-fall prediction", () => sim.applyRender(info)), false)
    )
      changed = true;
    // (another player followed: his flame as the flown craft's — ui/netsession.ts)
    netSession.afterRender();
    // (a recording's ten minutes reached: told once — RV7)
    if (recs.recorder.full && !recs.recorder.active && recFullSaid !== recs.last) {
      recFullSaid = recs.last;
      renderDialog.takeChanged("recording");
      panel.toast(tf("Recording stopped at {0} s (10 minutes at most) — Render › Video films it", recs.recorder.seconds.toFixed(0)));
      transport?.update(true);
    }
    // (the frame rate cap: no new image before its interval. Counted in whole display refreshes once the refresh is known — the
    // loop runs at each one: an image every n of them, n the cap's interval in refreshes; in milliseconds less a quarter refresh
    // the images fell 2 then 3 refreshes apart at 60 on a 120 Hz screen, 3 to 5 at 30 — a judder at every other image (Q6 I7,
    // tests/e2e/cadence.e2e.test.ts); before the refresh is measured, the interval less a fraction of one)
    // (the cap in force: the player's, or with « Auto » the machine class's — 60 on the M1 Max, Sam 18 Dec 2026)
    const rfMs = renderer.refreshMs;
    const fpsCap = effectiveFpsCap(settings, renderer.classFpsCap);
    const capN = rfMs > 4 && fpsCap > 0 ? Math.max(1, Math.round(1000 / fpsCap / rfMs)) : 0;
    // (a film captured frame by frame — __bh.film, PLAN-VIDEOS-PROMO PV0 —: a frame drawn only when the film asks one, so the one captured
    // is the step's own — its motion, its blur —, never a later one converging over the frozen scene)
    const filmWaits = filmHold.on && filmHold.n <= 0;
    // (the title left by its settings, a game begun from there: its black hole ended)
    if (splash.putBy && session.runs) splash.dropBackdrop();
    const capped =
      filmWaits ||
      (now - renderedAt < (splash.idle ? TITLE_IDLE_MS : TITLE_COVERED_MS) && titleCovers()) ||
      (now - renderedAt < MAP_COVERED_MS && mapCovers()) ||
      (fpsCap > 0 &&
        !renderer.offlineActive &&
        (capN > 0 ? (now - renderedAt) / rfMs < capN - 0.5 : now - renderedAt < 1000 / fpsCap - 0.25 * (rfMs || 4)));
    if (filmHold.on && !capped) filmHold.n--;
    frameGuard.run("sky", () => {
      if (!capped) cpuProf.time("sky chart", () => updateChart());
      skyPanel.refresh();
    });
    // (the flown ship's ground, kept for its gear — a spectator's too, the view gone thousands of km: the Moon's
    // finer maps pinned, the Earth's tiles round it when the view is off the Earth. What is drawn on the Earth —
    // tiles, surface, scenery, their shadows — follows the camera whenever it is there; the streaming's lead, the
    // camera's own motion: renderer.ts)
    renderer.shipFocus = recs.play ? recs.play.focus : camera.piloting && !camera.character.active ? shipFocus() : null;
    // (the A320 flown: the navigation database's index and the tiles within 600 km asked, once a minute — its MCDU's points found at
    // the first typing, its ND's layers drawn: PLAN-A320-VOL-AAA N1)
    if (fleet.active === "a320" && camera.piloting && now - navWarmAt > 60_000) {
      const g = camera.geoNow();
      if (g) {
        navWarmAt = now;
        navWarm(g.lat, g.lon);
      }
    }
    // (the landing zone asked ahead from the deorbit's plan to the rollout: the entry autopilot to a runway of the Earth —
    // system/arrival-prefetch.ts)
    {
      const R = camera.entryRun;
      const site = camera.pilot.auto === "entry" && R?.site?.body === "earth" && R.site.runway && R.phase !== "plan" ? R.site : null;
      if (site && settings.earthTerrain) arrival.start(site, renderer.livePixelAngle);
      else if (arrival.key) arrival.cancel();
    }
    renderer.subjectFocus = subjectFocus();
    // (our own craft flown on by its autopilot while another player is followed: its ground too — game/heldcraft.ts)
    renderer.heldFocus = netSession.held.run((c) => shipFocus(c));
    // (CM3: the departure while the title or the entry's veil holds it, or while a voyage goes there)
    if (departure?.by === "title" && !titleScreen.isOpen && !gameEntry.busy) departure = null;
    if (departure?.by === "voyage") {
      const V = viewCamera();
      if (!V.voyage && !V.cineVoyage && !V.travel) departure = null;
    }
    renderer.departure = departure ? { body: "earth", c: departure.c, altKm: departure.altKm } : null;
    // (the game's flight view — a craft flown, not on foot, not the photo mode —: the image's Camera profile when auto, Q6 I6)
    renderer.flightView = camera.piloting && !camera.character.active && gameMode() === "ship";
    const ridden = renderer.shipFocus?.body === "earth" && !camera.spectating ? camera.activePoseNow() : null;
    if (ridden) {
      const ground = groundVelocity("earth", ridden.X, sim.time);
      renderer.carrierVelocity = bodyAxes(solarBody("earth")!, sim.time).map((a) =>
        a.reduce((sum, v, i) => sum + v * (ridden.V[i]! - ground[i]!) * 299792458, 0),
      ) as [number, number, number];
    } else renderer.carrierVelocity = null;
    renderer.onFoot = camera.character.active;
    // (finer heights come in under what rests on the ground — a craft set down on the coarse relief, inside the Grand
    // Canyon's rim: set on them at once, the clock held or not; a tripod, the free camera: the rig's own — groundChanged)
    const groundNow = renderer.groundStamp;
    if (groundNow !== groundSeen) {
      groundSeen = groundNow;
      camera.groundChanged();
    }
    // (the rain where the view is: the spectator's camera away from the ship — in orbit, under another sky —
    // has its own, or none)
    const viewer = camera.viewController();
    viewer.weatherReal = camera.weatherReal;
    renderer.rain = viewer.rainView();
    // (a storm's lightning — N5 —: each new flash's thunder, after its sound's flight)
    for (const f of renderer.lightning.drain()) audio.thunder(renderer.lightning.distance(f));
    // (a giant's lightning — P11 D5 —: the flashes the tracer draws there, found again on the CPU, each one's thunder after
    // its flight at the hydrogen's speed of sound — ~1 km/s; the camera in its clouds, as the tracer's "inside")
    const nc = renderer.nearCamera;
    if (nc && isGiant(nc.id)) {
      const top = GIANT_LAYERS[nc.id][0];
      // (at its level — PLAN-GEANTES-VOLUME V4 —: the squashed height by giantLevel, the shader's)
      const h = (Math.hypot(...nc.c) - 1) * nc.mR * giantLevel(nc.id, nc.c).kl;
      if (h < top.c + 3 * top.w + 30e3) {
        const a = airAt(solarBody(nc.id)?.atmosphere, h).a;
        for (const x of giantThunder.step(nc.id === "jupiter" ? 4 : 5, nc.c, nc.mR, nc.tc, nc.flow)) audio.thunder(x.dist, a);
      }
    }
    renderer.meterSpot = telescopeSpot();
    // (the replay — S3 —: its frame drawn again under its camera; else the flight kept on the tape, while it runs)
    frameGuard.run("replay", () => {
      if (replay.active && !renderer.offlineActive) {
        replay.frame(dt);
        changed = true;
      } else if (session.moving && !renderer.offlineActive && settings.animate && camera.piloting && !camera.spectating) {
        tape.tick(dt);
        const smp = camera.replaySample();
        if (smp) {
          // (the trails' state kept every 5 s, and at the tape's start)
          const snap = tape.clock - trailSnapAt >= TRAIL_SNAP_S || !tape.frames.length;
          const kept = tape.push(
            smp,
            camera.replayEvents() | replayEv,
            {
              pose: Object.fromEntries(REPLAY_KEYS.map((k) => [k, settings[k]])) as Partial<Settings>,
              time: sim.time,
              water: renderer.water.clock,
              exp: renderer.autoExposureEV,
              thrust: renderer.shipThrust,
              plasma: renderer.shipPlasma,
              jet: renderer.jetPose && { ...renderer.jetPose },
              ...((S) =>
                S
                  ? {
                      others: othersTo(renderer.combatOthers.slice(0, 24), (v) => mulSt(S, v)),
                    }
                  : { others: [] })(camAxesNow()),
              wakes: renderer.seaWakes,
              trail: camera.contrailStep,
              trailSnap: snap ? camera.contrails.snapshot() : undefined,
              booms: ((C) =>
                C?.last && C.booms.length
                  ? C.booms.map((b) => ({
                      w: enuToEcef(smp, [b.p[0] - C.last!.p[0], b.p[1] - C.last!.p[1], b.p[2] - C.last!.p[2]]),
                      age: C.t - b.t,
                      size: b.size,
                    }))
                  : [])(camera.combat),
            },
            replayFocus(smp),
          );
          if (kept && snap) trailSnapAt = tape.clock;
        }
        // (a craft set elsewhere — a scene, a jump —: the tape begun afresh)
        else if (tape.frames.length) tape.clear();
      }
    });
    replayEv = 0;
    // (a still view refines, traced, in the photo mode alone, and where that image is the better one — Sam, 2 Jan 2027: near the ground
    // the game's own drawing stays, as for Render › image —: paused or held, the raster draws on — for the Studio too, whose image or
    // film started from the photo mode waits for its data on a still view)
    renderer.photo = !!photoMode?.isOpen && !studio.active;
    renderer.rasterHold = !renderer.photo || stillByGame(renderer.stillView);
    renderer.skyDiscs = skyDiscsNow();
    renderer.looked = lookedBodiesNow();
    // (the telescope locked on its target — stabilised, controller/piloting.ts aimShipViews —: its disc still in the view)
    renderer.discsStill = settings.telescope && settings.lookAt ? settings.target : null;
    // (the GoPro lens taken or left: the image's size again, the HUD hidden under it — its marks would not meet the bent world)
    if (lensWanted() !== lensNow) {
      lensNow = !lensNow;
      renderer.lens = lensNow;
      camera.lensOn = lensNow;
      overlay.style.visibility = lensNow ? "hidden" : "";
      resize();
    }
    goproStrip();
    renderer.starMatrix = starMatrixNow();
    // (the craft's status, its instruments and poses before the image is encoded — audit AR-04, strategy §19.5: computed after
    // renderer.frame until 13 Nov 2026, each image drew the last loop's — the dashboard's stamp 6.5 ms old at the encoding, e2e
    // instruments-age; the cockpit's screens, the gear, the F-35's and the A320's surfaces, the A320's displays, the controls)
    let status: RangerStatus | null = null;
    if (pil && info) {
      // the Ranger's status (the telemetry; its changes go to the journal)
      try {
        status = cpuProf.time("Ranger status", () => rangerStatus(settings, camera, info, sim.time));
        tools.watch(status);
      } catch (e) {
        caught("Ranger status", e);
      }
    }
    // (the craft's poses and instruments — game/craft-feed.ts, out of main() since 13 Nov 2026, audit AR-12)
    // (a film — __bh.film —: the poses moved by its steps only, not by the wall's time the loop runs between its frames: the gear and the
    // control surfaces snapped from frame to frame, PLAN-VIDEOS-PROMO)
    const poseDt = filmHold.on ? filmHold.dt : dt;
    filmHold.dt = 0;
    frameGuard.run("the craft's poses", () => craftFeed.frame(pil, info, status, poseDt));
    // (the frame's two descriptions, made once and frozen — game/view-pose.ts, audit AR-07: the flight's accepted state and the
    // view's pose; the renderer still reads the settings — the render session moves it onto viewPose —, __bh and the tests read these)
    frameNo++;
    const drawn = camera.viewSettings();
    // (the GoPro's lens, else the flown drone's FPV camera — its airframe's field, DS2e: the flight HUD, which projects with the
    // player's field, is not shown then)
    const lensFov = lensNow
      ? goproRenderFov(canvas.width / Math.max(canvas.height * goproRowShare(canvas.width / Math.max(canvas.height, 1)), 1))
      : camera.droneLens(canvas.width / Math.max(canvas.height, 1))?.fovDeg;
    simState = frameGuard.run(
      "the frame's state",
      () => {
        const P = camera.piloting ? cpuProf.time("frame state (view-pose.ts)", () => camera.activePoseNow()) : null;
        return simStateOf({
          time: sim.time,
          frame: frameNo,
          gen: camera.flightGen,
          held: session.holder(),
          craft: P ? { id: fleet.active, X: P.X, V: P.V, ax: P.ax } : null,
        });
      },
      simState,
    )!;
    const pose = viewPoseOf(drawn, {
      time: sim.time,
      width: canvas.width,
      height: canvas.height,
      scale: governor.renderScale,
      frame: frameNo,
      fov: lensFov,
    });
    viewPose = pose;
    // (the EOTS's thermal view — PLAN-GUERRE-AAA W13b, system/thermal-view.ts —: asked while the F-35's EOTS page is drawn — its last draw
    // under half a second ago —, from the cockpit; the page leaves its video area to it while it runs)
    const ev = jetPcd.eotsView;
    // (W14h — the EOTS on the gaze: the renderer turns its line to the view's axis this frame — renderer.eotsGaze —, the video in the
    // helmet, our own craft seen through; the page draws from the last one)
    const inF35Cockpit = fleet.active === "f35" && settings.ship && settings.shipMount === "cockpit" && !camera.spectating;
    if (!inF35Cockpit && (jetPcd.eots.gaze || jetPcd.eots.hmd)) {
      jetPcd.eots.gaze = false;
      jetPcd.eots.hmd = false;
    }
    const gaze = jetPcd.eots.gaze && inF35Cockpit;
    const eotsHeadActive = inF35Cockpit && (jetPcd.eots.gaze || jetPcd.eots.hmd);
    syncEotsHeadExit(eotsHeadActive, gaze);
    jetPcd.gazeDir = gaze ? renderer.eotsGaze : null;
    renderer.eots =
      // (from the pilot's seat only — a free camera out (the spectator, a film's orbit) draws no EOTS over its own view)
      inF35Cockpit && ev && performance.now() - ev.at < 500 ? (gaze ? { ...ev, gaze: true, hmd: true } : ev) : null;
    renderer.seeThrough = gaze && !!renderer.eots;
    jetPcd.eotsVideo = renderer.eotsLive;
    // (a recording filmed: its frame's flight written again over what the room's session, the overlay and craft-feed set live)
    if (recs.play) recs.reapply();
    // (PLAN-SCANNER-AAA — the scanner: its key held long enough opens the wheel; its mode the setting's; its view this frame)
    {
      const now = performance.now();
      scanGestureDo(scanGesture.tick(now));
      if (isScanMode(settings.scannerMode)) scanner.setMode(settings.scannerMode);
      renderer.scan = scanner.view(scanPose !== null && scanner.wave ? scanner.wave.at + scanPose * SCAN_WAVE_MS : now);
      // (SC4, TAWS: the flown craft's height over the sea, while the scan shows and the craft flies)
      renderer.scanCraft = renderer.scan.active ? (camera.jetFigures()?.h ?? null) : null;
      // (SC6: the orbit flown about the body — the space mode's —, as the HUD reckons it)
      const spaceOn =
        renderer.scan.active && ((renderer.scan.held > 0 && renderer.scan.mode === "space") || renderer.scan.wave?.mode === "space");
      renderer.scanOrbit = spaceOn ? scanOrbitState(camera, info, sim.time) : null;
      // (SC7: its strip — its mode, the pulse or held, its legend)
      // (SC3, SC4, SC6: what it says besides its colours — read four times a second while it shows)
      if (renderer.scan.active && now - scanStripAt > 250) {
        scanStripAt = now;
        const L = renderer.scanLoad;
        const u = unitsFor(settings);
        const cells = renderer.nearCells();
        const sc = renderer.earthScenery.stats();
        const left = L ? (L.waiting ?? 0) + (L.inFlight ?? 0) + (L.coarse ?? 0) : 0;
        const r = L ? scanLoadRate.update(L.fine ?? 0, left, now) : null;
        const fl = renderer.scanPass?.floats;
        const sources = [
          [orthoCredit, "IGN"],
          [swissCredit, "swisstopo"],
          [luxCredit, "ACT"],
          [usaCredit, "USGS"],
          [mapterhornCredit, "Mapterhorn"],
        ]
          .filter(([e]) => !(e as HTMLElement).hidden)
          .map(([, n]) => n as string);
        scanStripExtra = {
          cells: cells ? { resident: cells.cells, wanted: cells.wanted } : null,
          forest: sc.status === "ready" || sc.trees > 0 ? { status: String(sc.status), trees: sc.trees } : null,
          sources: sources.length ? sources : ["Terrarium (SRTM)"],
          rate: r?.rate ?? null,
          etaS: r ? r.etaS : undefined,
          ground: fl && renderer.scanOnEarth ? u.fAlt(fl[43]!) : null,
          craft: renderer.scanCraft !== null ? u.fAlt(renderer.scanCraft) : null,
          hole: renderer.scanSpace?.ergosphere ?? false,
          field: renderer.scanSpace?.field ?? false,
          // (SC6: the orbit's figures, the HUD's — game/status.ts —, while the space mode shows)
          orbit:
            spaceOn && status && Number.isFinite(status.speed)
              ? {
                  // (past 1 % of c, in c as the HUD's speed tape there: 0.1590 c, not 47 673 726 m/s)
                  speed: status.speed > 0.01 * C_MPS ? `${(status.speed / C_MPS).toFixed(4)} c` : u.fSpd(status.speed),
                  pe: status.orbit && Number.isFinite(status.orbit.peKm) ? u.fDist(status.orbit.peKm * 1e3, 0) : null,
                  ap: status.orbit && Number.isFinite(status.orbit.apKm) ? u.fDist(status.orbit.apKm * 1e3, 0) : null,
                  dtau: status.side === "gargantua" ? ((info as { dtau?: number } | null)?.dtau ?? null) : null,
                }
              : null,
        };
      }
      scanStrip.update(renderer.scan, renderer.scanLoad, settings.scannerLabels, scanStripExtra);
    }
    const st = capped
      ? null
      : cpuProf.time("render (encode, submit)", () =>
          // (AR-07, wave 4.3: the frame's frozen pose — the view's own settings, the GoPro lens's field when it is on (the scene
          // rendered rectilinear over a wider field, bent by the display — src/lens.ts), the scene's time — and the preferences')
          // (D4: the machine's profile in this environment over the knobs the player left as Game set them — quality-policy profiled)
          renderer.frame(pose, profiled(settings, renderer.profile), changed, sim.timeDirty, displayChanged),
        );
    // (PLAN-REGLAGES-MACHINES A1 — the loads' register: this frame as the player saw it, and the works under way; a frame the rate's
    // cap leaves undrawn is no wait — not counted)
    if (!capped)
      frameGuard.run("loads", () => {
        const done = renderer.frameCompleteness();
        const works = done.compiling.filter((c) => !c.endsWith(" queued"));
        for (const s of loading.pending) works.push(s.id);
        if (renderer.earthTiles.pending > 0) works.push("tiles");
        if (now < renderer.holdSceneUntil) works.push("held image");
        const cls = loadRegister.frame({
          now,
          fresh: !!st && renderer.sceneFresh,
          waitingSky: renderer.skyWaiting,
          stage0: renderer.stage0Now,
          standIns: done.standIns.length,
          // (the wait's own hold — C5 — kept out: an image frozen while the player plays is still judged, as before D7)
          simRuns: session.runs || session.holder() === "wait",
          inputsHeld: gameEntry.busy || session.gpuHeld,
          works,
        });
        // (the loads' trace: this frame's interval and class, the GPU's last time — load/trace.ts, the Labo's loads debugger)
        loadTrace.frame(cls, renderer.lastGpuMs, now);
        // (C1: the one wait state — the veil, the GPU's recovery, the stages, the compiles, the tiles, what the world shows —, read by
        // the meter, __bh.loads.wait() and TARS's situation)
        waitTracker.update({
          now,
          veil: gameEntry.busy,
          gpuRecovering: session.gpuHeld,
          stages: loading.pending,
          compiles: renderer.compilesPending,
          compilingNow: renderer.compilingNow,
          compileEtaS: renderer.sceneCompileEta(),
          stage0: renderer.stage0Now,
          waitingSky: renderer.skyWaiting,
          standIns: done.standIns.length,
          imageHeld: !!st && !renderer.sceneFresh,
          tiles: renderer.earthTiles.pending,
        });
        // (C3 — D8: the world not shown, the cockpit view taken — a spacecraft's shutters shut — and the player's view given back
        // after; their own choice meanwhile wins — load/wait-view.ts. Not saved in the URL: the forced view is the wait's)
        const ww = waitTracker.state;
        // (the renderer's own: what its last realtime trace drew — the frame's picture alone flickers, the view still refining on
        // another kernel as soon as the flight is held)
        const worldMissing = renderer.sceneMissing && ww.world !== "full";
        // (C5 — D7: the flight held while the world cannot be shown — from the next frame's step on)
        session.waitHeld = worldMissing;
        const wantMount = waitView.step({
          now,
          worldMissing,
          flying: settings.ship && !camera.spectating,
          craft: craftClass(settings.vessel),
          mount: settings.shipMount,
          view: `${aimGen}|${currentScene}|${settings.vessel}`,
        });
        if (wantMount && wantMount !== settings.shipMount && (MOUNTS as Record<string, unknown>)[wantMount]) {
          camera.waitMount(wantMount as Mount, waitView.state.phase === "forced");
          refreshGui();
        }
        renderer.shuttersTarget = waitView.state.shutters;
        // (RM11 — D17: a long wait's rail, a slow look over what is there — a craft's cockpit, its head turned on the mount; the free
        // camera turned in place —; the simulation frozen still (D7), the camera's place not moved; the player's own look wins —
        // load/wait-rail.ts)
        const mode = gameMode();
        const railChannel: RailChannel =
          mode === "ship" && settings.shipMount === "cockpit" ? "cockpit" : mode === "free" ? "free" : "none";
        // (the free camera's view: the settings drawn — the spectator's own when it is out, the page's being the craft's view then)
        const railView = camera.viewSettings();
        const railLook = waitRail.step({
          now,
          worldMissing,
          waitSince: ww.since,
          etaS: ww.etaS,
          channel: railChannel,
          look: railChannel === "cockpit" ? [settings.shipLookYaw, settings.shipLookPitch] : [railView.yaw, railView.pitch],
          roll: railChannel === "free" ? railView.roll : undefined,
          // (the player's last input — a drag, a key, a stick: the camera's activity, on the frame's clock)
          inputAt: camera.activity ?? null,
        });
        if (railLook && railChannel === "cockpit") camera.setLook(railLook[0], railLook[1]);
        else if (
          railLook &&
          railChannel === "free" &&
          (railLook[0] !== railView.yaw || railLook[1] !== railView.pitch || (waitRail.roll ?? railView.roll) !== railView.roll)
        ) {
          // (written where the view is drawn from: in the page's settings while the spectator is out, the rail turned the craft's
          // own view instead, and the spectator's view came back to its own as the flight ran again — wait-rail e2e, 16 Dec 2026)
          railView.yaw = railLook[0];
          railView.pitch = railLook[1];
          railView.roll = waitRail.roll ?? railView.roll;
          touch();
        }
        // (D1 — the environment: the class of scene whose costs look alike, the unit of a machine's profile — read, applied later)
        const es = renderer.envSignals();
        const g = es.near === "earth" ? camera.geoNow() : null;
        if (g && (now - envSunAt > 5000 || Math.abs(g.lat - envSun.lat) > 0.2 || Math.abs(g.lon - envSun.lon) > 0.2)) {
          envSunAt = now;
          envSun = { lat: g.lat, lon: g.lon, deg: sunDegAt(g.lat, g.lon, dateOf(sim.time).getTime()) };
        }
        envTracker.update(now, {
          ours: camera.rigWorld()?.ours ?? true,
          near: es.near,
          altKm: g ? g.alt / 1e3 : es.altKm,
          onFoot: camera.character.active,
          // (the weather of the place — the storm's 1 —, not only the drops round the camera: 1 900 m over the storm at Tarifa the
          // camera's rain read 0 and the storm was taken for a city — D's big e2e, 15 Dec 2026)
          rain: Math.max(renderer.rain && !renderer.rain.dust ? renderer.rain.rain : 0, camera.weatherNow?.rain ?? 0),
          sunDeg: g ? envSun.deg : null,
          sea: es.sea,
          buildings: es.buildings,
          gearDown: settings.ship && craftClass(settings.vessel) === "aircraft" && camera.gearDown,
        });
        // (D4 — the machine recognised, its profile in this environment: what the governors aim at and the tracer's precision, in
        // Game's automatic mode — quality/machine.ts)
        const profile = machineNow.update(renderer.adapter, renderer.refreshMs, envTracker.state.id, renderer.tier.level);
        // (its cap with « Auto »: 60 on the M1 Max, a steady 30 while the chip is too hot to follow — quality/cadence.ts, Sam, 24 Dec 2026)
        {
          const fresh = renderer.completedFrames !== cadenceFrames;
          cadenceFrames = renderer.completedFrames;
          const was = heatCadence.eased;
          renderer.classFpsCap = heatCadence.tick({
            now,
            cap: machineNow.state.class?.fpsCap ?? 0,
            judged:
              lastStats?.phase === "realtime" &&
              renderer.variantReady &&
              renderer.compilesPending === 0 &&
              !document.hidden &&
              !bench.running &&
              !renderer.offlineActive &&
              !filmHold.on &&
              settings.fpsCap === 0,
            imageMs: fresh ? renderer.lastGpuMs : null,
            clock: renderer.takeClock(),
          });
          renderer.eased = heatCadence.eased && settings.fpsCap === 0;
          if (renderer.eased && !was && heatCadence.times === 1)
            panel.toast(t("This machine is hot and slowing down: a steady 30 images/s for a while, then 60 again"));
        }
        // (another profile — another environment —: the targets made again at its pixel ratio and the raster's scale)
        if (profile !== renderer.profile) {
          renderer.profile = profile;
          resize();
        }
      });
    // (a recording kept — RV7 —: the frame just encoded, as it was drawn)
    // (its clock the flight's steps, every one — a frame not drawn (the rate's cap) still stepped: its step carried to the next kept)
    if (recs.recorder.active) {
      recDt += jitterStep ?? dt;
      if (st) {
        const step = recDt;
        recDt = 0;
        frameGuard.run("recording", () => cpuProf.time("recording (capture)", () => recs.capture(drawn, info, step)));
      }
    } else recDt = 0;
    if (!firstFrame && renderer.firstFrameDoneAt > 0) {
      firstFrame = true;
      firstFrameAt = renderer.firstFrameDoneAt;
      cancelWatchdog();
      gpuDiagnostics.ready();
      bootMark("first-image");
      splash.firstImage();
      // (Jupiter's moons' ephemeris, when the start did not wait for it: now, the first image drawn and the sky
      // in — not sharing the link with it)
      if (!sohoFirst) void afterSkyPrefetch(2000).then(sohoFetch);
      if (!jovianFirst) void afterSkyPrefetch(2000).then(() => loadEphemerides(ephemerisUrls(["jup"])));
    }
    // (the network's light and the loading dots, moved with the images: ui/image-paced.ts)
    imagePaced.pulse = dataMeter.dataset.state === "loading" && !dataMeter.hidden ? pulseDots : null;
    imagePaced.step(now, !!st);
    // (the map's images counted: what the player sees)
    if (!st && mapCovers()) fpsN++;
    if (st) {
      renderedAt = now;
      fpsN++;
      changed = false;
      sim.timeDirty = false;
      displayChanged = false;
      lastStats = st;
      if (st.offline) renderDialog.update((lastOffline = st.offline));
      if (!mapCovers()) governor.measure();
    }
    if (jitterProbe.active) {
      const stepped = session.runs ? (jitterStep ?? dt) : 0;
      jitterClock += stepped;
      const b = basis(settings.yaw, settings.pitch, settings.roll);
      const S = camera.piloting ? camera.shipMatrix() : null;
      const L = camera.airFlight.last;
      const H = Math.max(1, Math.round(canvas.clientHeight * devicePixelRatio));
      jitterProbe.record({
        t: now,
        dt: stepped,
        rendered: !!st,
        sub: Number.NaN,
        done: Number.NaN,
        sim: jitterClock,
        cam: [b.right as [number, number, number], b.up as [number, number, number], b.fwd as [number, number, number]],
        S: (S ?? [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ]) as [[number, number, number], [number, number, number], [number, number, number]],
        sh: [...camera.lastShake],
        ds: [renderer.shake[0], renderer.shake[1]],
        fov: settings.fov,
        W: Math.max(1, Math.round(canvas.clientWidth * devicePixelRatio)),
        H,
        scale: governor.renderScale,
        rate: renderer.rasterRateNow,
        phase: lastStats?.phase ?? "",
        groundPx: (renderer.imageGroundPx * H) / Math.max(renderer.liveHeight || H, 1),
        speed: L?.speed ?? 0,
        q: L?.out.q ?? 0,
        omega: [...camera.pilot.omega] as [number, number, number],
        gpuMs: renderer.lastGpuMs,
        refreshMs: renderer.refreshMs,
      });
    }
    // (the camera's smoothness sensor — src/camera/metrics.ts, PLAN-CAMERA-AAA CAM0 —: the view's place from the body
    // it is nearest, on that body's ground for ours — its turn and an orbit's motion not the view's —, look, field)
    // (SOHO's visit: the game held — the pause, a card over it —: held with it)
    frameGuard.run("soho", () => {
      sohoTour.visit.tick(session.paused || session.frozen ? 0 : Math.min(dt, 0.1));
      sohoUi.frame();
      if (sohoTour.visit.mode !== "off") touch();
    });
    frameGuard.run("voyage", () => {
      voyageHud.update(camera.viewController().voyage, settings);
      tourStep();
    });
    if (camProbe.active && st) {
      const vc = camera.viewController();
      const w = vc.rigWorld();
      if (w) {
        const n = vc.rigNearest(w.ours, w.X, vc.nowTime());
        const mPerUnit = w.ours ? M_METRES : 1476.625 * settings.massSolar;
        let P: Vec3 = w.X.map((x) => x * mPerUnit) as Vec3,
          h = Number.POSITIVE_INFINITY;
        let ref = n?.id ?? "";
        if (n && w.ours && solarBody(n.id)) {
          // (near the ground — under a fiftieth of the radius, as the rig carries it —: on the ground, turning with it;
          // higher: from the centre, the world's turn the world's — a warp's change no motion of the view)
          const q = toBodyFixed(n.id, w.X, sim.time);
          h = heightOverGround(n.id, q);
          if (h < 0.02 * n.R * M_METRES) {
            P = q.map((x) => x * M_METRES) as Vec3;
            ref += ":ground";
          } else {
            const C = vc.rigBody(n.id, w.ours, sim.time)?.C ?? n.C;
            P = [0, 1, 2].map((k) => (w.X[k]! - C[k]!) * M_METRES) as Vec3;
          }
        } else if (n) {
          // (its centre at the time drawn — Miller runs round Gargantua at a good share of c: a frame's difference of
          // clocks at a warp is thousands of km)
          const C = vc.rigBody(n.id, w.ours, sim.time)?.C ?? n.C;
          P = [0, 1, 2].map((k) => (w.X[k]! - C[k]!) * mPerUnit) as Vec3;
          h = (Math.hypot(...P) / mPerUnit - n.R) * mPerUnit;
        }
        camProbe.record({
          t: now,
          ref,
          P: P as [number, number, number],
          h,
          fwd: [...w.fwd] as [number, number, number],
          up: [...w.up] as [number, number, number],
          fov: camera.viewSettings().fov,
          moving: session.moving,
        });
      }
    }
    // (the resolution governor — game/governor.ts, out of main() since 13 Nov 2026, audit AR-12: the scale, the tier, the raster
    // pipeline's fallback, decided on what was measured)
    governor.tick(dt, lastStats?.phase);
    telescopeCtrl.tick();
    cpuProf.time("overlay (guide, marker)", () => viewOverlay.draw(chart && !renderer.offlineActive ? chart : null, chartKey));
    const showLic = settings.showLicenses;
    const hideSceneryCredit = !showLic || !renderer.earthScenery.active;
    if (sceneryCredit.hidden !== hideSceneryCredit) sceneryCredit.hidden = hideSceneryCredit;
    // (its buildings outside France, the wind turbines everywhere — Q8 D1)
    const hideOverture =
      !showLic ||
      (renderer.earthScenery.overtureBuildings === 0 &&
        renderer.earthScenery.turbines === 0 &&
        renderer.earthScenery.overtureDetails === 0);
    if (overtureCredit.hidden !== hideOverture) overtureCredit.hidden = hideOverture;
    const hideCadastre = !showLic || renderer.earthScenery.plausibleBarriers === 0;
    if (cadastreCredit.hidden !== hideCadastre) cadastreCredit.hidden = hideCadastre;
    const hideDepth = !depthsRead();
    if (depthCredit.hidden !== hideDepth) depthCredit.hidden = hideDepth;
    // (a national source's tiles drawn — orthophotos, its relief's finer levels —: the one under the camera credited)
    const nationalDrawn = showLic && (renderer.earthTiles.orthoFinest > 0 || renderer.earthTiles.finest > ZG1);
    const hideOrthoCredit = !nationalDrawn || renderer.earthTiles.nationalAt !== "ign";
    if (orthoCredit.hidden !== hideOrthoCredit) orthoCredit.hidden = hideOrthoCredit;
    const hideSwissCredit = !nationalDrawn || renderer.earthTiles.nationalAt !== "swisstopo";
    if (swissCredit.hidden !== hideSwissCredit) swissCredit.hidden = hideSwissCredit;
    const hideLuxCredit = !nationalDrawn || renderer.earthTiles.nationalAt !== "lux";
    if (luxCredit.hidden !== hideLuxCredit) luxCredit.hidden = hideLuxCredit;
    const hideUsaCredit = !nationalDrawn || renderer.earthTiles.nationalAt !== "usa";
    if (usaCredit.hidden !== hideUsaCredit) usaCredit.hidden = hideUsaCredit;
    const hideMapterhornCredit = !showLic || renderer.earthTiles.finest <= ZG1 || renderer.earthTiles.nationalAt !== "mapterhorn";
    if (mapterhornCredit.hidden !== hideMapterhornCredit) mapterhornCredit.hidden = hideMapterhornCredit;
    const hideAerosolCredit = !showLic || renderer.aerosolSource !== "cams";
    if (aerosolCredit.hidden !== hideAerosolCredit) aerosolCredit.hidden = hideAerosolCredit;
    applyTuning(settings);
    cpuProf.time("game tools window", () => toolsWin.tick());
    persistence.tick(dt);
    // (the drone flown: its OSD in place of the flight HUD — the spacecraft's panels, its wheel and its target mean nothing to
    // it; the map still opens over it)
    // (the Parrot Flypad: linked while its setting is on — its socket opened once, retried; its state said when it changes)
    flypadLink.set(settings.flypad ? flypadUrl() : null);
    const fpNow = flypadLink.status;
    if (fpNow !== flypadSaid) {
      if (fpNow === "connected") panel.toast(t("Flypad connected: a game pad"));
      else if (flypadSaid === "connected" && fpNow !== "off")
        panel.toast(fpNow === "server" ? t("Flypad: Flypad Studio has lost the pad") : t("Flypad: Flypad Studio no longer answers"));
      flypadSaid = fpNow;
    }
    const droneFlown = pil && !replay.active && fleet.active === "drone";
    const hudVisible = (pil && !replay.active && (!droneFlown || flightHud.mapView)) || (camera.character.active && flightHud.mapView);
    if (flightHud.visible !== hudVisible) flightHud.show(hudVisible);
    // (another's drone followed: his OSD is not told, ours would be of a drone not flown)
    droneOsd.show(droneFlown && !camera.followsOther && !flightHud.mapView);
    // (DS7: the drone drawn as the one flown — its preset's model)
    const his = netSession.followed?.drone;
    const droneAf = his ? droneAirframeOf(his) : camera.droneRun?.flight.af;
    if (droneAf) renderer.ship.setDroneAirframe(droneAf);
    if (droneOsd.shown) {
      const st = camera.droneOsdState();
      if (st) droneOsd.update(now, st, unitsFor(settings), camera.droneLens(canvas.width / Math.max(canvas.height, 1)));
      // (DS13: its tactical map — the room's drones added)
      droneOsd.map.set(settings.droneMap, droneMapBig);
      const md = settings.droneMap ? camera.droneMapData() : null;
      if (md) droneOsd.map.update(now, { ...md, others: netSession.roomDrones() }, unitsFor(settings), settings.droneMapRange);
    }
    flightHud.setNavballVisible(settings.showNavball);
    syncMode(now);
    topBar.fit();
    if (camera.character.active && flightHud.mapView && now - localMapAt > 50) {
      flightHud.drawLocalMap();
      localMapAt = now;
    }
    // (a touch screen: the stick, the throttle, roll — outside, free, the fingers move the camera; the
    // map open, they move the map — the stick would sit on the flight computer's panel)
    touchFlight.update(
      pil &&
        coarse.matches &&
        camera.outsideView() !== "free" &&
        !flightHud.planning &&
        !flightHud.mapView &&
        !document.body.classList.contains("hide-ui"),
    );
    phaseWatch.update(
      phaseOf({
        piloting: camera.piloting,
        cinematic: camera.cinematic,
        offline: renderer.offlineActive,
        landed: !!info?.landed,
        docked: !!info?.links.length,
        hold: camera.pilot.hold,
        auto: camera.pilot.auto,
        entry: camera.entryRun?.phase ?? null,
        inAir: !!info?.air?.inAir,
        status: status?.status ?? null,
      }),
      frameNow() / 1000,
    );
    // (the keys that matter now: not over a menu, a clean HUD or a hidden interface)
    keyHints.update(
      settings.keyHints &&
        !camera.character.active &&
        // (another player's craft looked at: its keys fly nothing)
        !camera.followsOther &&
        !camera.ejection &&
        !session.paused &&
        !document.body.classList.contains("hide-ui") &&
        !document.body.classList.contains("airport-mode") &&
        (!pil || flightHud.density < 2)
        ? phaseWatch.current
        : null,
      now,
      isHeli(fleet.active)
        ? settings.vessel === "ec130"
          ? "heliLight"
          : "heli"
        : fleet.active === "drone"
          ? camera.droneRun?.flight.nav
            ? "dronePhoto"
            : "drone"
          : fleet.active === "a320"
            ? "airliner"
            : camera.pads.on
              ? "pad"
              : isAircraft(fleet.active)
                ? camera.combat?.status === "run"
                  ? "fight"
                  : "plane"
                : fleet.active === "shuttle" && !camera.ascent
                  ? "glider"
                  : null,
    );
    const wantVa =
      settings.visualAssist &&
      pil &&
      !camera.character.active &&
      !titleScreen?.isOpen &&
      !photoMode?.isOpen &&
      !document.body.classList.contains("hide-ui") &&
      !document.body.classList.contains("airport-mode");
    if (wantVa) {
      if (!visualAssistDeck.isOpen) visualAssistDeck.open();
      visualAssistDeck.refresh();
    } else if (visualAssistDeck.isOpen) {
      visualAssistDeck.close();
    }
    // (after the render: the instruments, the HUD, the sound — a stage that throws here skipped the rest of the frame, every frame)
    frameGuard.run("instruments", () => {
      if (pil && info) {
        // (the flight's alerts, every frame and whatever draws them — the HUD hidden, the cockpit, the map —: the alarms' desk; the
        // drone's pilot reads its OSD's warnings: written, not rung)
        alarms.flight(flightAlerts({ ...info, status }, settings), fleet.active !== "drone" && !camera.puppet);
        // (the radar warning receiver: a missile guiding on us — raised while it lives, the time held too; not on another's craft followed)
        if (!camera.followsOther && camera.combat?.world.missiles.some((m) => m.alive && m.owner === "red" && m.target === -1))
          alarms.raise("missile");
        // (drawn with the image: on the loop's turns that rendered one — the markers then match the view
        // shown, not a pose one or two frames ahead of it)
        // (the benchmark measures the image alone: the HUD hidden and not drawn)
        // (not while the drone is flown without the map: the HUD hidden, its OSD instead — not drawn for nothing)
        // (under the full-screen map the scene is hardly drawn: the map is, at the page's own rate)
        if ((st || !flightHud.drawn || mapCovers()) && !bench.running && (fleet.active !== "drone" || flightHud.mapView))
          cpuProf.time(
            "flight HUD (total)",
            () => (
              (flightHud.spectating = camera.spectating ? { at: renderer.shipPlace?.t ?? null, follow: camera.spectatorFollow } : null),
              flightHud.update({ ...info, probe: renderer.planetProbes.get(settings.target) ?? null, status }, sim.time)
            ),
          );
        // (the drone flown without its HUD: the bar's view and craft group still its own — its model, none of the F-35's chips it
        // kept before, 13 Dec 2026)
        else if (fleet.active === "drone" && !flightHud.mapView) flightHud.barNow(fleet.active);
        // (the landing's callouts — PLAN-TARS T2 —: the radio heights, minimums, sink rate, the warnings said)
        if (settings.ship && camera.piloting && !camera.spectating && fleet.active !== "a320") {
          const sf = info.surface;
          const app = camera.entryRun?.app;
          for (const l of callouts.update({
            inAir: !!sf && !sf.landed && !sf.rolling,
            agl: sf?.alt ?? Number.NaN,
            vz: sf?.vVert ?? 0,
            final: !!app?.final,
            hp: app?.hp,
            dh: RUNWAY_DH,
            alerts: alarms.alerts,
            now: performance.now(),
            auto: camera.pilot.auto,
            drone: isLocalFlyer(fleet.active),
            shuttle: fleet.active === "shuttle",
            gpws: gpwsOf(info, groundAlertsOf(settings.vessel, settings.groundAlerts)),
            tcas:
              settings.tcas === false || camera.followsOther
                ? undefined
                : { ta: camera.tcas.some((a) => a.level === "TA"), ra: camera.tcas.find((a) => a.sense)?.sense ?? null },
          }))
            voice.say({ ...l, about: "craft" });
        }
        // (mission control — PLAN-TARS T3 —: its lines on the flight's moments, each when it arrives; the craft left: its history with it)
        if (!settings.ship || !camera.piloting) capcom.hear(null);
        if (settings.ship && camera.piloting && !camera.spectating && status) {
          const wall = performance.now();
          const Msec = 4.925490947e-6 * settings.massSolar;
          if (wall - earthLight.at > 2000) {
            const nav = status.side === "ours" ? camera.ourNav(cameraFrame(settings)) : null;
            const E = nav ? ourState("earth", nav.t).pos : null;
            earthLight = {
              s: nav && E ? Math.hypot(nav.X[0] - E[0], nav.X[1] - E[1], nav.X[2] - E[2]) * Msec : 0,
              at: wall,
            };
          }
          const A = info.air;
          const rv = camera.entryRun?.app?.final ? camera.runwayView() : null;
          const ph = phaseWatch.current;
          // (another's craft ours — a spectator's, a passenger's —: his flight, not ours to call)
          // (a helicopter: no Houston)
          const calls =
            camera.puppet || camera.flownHeli()
              ? capcom.hear(null)
              : // (the Shuttle's launch has its own words for the lift-off: controller/ascent.ts)
                capcom.hear({
                  launch: !!camera.ascent,
                  units: settings.units,
                  now: wall,
                  side: status.side,
                  stage: ph?.stage ?? null,
                  mode: ph?.mode ?? null,
                  callsign: VESSELS[fleet.active].callsign ?? VESSELS[fleet.active].name,
                  height: info.surface?.alt ?? null,
                  orbit: status.orbit ? { apKm: status.orbit.apKm, peKm: status.orbit.peKm } : null,
                  entry: camera.entryRun?.phase ?? null,
                  site: camera.entryRun?.site?.name ?? null,
                  final: rv ? { rwy: rv.rwy, des: rv.des, wind: rv.wind ? { from: rv.wind.from, u10: rv.wind.u10 } : null } : null,
                  plasma: A?.inAir ? Math.min(Math.max((Math.log10(Math.max(A.heat, 1)) - 4.6) / 1.7, 0), 1) : 0,
                  stopped: !!camera.ourLanded && !camera.rolling,
                  docked: !!info.links.length,
                  legs: !isPlane(fleet.active) || (!!info.surface && !airTopKm(info.surface.body)),
                  grade: lastGrade,
                  failed: !!camera.airFlight.failure,
                  lightS: earthLight.s,
                  warp: settings.timeSpeed * Msec,
                  drone: fleet.active === "drone",
                });
          if (camera.houstonHears()) for (const line of calls) voice.say(line);
          // (the score: the moment's piece — none: silence)
          const ph2 = phaseWatch.current;
          const plasmaNow = A?.inAir ? Math.min(Math.max((Math.log10(Math.max(A.heat, 1)) - 4.6) / 1.7, 0), 1) : 0;
          const soiR = status.soi ? solarBody(status.soi)?.radius : undefined;
          const scoreIn = {
            now: wall / 1000,
            mode: ph2?.mode ?? null,
            stage: ph2?.stage ?? null,
            side: status.side,
            plasma: plasmaNow,
            final: !!camera.entryRun?.app?.final,
            agl: info.surface?.alt ?? Number.POSITIVE_INFINITY,
            r: info.region === "hole" ? info.r : Number.POSITIVE_INFINITY,
            body: status.soi ?? null,
            docking: !!camera.dockAuto || (!!info.dock && !info.dock.docked && info.dock.range < 300),
            inAir: !!A?.inAir,
            airspeed: A?.inAir ? A.speed : 0,
            warp: settings.timeSpeed * Msec,
            nearWorld: soiR !== undefined && Number.isFinite(status.altKm) && status.altKm < (7 * soiR * M_METRES) / 1e3,
          };
          const moment = score.moment(scoreIn);
          musicCue = {
            m: moment,
            context: score.context(scoreIn),
            intensity: flightIntensity({
              throttle: camera.pilot.engineNow,
              plasma: plasmaNow,
              mach: A?.inAir ? A.mach : 0,
              agl: info.surface?.alt ?? Number.POSITIVE_INFINITY,
              g: A?.inAir ? (A.g ?? 1) : 1,
              alarm: alarms.alerts.some((a) => a.level === "warning"),
            }),
          };
          // (TARS — PLAN-TARS T5b —: what he knows of the flight, for when he is asked; his remarks unasked)
          const fuel = info.engine.fuel;
          tarsView = {
            body: status.soiName ?? null,
            altKm: Number.isFinite(status.altKm) ? status.altKm : null,
            status: status.label ?? null,
            landed: !!(camera.ourLanded || camera.local?.L.landed),
            docked: !!info.links.length,
            speed: Number.isFinite(status.speed) ? status.speed : null,
            // (a helicopter's: of its tank — the rocket's share said « 100 percent » whatever it held)
            fuel: isHeli(fleet.active) ? (fleet.fuel[fleet.active] ?? 0) / fuelFull(fleet.active) : fuel ? fuel.fraction : null,
            dv: fuel ? fuel.dvLeft * C_MPS : null,
            ...(() => {
              const kg = isSpacecraft(fleet.active) ? null : (fleet.fuel[fleet.active] ?? null);
              return { fuelKg: kg, fuelMin: kg === null ? null : tarsFuelRate.minutes(fleet.active, kg, sim.time * M_SECONDS) };
            })(),
            target: status.target ? { name: status.target.name, distKm: status.target.distKm } : null,
            next: status.next ? { kind: status.next.kind, name: status.next.name, inS: status.next.inS } : null,
            stage: ph2?.stage ?? null,
            auto: camera.pilot.auto,
            dtau: status.side === "gargantua" ? ((info as { dtau?: number }).dtau ?? null) : null,
          };
          const said = (m: TarsMoment | null) => {
            if (!m || !settings.tarsRemarks) return;
            // (online: Jev decides whether it is worth saying, GLM says it; offline: his written lines)
            if (online()) {
              const st = tarsView!;
              void tarsOnline
                .remark(
                  m,
                  st,
                  tarsPersonality(),
                  lang,
                  wall,
                  alarms.alerts.map((a) => a.id),
                )
                .then((r) => r && voice.say({ text: r, speaker: "tars", priority: 3, ttl: 20_000 }));
              return;
            }
            const r = tars.remark(m, wall, tarsPersonality());
            if (r) voice.say({ text: r, speaker: "tars", priority: 3, ttl: 20_000 });
          };
          // (online, every two minutes of flight: a look — the pilot stuck, a mistake — Jev deciding)
          if (online() && settings.tarsRemarks && wall - tarsLook > 120_000 && ph2?.mode === "flight") {
            tarsLook = wall;
            void tarsOnline
              .remark(
                "routine look",
                tarsView!,
                tarsPersonality(),
                lang,
                wall,
                alarms.alerts.map((a) => a.id),
              )
              .then((r) => r && voice.say({ text: r, speaker: "tars", priority: 3, ttl: 20_000 }));
          }
          if (moment !== tarsMoment) {
            // (the Shuttle's launch: launch control and Houston have the radio — and no wheels go up)
            said(
              (moment === "liftoff" && !camera.ascent) || moment === "wormhole" || moment === "gargantua" || moment === "miller"
                ? moment
                : null,
            );
            tarsMoment = moment;
          }
          if (fuel && fuel.fraction < 0.15 && !tarsFuelLow) said("fuel-low");
          tarsFuelLow = !!fuel && fuel.fraction < 0.15;
          if (info.links.length && !tarsDocked) said("docked");
          tarsDocked = !!info.links.length;
          // (the blackout: the static on the radio while it lasts — asked every frame, let go when no longer: engine.ts settle())
          if (capcom.blackout) sound.radioNoise(1);
        }
        // (the flight's recorder — game/recorder.ts —: the tablet's TELEMETRY page, its CSV)
        if (settings.ship && camera.piloting && status && info.region !== "hole") {
          const A = info.air;
          recorder.push({
            t: sim.time * M_SECONDS,
            alt: status.altKm * 1000,
            speed: shownSpeed(info).v * C_MPS,
            vz: status.vVert,
            g: A?.g ?? 0,
            q: A?.q ?? 0,
            mach: A?.mach ?? 0,
            heat: A?.heat ?? 0,
            throttle: info.throttle,
            dv: camera.spent * C_MPS,
            fuel: info.engine.fuel ? info.engine.fuel.fraction : null,
            // (a spacecraft's channels — PLAN-VAISSEAUX X8)
            ...(isAircraft(fleet.active)
              ? {}
              : (() => {
                  const Y = info.systems;
                  const dk = info.dock;
                  const b = camera.fcBudget().dv;
                  return {
                    dvLeft: Number.isFinite(b) ? b : null,
                    dvPlan: (info.plan?.nodes ?? []).reduce((a, n) => a + Math.hypot(...n.dv), 0) * C_MPS,
                    battery: Y ? Y.battery / Math.max(Y.batteryKWh, 1e-9) : null,
                    o2: Y && Number.isFinite(Y.o2Hours) ? Y.o2Hours : null,
                    dockRange: dk ? dk.range : null,
                    dockClosing: dk ? dk.closing : null,
                    earthGap: Math.max(0, sim.time * M_SECONDS - camera.properTime * M_SECONDS),
                  };
                })()),
          });
        }
        // (a spacecraft's phases reported as they end — PLAN-VAISSEAUX X8: ascent, insertion, rendezvous, entry)
        // (another player followed: his ascent, his entry are not ours to be graded on; ours held: ui/netsession.ts heldFigures)
        if (!camera.followsOther) camera.phaseReportStep(status ?? null);
        // (a space lesson's frame — X9 —, a challenge's — X10)
        camera.spaceCourseFrame(dt, status ?? null);
        camera.spaceChallengeFrame(dt, status ?? null);
        camera.spaceMissionFrame(dt, status ?? null);
        netSession.instruments(info, status ?? null);
        flightComputer.show(flightHud.mapView);
        tablet.setVisible(flightHud.mapView);
        tablet.tick(now);
        flightComputer.update();
        // (the A320's passenger at his window: its frame round the view — PLAN-A320 A13)
        windowFrame.hidden = !(fleet.active === "a320" && settings.shipMount === "passenger" && !camera.spectating);
        // (the camera's pose on the ship — or the spectator's view of it —: the engine placed, S1)
        const earPose = camera.spectating
          ? renderer.shipPlace
          : renderer.shipPose
            ? shipToCamera(renderer.shipPose, settings.shipLookYaw, settings.shipLookPitch)
            : null;
        // (a film — __bh.film —: the sound moved once a frame, by its step, the time running — the passes it holds between its
        // frames, their wall's time and their frozen flight, left out: PV3, the film's sound taped from these calls)
        const filmSound = filmHold.on;
        const sdt = filmSound ? poseDt : dt;
        const live = filmSound ? settings.animate : settings.animate && !session.frozen;
        if (!filmSound || sdt > 0)
          cpuProf.time("sound", () =>
            // (a spectator far from the ship: its engines, its air out of earshot — two kilometres)
            audio.update(sdt, {
              flying: !camera.spectating || (renderer.shipPlace?.dist ?? Infinity) < 2000,
              live,
              held: !filmSound && (session.waitHeld || session.gpuHeld),
              info,
              status,
              fired: camera.pilot.fired,
              pose: earPose,
              spectator: camera.spectating,
              standing: camera.cine.shot === "pass" || camera.cine.shot === "tracking",
              thrust: renderer.shipThrust,
              gear: camera.gearLast,
              groundWind: camera.weatherNow?.wind.u10 ?? 0,
              // (the A320's recordings — src/a320/sound —, heard in the cockpit or outside)
              craft: a320Voices(
                sdt,
                !camera.spectating && (settings.shipMount === "cockpit" || settings.shipMount === "cabin"),
                info,
                earPose,
                live,
              ),
              // (which failure the A320's chime is for: the ECAM's first red line, its first amber one)
              craftAlert: (id) => {
                const colour = id === "a320-crc" ? "r" : id === "a320-chime" ? "a" : null;
                const line = colour && camera.a320Ecam?.left().find((l) => l.colour === colour && l.text.trim());
                return line ? { text: line.text.trim() } : null;
              },
              // (the F-35's turbofan: its spool, its thrust over its full wet thrust, its afterburner, its lift fan)
              jet:
                settings.vessel === "f35"
                  ? {
                      spool: camera.pilot.engineNow,
                      thrust: (camera.pilot.engineNow * camera.jetThrust()) / 1.47,
                      ab: camera.abLevel,
                      fan: camera.stovl.clutch * camera.pilot.engineNow,
                    }
                  : null,
              // (the rain heard where it falls — none held with the time)
              rain: renderer.rain && !renderer.rain.dust && settings.animate && (session.moving || filmSound) ? renderer.rain.rain : 0,
              // (the sea: its breakers where they fall — audio/sea-voice.ts)
              sea: settings.animate && (session.moving || filmSound) ? renderer.seaHeard() : null,
              // (the approach's ident and markers — PLAN-APPROCHES AP9)
              approach: camera.ilsRun || camera.a320App ? camera.approachAudio() : null,
              // (the flown drone's rotors and strikes — PLAN-DRONE-SIM-AAA DS9)
              drone: camera.droneSound(),
              heli: camera.heliSound(),
              // (a launch: its sound as it reaches the view — PLAN-NAVETTE N6e)
              launch: launchSound(camera),
              // (the Shuttle's machinery: its arm, its doors, its power units, its latches — N13)
              shuttle: shuttleNoise(camera, renderer.shuttlePose, live ? sdt : 0),
            }),
          );
      } else {
        flightComputer.show(false);
        tablet.setVisible(false);
        windowFrame.hidden = true;
        alarms.noFlight();
        // (our pilot on foot: his crew's console told where he is)
        if (camera.character.active && camera.piloting && !camera.cinematic && !renderer.offlineActive)
          netSession.onFoot(() => camera.flightInfo());
        // (SOHO's launch, in its visit: heard from where its eye stands — controller/soho-pad.ts)
        // (a film — __bh.film —: the sound moved once a frame, by its step, as aboard — held with the flight, the launch was silent)
        const filmSound = filmHold.on;
        const sdt = filmSound ? poseDt : dt;
        if (!filmSound || sdt > 0) {
          const launch = sohoSound();
          audio.update(sdt, {
            flying: !!launch,
            live: !!launch && (filmSound ? settings.animate : !session.frozen),
            spectator: true,
            launch,
            info: null,
            status: null,
            fired: camera.pilot.fired,
            rain: renderer.rain && !renderer.rain.dust && settings.animate && (session.moving || filmSound) ? renderer.rain.rain : 0,
            sea: settings.animate && (session.moving || filmSound) ? renderer.seaHeard() : null,
          });
        }
      }
    });
    // (the music — audio/music.ts —: every frame, whatever is flown or not: the flight's cue when it is known,
    // walking on a world, else none — the panel's listening over it)
    frameGuard.run("music", () => {
      if (camera.character.active) musicCue = { m: null, context: "onFoot", intensity: 0.4 };
      else if (!(settings.ship && camera.piloting && !camera.spectating)) musicCue = { m: null, context: null, intensity: 0.5 };
      music.update(musicCue.m, { context: musicCue.context, intensity: musicCue.intensity, enabled: settings.sound && settings.music });
    });
    // (the frame's sound closed: what nothing asked for any more let go — engine.ts settle() —; the alarms named on the screen, what
    // is heard: ui/alarmstrip.ts — not on a film's frames)
    frameGuard.run("alarms", () => {
      if (!filmHold.on) sound.settle();
      alarmStrip.update(alarms, performance.now(), {
        bare: document.body.classList.contains("hide-ui"),
        film: filmHold.on || bench.running,
        audible: settings.sound && settings.soundVolume * settings.soundAlerts > 0,
      });
    });
    hudTimer += dt;
    if (hudTimer > 0.15 && lastStats) {
      hudTimer = 0;
      document.body.classList.toggle("glass-blur", settings.glassBlur);
      camPanel!.refresh();
      syncCameraButton();
      transport!.update();
      cpuProf.time("panel & readouts", () => {
        updateHUD(lastStats!, fps);
        if (guiDirty) {
          refreshGui();
          guiDirty = false;
          scheduleUrlSave();
        }
      });
    }
    cpuProf.end(!!st);
  };
  // at start: a shared moment (#save=…), a scene named in the URL (#scene=game:interstellar), else the
  // flight saved last time; then the URL is left clean (settings from an old link were read above) —
  // once the ephemerides are in (a ship placed near a planet before would find it moved under it)
  await ephemerides;
  bootMark("ephemerides");
  {
    const hash = location.hash;
    const scene = new URLSearchParams(hash.slice(1)).get("scene");
    let shared: GameSave | null = null;
    try {
      shared = saveFromHash(hash);
    } catch (e) {
      panel.toast(tf("That link's saved game could not be read: {0}", (e as Error).message));
    }
    // (a shared mission — P3: #mission=…, in our worlds, briefed at once)
    let linked: MissionSpec | null = null;
    try {
      linked = missionFromHash(hash);
    } catch (e) {
      panel.toast(tf("That link's mission could not be read: {0}", (e as Error).message));
    }
    // (a shared spacecraft's mission — X11: #smission=…, flown once the title is gone)
    let spaceLinked: SpaceMission | null = null;
    try {
      spaceLinked = spaceMissionFromHash(hash);
    } catch (e) {
      panel.toast(tf("That link's mission could not be read: {0}", (e as Error).message));
    }
    const last = autosave.get();
    // (the flight saved last loaded behind the title screen: Continue only lifts it — not when a launch was chosen
    // while the game loaded: its own scene then the only one placed and compiled)
    const pendingLaunch = titleScreen.pending;
    try {
      if (shared) panel.toast(tf("Shared flight: {0}", tools.load(shared)));
      else if (spaceLinked) {
        applyPreset(scene && presets[scene] ? scene : "game:artemis");
        const M = spaceLinked;
        void splash.gone.then(() => panel.toast(spaceMissionPlace(M)));
      } else if (linked) {
        applyPreset(scene && presets[scene] ? scene : "game:artemis");
        const spec = linked;
        void splash.gone.then(() => briefMission(spec, () => airMissions.fly(spec)));
      } else if (new URLSearchParams(hash.slice(1)).get("resume") === "1" && last) {
        // (reloaded after a GPU loss — gpu-loss.ts —: the flight saved at the loss, then the address cleaned — a later reload
        // is an ordinary one)
        tools.load(last, { quiet: true });
        history.replaceState(null, "", `${location.pathname}${location.search}`);
        gpuDiagnostics.record("device-recovery-resumed", "the saved flight resumed after the reload");
      } else if (scene && presets[scene]) applyPreset(scene);
      else if (!pendingLaunch && hash.length <= 1 && last && settings.autosave) tools.load(last, { quiet: true });
    } catch (e) {
      console.warn("Could not restore the saved game:", e);
    }
    // the missions (ui/missions.ts): from the title screen; back, the title again
    const missionSelect = new MissionSelect({
      launch: (scene) => {
        session.holdPause("mission-select", false);
        session.paused = false;
        panel.applyScene(scene);
      },
      back: () => {
        session.holdPause("mission-select", false);
        // (back where it was opened from: the title when the title opened it; the game when the game did — TARS, __bh, the
        //  wheel: before V5c the title opened over the game)
        if (missionsFromTitle) titleScreen.open();
      },
    });
    let missionsFromTitle = false;
    regDomSurface("mission-select", '[data-testid="missions"]', () => {
      missionsFromTitle = false;
      missionSelect.open();
    });
    /** the title open this long after the intro: the Earth flight's kernels compiled ahead (renderer.prewarmEarthFlight) */
    const PREWARM_DELAY_MS = 8000;
    let prewarmAsk = 0;
    titleHold = (on) => {
      session.holdPause("title", on);
      // (the background compiles — the general kernel, a key's LUT — wait while the title holds the game: the launch that
      // follows compiles its own scene, which they would slow — docs/PLAN-LEAN-TRACER-KERNELS.md P1)
      renderer.backgroundHold = on;
      // (the title open, the player choosing: the Earth's low flight compiled ahead — its kernels minutes on a Windows
      // PC —, dropped when the title closes; renderer.prewarmEarthFlight, docs/PLAN-LEAN-TRACER-KERNELS.md P3)
      // (after the intro, the title still open some seconds: the intro's own shaders — and a page that navigates at once —
      // not held behind a compile of minutes; macOS compiles shaders one service at a time)
      if (on) {
        const held = ++prewarmAsk;
        void splash.gone.then(() =>
          setTimeout(() => {
            // (not on a test's page — ?e2e= —: its timings and its other pages' intros measured without it; a test calls
            // __bh.renderer.prewarmEarthFlight itself)
            if (held === prewarmAsk && titleScreen.isOpen && !/[?&]e2e=/.test(location.search)) {
              renderer.prewarmEarthFlight(settings);
              // (B4: the calibration — the keys this player reached before, compiled again when the shaders changed —, once a
              // session; it goes on through the play, a launch's own key passing it)
              calibrator.start(renderer, Date.now());
            }
          }, PREWARM_DELAY_MS),
        );
      } else {
        prewarmAsk++;
        renderer.prewarmStop();
      }
      touch();
    };
    titleCurrent = () => tools.snapshot("now").summary;
    /** the craft flown changed (as the panel and TARS do: the fleet's switch follows) */
    const setVessel = (v: Settings["vessel"]) => {
      if (settings.vessel === v) return;
      settings.vessel = v;
      onSettingsChange(["vessel"]);
    };
    /**
     * The clock set to that hour of a place's own (mean solar) day [h], the Sun's hour angle there found from the
     * subsolar point — forward, within one of its days (a month on the Moon, a sol on Mars), then refined.
     */
    const setLocalHour = (world: string, lon: number, hour: number) => {
      const DAY_S: Record<string, number> = { earth: 86400, moon: 29.530589 * 86400, mars: 88775.244 };
      const day = DAY_S[world];
      if (!day) return;
      let t = camera.nowTime();
      for (let k = 0; k < 4; k++) {
        const q = toBodyFixed(world, ourState("sun", t).pos, t);
        const sub = (Math.atan2(q[1], q[0]) * 180) / Math.PI;
        // (the local hour: noon where the Sun is overhead, an hour for each 15° east of it)
        const now = ((((lon - sub + 180) % 360) + 360) % 360) / 15;
        let d = (((hour - now) % 24) + 24) % 24;
        if (k > 0 && d > 12) d -= 24;
        t += ((d / 24) * day) / M_SECONDS;
      }
      tools.setDate(t);
    };
    /** the craft chosen on the title (by ship): set again once the game's world is loaded — a scene sets its own */
    let shipChoice: Settings["vessel"] | null = null;
    /** a placement in the craft chosen, in ship mode */
    const inShip = (f: () => string) =>
      void placeShip(() => {
        setGameMode("ship", true);
        if (shipChoice) {
          setVessel(shipChoice);
          // (the switch now — the flight's step would make it next frame, after the placement: the craft left
          // would be the one placed)
          const why = camera.switchVessel(shipChoice);
          if (why) panel.toast(why);
        }
        shipChoice = null;
        return f();
      });
    // the game, as the title screen launches things in it (ui/title/activities.ts)
    const titleGame: TitleGame = {
      resume: () => {},
      // (B3: By ship's launches compiled ahead while its list is open — the census's paths, in the list's order)
      ahead: (vias) => void renderer.menuAhead(renderer.viaKeysAhead(vias).slice(0, CALIBRATION_MAX)),
      aheadStop: () => void renderer.menuAheadStop(),
      walk: (body, lat, lon) => void placeShip(() => tools.walk(body, lat, lon)),
      stroll: (c) =>
        void placeShip(() => {
          if (c.hour !== null) setLocalHour(c.world, c.lon, c.hour);
          if (c.world === "earth" && c.weather && c.weather !== settings.weather) {
            settings.weather = c.weather;
            hubHost.weatherChanged();
          }
          return tools.walk(c.world, c.lat, c.lon);
        }),
      // (a flight from the title starts in the pilot's seat — PLAN-TITRE-AAA E11)
      jet: () => {
        placeShip(() => {
          setGameMode("ship", true);
          setVessel("f35");
          return tools.lineUp();
        });
        setMount("cockpit");
      },
      heliTask: (id) => heliTaskGo(id),
      flightHub: () => flightHub.open(),
      // (By plane — E4: the same paths as the Flight hub's card and TARS's tools)
      flight: (c) => {
        const go = () => {
          placeShip(() =>
            prepareFlight(hubHost, {
              field: c.field,
              start: c.start,
              hour: c.hour,
              weather: c.weather,
              fuel: c.fuel,
              aircraft: c.aircraft,
            }),
          );
          setMount("cockpit");
        };
        // (an airport of the world, not one of the game's sites: its tile read first — siteByName finds what is loaded)
        if (siteByName(c.field)) go();
        else void fieldByCode(c.field).then(go, (e) => panel.toast(String((e as Error).message ?? e)));
      },
      mission: (id) => airMissions.brief(id),
      fight: (id) => tools.fight(id),
      lesson: (id, how) => {
        if (!LESSONS.some((L) => L.id === id)) throw new Error(`no lesson "${id}"`);
        lessonPlace(id as LessonId, how === "demo" ? true : how === "try" ? false : "guided");
      },
      challenge: (id) => {
        const c = CHALLENGES.find((d) => d.id === id);
        if (!c) throw new Error(`no challenge "${id}"`);
        placeShip(() => (flyChallenge(challengeHost, c), ""));
      },
      figure: (id, how) => {
        if (id !== "box" && !FIGURE_ORDER.includes(id as FigureId)) throw new Error(`no figure "${id}"`);
        placeShip(() => (flyFigure(challengeHost, id as FigureId | "box", how === "watch" ? "demo" : "judge"), ""));
      },
      challenges: () => challengePanel.open(),
      school: () => flightSchool(instrHost),
      // (By ship — what the flight's wheel opens: X9–X11)
      spaceMissions: () => spaceMissionPanel(spaceMissionHost),
      spaceChallenges: () =>
        spaceChallengePanel(
          (id) => panel.toast(spaceChallengePlace(id)),
          netPanel.net?.room ? (id) => panel.toast(netSession.proposeChallenge(id)) : undefined,
        ),
      spaceSchool: () => flightSchool(instrHost, { spaceFirst: true }),
      missions: () => {
        session.holdPause("mission-select", true); // (the scene behind held while one chooses — not in a room: game/session.ts)
        missionsFromTitle = true;
        missionSelect.open();
      },
      scene: (name) => panel.applyScene(name),
      // (the airport view — PLAN-AEROPORT-AAA V11: a craft flown first when none is — the free camera goes out of one —, then the
      // airport's take-offs and landings filmed by the Cinema director)
      airport: (code) =>
        void (async () => {
          // CAM-9: Always leave On-Foot walking mode before entering Airport View so character.active never overlaps airport-mode.
          if (camera.character.active) leaveWalk("free");
          if (!camera.piloting) {
            panel.applyScene("game:artemis");
            for (let k = 0; k < 150 && !camera.piloting; k++) await new Promise((r) => setTimeout(r, 200));
          }
          if (camera.character.active) leaveWalk("free");
          const f = await airportByCode(camera, code);
          if (!f) return panel.toast(tf("No airport {0}", code));
          const why = await airportLaunch(camera, f, "cinema", () => setSpectator(true));
          panel.toast(why ?? tf("Watching the movements at {0}", `${f.icao || f.ident} · ${f.name}`));
        })(),
      freeScene: (name) => {
        panel.applyScene(name);
        setGameMode("free", true);
      },
      orbit: (body, altKm) => inShip(() => tools.orbit(body, { altKm })),
      land: (body, lat, lon) => inShip(() => tools.land(body, lat, lon)),
      near: (body, altKm) => inShip(() => tools.near(body, { altKm })),
      wormhole: (side) => inShip(() => tools.wormhole(side)),
      vessel: (v) => {
        shipChoice = v;
        setVessel(v);
      },
      place: () => {
        // (the game's world loaded first — its scene sets its own craft —, then the one chosen)
        atlasReady();
        if (shipChoice) setVessel(shipChoice);
        shipChoice = null;
        placePanel.open();
      },
      atlas: () => atlas.open(),
      scenes: (group) => scenes.open("", group as SceneGroup | undefined),
      photo: () => void setGameMode("photo"),
      network: () => openNetwork(),
      networkShown: () => settings.netMenu,
      editor: () => missionEditor.open(),
      controls: () => controlsScreen.open(),
      settings: () => playerSettings.open(() => titleScreen.open()),
      load: (name) => tools.load(name),
      bench: () => {
        location.hash = "bench";
        location.reload();
      },
      toast: (text) => panel.toast(text),
      // (DS14 — By drone: the drone chosen; an F-35 put over the place as the drone's journey does, the drone taken from its seat
      // once the ground is read — __bh.drone.fly's own path, retried while it waits —, set down at the place facing its way; then
      // its race (behind the start gate) or its lesson (its gates and pad round it))
      drone: (c) => {
        if (settings.dronePreset !== c.preset) {
          settings.dronePreset = c.preset;
          onSettingsChange(["dronePreset"]);
        }
        // (the drone already flown — the pause's Change mode › By drone —: set down there at once; through the F-35 it would be taken
        // back by the vessel's switch at the next frame, after its race was set up: e2e title-drone, kerr-mini, 11 Dec 2026)
        const flown = camera.flownDrone();
        placeShip(() => {
          if (flown) return "";
          setGameMode("ship", true);
          setVessel("f35");
          tools.flyAt(c.lat, c.lon, 120, c.hdg, 90);
          return "";
        });
        void (async () => {
          // (the F-35 taken first — its switch applied at the next frame —, then the drone from its seat)
          for (let k = 0; k < 50 && !flown && camera.flownDrone(); k++) await new Promise((r) => setTimeout(r, 50));
          let why: string | null = droneHandle.fly();
          for (let k = 0; k < 300 && why; k++) {
            await new Promise((r) => setTimeout(r, 200));
            why = droneHandle.fly();
          }
          if (why) return panel.toast(why);
          const D = Math.PI / 180;
          camera.droneSetDown({ lat: c.lat * D, lon: c.lon * D, heading: c.hdg * D });
          // (Sam, 11 Dec 2026: at Paris, the GIS's Eiffel Tower — its real lattice — drawn in flight: « GIS data » turned on, said)
          if (towerNear(c) && !settings.gisFlight) {
            gisHandle.flight(true);
            panel.toast(t("Paris: « GIS data » on in flight — the Eiffel Tower's own model"));
          }
          if (c.race) panel.toast(droneHandle.race(c.race));
          else if (c.lesson) panel.toast(droneHandle.lesson(c.lesson));
        })();
      },
    };
    // (a room's link: straight into the game, the room joined)
    const joinCode = netParams.get("join");
    if (joinCode && settings.netMenu) {
      // (the panel shown while joining, closed once in: the keys back to the flight)
      netPanel.open();
      const role = netParams.get("role");
      void netPanel
        .join(joinCode, role === "spectator" || role === "instruments" ? role : "pilot")
        .then(() => netPanel.net?.room && netPanel.closePanel());
    }
    // (the game there: a launch chosen while it loaded runs now — before the first image)
    titleScreen.attach(titleGame);
    if (hash.length > 1) history.replaceState(null, "", location.pathname + location.search);
  }
  // (the first frame once the fonts are in — at most a second and a half: a slow network draws in the
  // fallbacks, then redraws; not awaited, the rest of the set-up runs now)
  void Promise.race([fonts, new Promise((r) => setTimeout(r, 1500))]).then(() => {
    last = performance.now(); // (the first frame's step: from now, not from the set-up)
    requestAnimationFrame(loop);
  });

  /** Camera position for the HUD: distance to the hole, or ℓ through the wormhole. */
  function where() {
    if (!settings.wormhole || settings.anchor === "hole") return `r = ${settings.distance.toFixed(2)} M`;
    const side = settings.whL < 0 ? t("our side") : t("Gargantua side");
    return `ℓ = ${settings.whL.toFixed(2)} M (${side})`;
  }

  // -------------------------------------------------------------------- HUD
  const statusEl = $("status");
  const statsEl = $("stats");
  const readoutEl = $("readouts");
  const progressEl = $("hud-progress");
  const HUD_KEY = "kerr.hud";
  function setHudOpen(open: boolean) {
    $("hud").classList.toggle("open", open);
    $("hud-toggle").setAttribute("aria-expanded", String(open));
    store.set(HUD_KEY, open ? "1" : "0");
    if (open && lastStats) updateHUD(lastStats, fps);
  }
  if (store.get(HUD_KEY) === "1") setHudOpen(true);

  /** Compact status (phase, what the camera does) and, unfolded, the details and readouts. */
  function updateHUD(st: FrameStats, fpsNow: number) {
    let phase: string;
    let progress = 0;
    if (st.phase === "offline" && st.offline) {
      phase = `<span class="phase cv">${tf("Rendering {0} %", (st.offline.progress * 100).toFixed(0))}</span>`;
      progress = st.offline.progress;
    } else if (st.phase === "realtime") {
      // (the frame rate is a developer's figure: on the dev server only — F2 › Perf has it everywhere)
      phase = `<span class="phase rt">${t("Live")}${DEV || settings.showFps ? ` · ${fpsNow.toFixed(0)} fps` : ""}</span>`;
    } else if (st.phase === "converging") {
      phase = `<span class="phase cv">${tf("Refining · {0} / {1}", Math.floor(st.spp), st.targetSpp ?? settings.targetSpp)}</span>`;
      progress = st.spp / (st.targetSpp ?? settings.targetSpp);
    } else {
      phase = `<span class="phase ok">${t("Converged")}</span>`;
      progress = 1;
    }
    const chips: string[] = [];
    if (camera.cinematic)
      chips.push(
        `<span class="chip hot">${camera.cinematic === "orbit" ? t("Auto-orbit") : camera.cinematic === "dive" ? t("Dive") : t("Journey")}</span>`,
      );
    if (camera.flyMode) chips.push(`<span class="chip hot">${tf("Fly ×{0}", camera.flySpeed.toFixed(1))}</span>`);
    else if (!settings.ship) {
      const rs = camera.rigStatus();
      const carried = rs ? ` · ${tf("on {0}, {1}", BODY_NAMES[rs.body], fmtHeight(rs.h * 1476.625 * settings.massSolar))}` : "";
      const v = view();
      const glyph = { orbit: "↻", free: "✦", follow: "⇢", tripod: "⊥", fall: "↓" }[v];
      const aimed = v === "orbit" || settings.lookAt ? ` ${BODY_NAMES[settings.target]}` : "";
      chips.push(
        `<span class="chip${v === "fall" ? " hot" : ""}">${glyph} ${v === "fall" && camera.landed ? t("Landed") : VIEW_LABEL[v]}${aimed}${carried}</span>`,
      );
    }
    if (settings.telescope)
      chips.push(
        `<span class="chip">🔭 ${settings.fov < 1 ? `${(settings.fov * 60).toFixed(settings.fov < 0.1 ? 1 : 0)}′` : `${settings.fov.toFixed(1)}°`}</span>`,
      );
    if (camera.pad.connected) chips.push(`<span class="chip" title="${t("Game controller")}">🎮</span>`);
    // (the quality kernel failed: the image refines on fixed steps — the error control unavailable)
    if (st.qualityError) chips.push(`<span class="chip hot">⚠ ${t("Fixed-step refinement (error control unavailable)")}</span>`);
    statusEl.title = st.qualityError ?? "";
    statusEl.innerHTML = phase + chips.join("");
    progressEl.firstElementChild!.setAttribute("style", `width:${(Math.min(progress, 1) * 100).toFixed(1)}%`);
    progressEl.classList.toggle("done", progress >= 1 && st.phase !== "offline");

    if (!$("hud").classList.contains("open")) return;
    const lines = [
      `<b>${st.width}×${st.height}</b>${renderer.hdr ? " · HDR" : ""} · gpu ${st.gpuMs.toFixed(1)} ms · ` +
        (st.phase === "realtime" ? `1 ray / ${st.block}×${st.block} px` : `${st.spp.toFixed(1)} spp`),
      `${where()} · θ = ${settings.inclination.toFixed(1)}° · t = ${sim.time.toFixed(0)} M${settings.animate ? "" : ` (${t("paused")})`}`,
    ];
    if (st.phase === "offline" && st.offline)
      lines.unshift(
        `${t("offline")} ${st.offline.width}×${st.offline.height} · ${st.offline.spp.toFixed(1)} / ${st.offline.targetSpp} spp`,
      );
    if (camera.gravity) {
      const v = Math.hypot(settings.velR, settings.velT, settings.velP);
      lines.push(`${t("free fall")} · v = ${v.toFixed(3)} c · τ = ${camera.properTime.toFixed(1)} M`);
    } else if (camera.riding > 0.01) lines.push(`${t("co-moving with the star")} · β = ${Math.abs(settings.velP).toFixed(3)} c`);
    else if (settings.motion === "barycentric") lines.push(t("at rest in the centre-of-mass frame"));
    for (const g of camera.pad.list())
      lines.push(tf("controller: {0} · {1} · {2} buttons", g.id, g.mapping || t("no mapping"), g.buttons.length));
    // (D1: the environment the game reads itself in)
    const env = envTracker.state.id;
    if (env)
      lines.push(
        tf("environment: {0} · {1}", env, ENVIRONMENTS[env][lang === "fr" ? "fr" : "en"]) +
          (machineNow.state.class
            ? ` · ${tf("profile {0}", machineNow.state.class.label)}${machineNow.state.profile ? "" : ` (${t("budget only")})`}`
            : ""),
      );
    statsEl.innerHTML = lines.join("<br>");
    const cam = cameraFrame(settings);
    readoutEl.innerHTML = physicalReadouts(settings.spin, settings.massSolar, cam)
      .map((r) => `<div class="row"${r.hint ? ` title="${t(r.hint)}"` : ""}><span>${t(r.label)}</span><span>${r.value}</span></div>`)
      .join("");
    $("spin-badge").textContent =
      `a = ${settings.spin.toFixed(3)} · r₊ = ${horizon(settings.spin).toFixed(3)} M · ISCO = ${isco(settings.spin).toFixed(3)} M`;
  }

  // -------------------------------------------------------------------- tooltips (toolbar, HUD)
  const tip = $("tip");
  let tipTimer = 0;
  const showTip = (el: HTMLElement) => {
    const text = el.dataset.tip;
    if (!text || matchMedia("(hover: none)").matches) return;
    const key = el.dataset.key;
    tip.innerHTML = "";
    tip.append(text);
    void key; // (no keys shown on the HUD: the help lists them)
    tip.hidden = false;
    const r = el.getBoundingClientRect();
    const t = tip.getBoundingClientRect();
    const above = r.top > innerHeight / 2;
    tip.style.left = `${Math.max(8, Math.min(innerWidth - t.width - 8, r.left + r.width / 2 - t.width / 2))}px`;
    tip.style.top = `${above ? r.top - t.height - 8 : r.bottom + 8}px`;
    tip.classList.add("show");
  };
  const hideTip = () => {
    clearTimeout(tipTimer);
    tip.classList.remove("show");
    tip.hidden = true;
  };
  // (delegated: the panels built later — the transport bar, the camera panel — have theirs too; the
  // flight HUD shows its own)
  for (const el of document.querySelectorAll<HTMLElement>("[data-tip]"))
    if (!el.getAttribute("aria-label")) el.setAttribute("aria-label", el.dataset.tip!);
  // (a tip changed later — a mode's tab refused, its reason in it —: the name read out follows, where it was the tip)
  new MutationObserver((ms) => {
    for (const m of ms) {
      const el = m.target as HTMLElement;
      if (el.dataset.tip && el.getAttribute("aria-label") === m.oldValue) el.setAttribute("aria-label", el.dataset.tip);
    }
  }).observe(document.body, { subtree: true, attributeFilter: ["data-tip"], attributeOldValue: true });
  let tipEl: HTMLElement | null = null;
  // (clicked: no tip for that element until the pointer leaves it — a button redrawn under the
  // pointer, its label changed, would otherwise bring its tip back over what it opened)
  let tipClicked: HTMLElement | null = null;
  document.addEventListener("pointerover", (e) => {
    const el = (e.target as Element | null)?.closest?.<HTMLElement>("[data-tip]") ?? null;
    if (el === tipEl) return;
    hideTip();
    if (el !== tipClicked) tipClicked = null;
    tipEl = el && el !== tipClicked && !el.closest(".fl-root") ? el : null;
    if (!tipEl) return;
    if (!tipEl.getAttribute("aria-label")) tipEl.setAttribute("aria-label", tipEl.dataset.tip!);
    const target = tipEl;
    tipTimer = window.setTimeout(() => target.isConnected && showTip(target), 280);
  });
  document.addEventListener("pointerdown", (e) => {
    hideTip();
    tipClicked = (e.target as Element | null)?.closest?.<HTMLElement>("[data-tip]") ?? null;
    tipEl = null;
  });

  // -------------------------------------------------------------------- first-run hint
  const HINT_KEY = "kerr.hint-seen";
  const hintSeen = store.get(HINT_KEY) === "1";
  if (!hintSeen && !matchMedia("(hover: none)").matches) {
    const hint = $("hint");
    // (in the interface's language)
    hint.replaceChildren(
      ...[
        [t("Drag"), t("to orbit")],
        [t("Wheel"), t("to zoom")],
        [t("Click"), t("a body to target it")],
      ].map(([k, what]) => h("span", {}, h("b", {}, k!), ` ${what}`)),
      h("span", {}, h("kbd", {}, "?"), ` ${t("all shortcuts")}`),
    );
    const dismiss = () => {
      hint.classList.add("gone");
      setTimeout(() => (hint.hidden = true), 700);
      store.set(HINT_KEY, "1");
      canvas.removeEventListener("pointerdown", dismiss);
      canvas.removeEventListener("wheel", dismiss);
    };
    setTimeout(() => (hint.hidden = false), 1200);
    setTimeout(dismiss, 12000);
    canvas.addEventListener("pointerdown", dismiss);
    canvas.addEventListener("wheel", dismiss);
  }
}

main();

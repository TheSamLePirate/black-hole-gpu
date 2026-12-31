import { calibrator } from "./load/calibration";
import { waitTracker } from "./load/wait-state";
import { waitRail } from "./load/wait-rail";
import { isScanMode, SCAN_MODES } from "./scanner/state";
import { waitView } from "./load/wait-view";
import { envTracker } from "./quality/environment";
import { heatCadence } from "./quality/cadence";
import { machineNow } from "./quality/machine";
import { loadRegister } from "./load/register";
import { debugCards, type DebugWindow } from "./load/loads-debug-model";
import { trafficAudit } from "./traffic/audit";
import { escapeStack } from "./ui/keys";
import { wm } from "./ui/wm/window-manager";
import { airportExperience } from "./traffic/experience";
// The automation handle, globalThis.__bh: what the devtools, the end-to-end tests (tests/e2e), the
// benchmark and the scripts (scripts/*.ts) drive the app with — the scenes, the settings, the
// simulation frozen and stepped, offline renders and videos posted to the dev server, the bench.
//   __bh.settings.spin = 0.5; __bh.touch()
//   __bh.game.help()
import { issCameraList } from "./camera/iss-view";
import { GUIDANCE_MACHINE } from "./verify/machines/guidance";
import { verifyMonitor } from "./verify/runtime";
import { snapshotUnifiedCamera } from "./camera/unified";
import { auditLiveScreenRects } from "./ui/core/domains";
import {
  airportByCode,
  airportCaption,
  airportMode,
  airportNext,
  airportLaunch,
  airportState,
  airportStop,
} from "./controller/airportview";
import type { AirportMode } from "./cine/airport";
import { issCameraFrame, type IssCameraId } from "./system/iss-cameras";
import { obc } from "./obc/runtime";
import { hudHits, scopeRange } from "./ui/hud/symbology";
import type { BootReport } from "./boot-timeline";
import { bodyFixedOf, GEAR, gearHeight, groundBare, groundRelief, toBodyFixed } from "./system/our-surface";
import { theirFigure, theirRelief, universeOf } from "./game/place";
import { geoidDeg } from "./system/geoid-grid";
import type { Stage0Style } from "./system/stage0";
import { EARTH_RUNWAYS } from "./game/sites";
import { GEARS } from "./gear";
import { cartToGeodetic, flatteningOf } from "./system/ellipsoid";
import { M_METRES, M_SECONDS, solarBody, solarState } from "./system/solar";
import { gpuDiagnostics } from "./gpu-diagnostics";
import type { CameraController } from "./controls";
import type { FrameStats, OfflineOptions, Renderer } from "./renderer";
import { cockpitHull } from "./system/collide";
import { cabinHitOf } from "./cockpit/pick";
import { CONTROLS, controlBox } from "./cockpit/controls";
import { tabAt } from "./ui/cockpitscreens";
import { defaultSettings, presets, QUALITY, type Settings, type Target } from "./settings";
import type { Simulation } from "./sim";
import type { GameTools } from "./game/tools";
import { benchEnvs, type KerrBench, type RunOptions } from "./bench/runner";
import type { LocalProfileAction } from "./bench/local-action";
import { type BenchDepth, DEPTH_ENVS, estimateSeconds, readReport } from "./bench/report";
import { envPlace } from "./quality/env-places";
import { benchLimit } from "./ui/bench";
import { gpuOps, vram, vramCensus } from "./bench/vram";
import type { Mission } from "./mission";
import type { CockpitScreens } from "./ui/cockpitscreens";
import type { SoundDirector } from "./audio/director";
import { alarms } from "./audio/alarmdesk";
import { robotVoice, SoundEngine, sound } from "./audio/engine";
import { filmMixOf, levelOf, renderTape, wavOf } from "./audio/film-sound";
import { hdr10Frame, pqEncode, SDR_WHITE_NITS } from "./hdr10";
import { synthesize } from "./audio/formant";
import { phonemes } from "./audio/g2p";
import type { Speech } from "./audio/voice";
import type { Capcom } from "./game/capcom";
import type { Music } from "./audio/music";
import type { TarsAgent } from "./ai/tars-agent";
import type { TarsPanel } from "./ui/tars-panel";
import type { TarsMemory } from "./ai/memory";
import type { Tool } from "./ai/agent";
import { VideoWriter } from "./video";
import { browserFilm, fileSink, opfsSpool, opfsWritable } from "./video-file";
import { sceneOthers } from "./game/others-between";
import { CONSTELLATIONS, NAMED_STARS, type ChartFrame } from "./skychart";
import { issAxes, issElements, issOrbit, issStart, issTrack, setIssElements, station } from "./system/iss";
import { jwstAxes, jwstHaloLoop, jwstOrbit, jwstStart, jwstTrack } from "./system/jwst";
import { launcherNow } from "./soho/launcher";
import { launchEvents, rocketState } from "./system/soho-launch";
import { sceneOf, sohoAxes, sohoCraft, sohoOrbit, sohoOrbitLoaded, sohoSpan, sohoStart, sohoTrack } from "./system/soho";
import {
  defaultHaloAzM,
  haloAzRangeM,
  haloOrbitLoop,
  haloPhase0At,
  haloState,
  lagrangeIdsFor,
  lagrangeStability,
  lagrangeState,
  refineHaloOrbit,
  resolveLagrangeName,
  testLagrangeStabilityNBody,
} from "./system/lagrange";
import { rangerHull, stationHulls } from "./system/collide";
import { fleet } from "./fleet";
import { ourState, referenceBody } from "./system/our-side";
import { predictOurs } from "./system/our-predict";
import { recorder } from "./game/recorder";
import { drawn as hudDrawn, panels as hudPanels, remeasure as remeasureHud } from "./ui/hud/layout";
import { bodyState } from "./system/ephemeris";
import { GARGANTUA_SYSTEM } from "./system/bodies";
import { cameraFrame, homePosition, setHolePose, setHomePose } from "./camera";
import { mouth } from "./wormhole";
import { bodyLook, type Body } from "./targeting";
import { setDateNow } from "./util/now";
import { advanceFrameClock } from "./frameclock";
import type { FlightPhase } from "./game/phase";
import type { Pwa } from "./pwa";
import type { NetLight } from "./ui/net-light";
import type { GameMode, ModeState } from "./game/modes";
import type { DeckMesh } from "./a320/deck";
import { DeckPicker } from "./a320/deckpick";
import { VESSELS } from "./vessels";
import { fieldByCode } from "./world/runways";
import { approachesForAsync } from "./world/approaches";
import { cellGate, cellPool, forestPool, meshPool, readBuildingCells, streetPool } from "./system/cell-workers";
import { readForestHeader } from "./system/forest-cells";
import type { CellWant } from "./system/cell-pool";
import { tilesWithin } from "./system/ign-canopy";
import { BDTOPO_Z } from "./system/bdtopo";
import { readMeshHeader } from "./system/mesh-cells";
import { censusRings } from "./system/zone-cells";
// (PLAN-RENDU-VIDEO-AAA RV1: `flightReady` is the world's readiness, owned by studio/readiness.ts)
import { worldReadiness } from "./studio/readiness";
import { studioSummary } from "./studio/studio";
import { type AdapterSeen, gpuChoice } from "./gpu-choice";
import { RDV_CAMS, type RdvCamId } from "./shuttle/rdv-cameras";

/** the flight deck's picker (a320DeckAt: the controls seen from the seat) */
let deckPick: { mesh: DeckMesh; picker: DeckPicker } | null = null;

export interface BhContext {
  /** the boot's timeline (boot-timeline.ts): its stages, the main thread's long tasks and frame gaps */
  boot(): BootReport;
  /** the intro (src/intro/intro.ts): where it stands */
  intro(): unknown;
  /** the way into the game (ui/entry.ts, PLAN-TITRE-AAA E10): its veil up; a scene tracer's compile held `ms` */
  entry: { readonly busy: boolean; readonly lastWait: import("./ui/entry").EntryWait | null; compile(ms: number): boolean };
  /** Unified UI action registry & side-effect tracer (Lot L0 — src/ui/core/actions.ts). */
  ui?: import("./ui/core/actions").UiActionRegistry;
  /** the menus (PLAN-TITRE-AAA): which is up, on which screen — and opened by the tests */
  menu: {
    state(): { title: string | null; pause: string | null; settings: string | null; entry: boolean };
    title(mode?: "foot" | "plane" | "ship" | "free"): void;
    pause(): void;
    settings(tab?: string): void;
  };
  settings: Settings;
  renderer: Renderer;
  camera: CameraController;
  /** the A320's MCDUs (src/a320/mcdu): the captain's 0, the first officer's 1 — null on another craft (PLAN-APPROCHES AP3) */
  a320Mcdu?: (side: 0 | 1) => import("./a320/mcdu/mcdu").Mcdu | null;
  shuttleDeck?: { props: import("./a320/rig").Props; pages: import("./shuttle/du/pages").MedsPages };
  /** the helicopter's cockpit (heli/deck.ts): its rig's properties, its displays' pages, its calls */
  heliDeck?: () => import("./heli/deck").HeliDeck | import("./heli/deck130").Deck130;
  sim: Simulation;
  tools: GameTools;
  bench: KerrBench;
  /** the bench's « Apply » / « Remove » (bench/local-action.ts) */
  localProfile: () => LocalProfileAction | null;
  /** SOHO's visit (soho/api.ts): the same as TARS's `soho` and the page's */
  soho: import("./soho/api").SohoApi;
  /** the Circuit Playground panel (src/pupitre): the same as TARS's `panel` */
  pupitre: import("./pupitre/page").PupitreApi;
  /** PLAN-PHARES-AAA — the lighthouses (world/lighthouses/api.ts): the same as TARS's `lighthouses` and the card */
  lighthouses: import("./world/lighthouses/api").LighthouseApi;
  /** PLAN-SCANNER-AAA — the scanner's verbs (main.ts scannerApi): the same as ⇧@, its wheel and TARS */
  scanner: {
    pulse(mode?: import("./scanner/state").ScanMode): void;
    hold(on: boolean, mode?: import("./scanner/state").ScanMode): void;
    mode(m: import("./scanner/state").ScanMode): void;
    stop(): void;
    state(): import("./scanner/state").ScanStateSnapshot;
    /** a lever of measure: the pulse held at k (0 … 1 of its run) — repeatable captures; null its clock again */
    pose(k: number | null): void;
  };
  mission: Mission;
  cockpitScreens: CockpitScreens;
  /** the F-35's panoramic display (src/f35/pcd.ts): the display, its cost (CPU ms a frame: the data, the drawing,
   *  the upload — mean and worst since reset) */
  pcd?: { pcd: unknown; stats: { frames: number; draws: number; ms: number; max: number; up: number; read: number; reset(): void } };
  /** a plane's flight: its preparation, its plan (ui/flighthub.ts, ui/chart/plan.ts) */
  flight?: {
    hub: { open(): void };
    route: { open(): void };
    /** the air fleet's panel (ui/fleetpanel.ts — PLAN-GUERRE-AAA W2): its map, the members' orders */
    fleet?: { open(): void; shut(): void; isOpen: boolean };
    challenges: { open(): void };
    missions?: unknown;
    school?: unknown;
    views?: unknown;
    /** the spacecraft's challenges (PLAN-VAISSEAUX X10) */
    spaceChallenges?: unknown;
    spaceMissions?: unknown;
    replay?: unknown;
    /** the flight HUD (ui/flighthud.ts): its tactical map (tacMap — PLAN-RADAR-AAA RD15) */
    hud?: unknown;
  };
  /** playing together (ui/netpanel.ts): the panel, its client once a room was asked for */
  net?: import("./ui/netpanel").NetPanel;
  audio: SoundDirector;
  /** the voices (PLAN-TARS): say(line), what was said, the queue */
  voice: Speech;
  /** mission control (PLAN-TARS T3): its blackout */
  capcom: Capcom;
  mixer: import("./audio/console").SoundConsole;
  /** the score (PLAN-TARS T4): the moment playing, the notes and ticks started */
  music: Music;
  /** TARS the agent (PLAN-TARS-AGENT): his turns, his memory, his tools */
  tars: {
    agent: TarsAgent;
    memory: TarsMemory;
    tools: () => Tool[];
    spent: () => number;
    earTrail?: () => string[];
    voiceSynth?: (text: string, model: string) => Promise<number>;
    /** a line said by a Deepgram voice as the game says it (played as it comes): resolved once heard */
    voiceSay?: (text: string, model: string) => Promise<void>;
    /** his console (ui/tars-panel.ts): shown, his state (its orbs) set — the screenshots of his orbs */
    panel?: TarsPanel;
  };
  skyLoading: Promise<unknown>;
  /** multiple exposures (PLAN-CIEL C8): the analemma's runner */
  mx?: unknown;
  touch(): void;
  resize(): void;
  refreshGui(): void;
  applyPreset(name: string): void;
  goTo(b: Target): string | null;
  skyGoTo(kind: "constellation" | "star", index: number): unknown;
  updateChart(force?: boolean): void;
  chart(): ChartFrame | null;
  lastStats(): FrameStats | null;
  /** the flight's phase (game/phase.ts) */
  phase(): FlightPhase | null;
  /** the 3D map's view (its camera's goal: the gestures' effect), when the flight HUD has one */
  mapView(): { dist: number; yaw: number; pitch: number; focus: number[] } | null;
  /** Freezes the loop's own simulation (the automation steps it). */
  freeze(on: boolean): void;
  /** the loop's film hold (main.ts): on, a frame drawn only while n > 0 (__bh.film) */
  filmHold: { on: boolean; n: number; dt: number };
  /** the film's clock (studio/film-clock.ts — PLAN-RENDU-VIDEO-AAA RV2): `__bh.film` and the player's Studio share it */
  filmClock: import("./studio/film-clock").FilmClock;
  /** the player's Studio (studio/studio.ts, PLAN-RENDU-VIDEO-AAA RV2) */
  studio: import("./studio/studio").Studio;
  /** the game's recordings (RV7): ● as the time bar's, their list, one filmed by Render › Video, the last video made */
  recordings: {
    toggle(): void;
    state(): {
      on: boolean;
      seconds: number;
      frames: number;
      /** route: its points (RV8, a point every 250 m of the view's way) */
      last: { id: string; seconds: number; frames: number; route: number } | null;
    };
    list(): Promise<import("./studio/recording-store").RecordingInfo[]>;
    film(o: Omit<import("./renderdialog").VideoJob, "shot">): string | null;
    lastVideo(): import("./renderdialog").VideoDone | null;
    /** a measuring lever: false — a filmed recording's fields not written again before each frame is drawn (the witness) */
    reapply(on: boolean): void;
    /** a measuring lever: fn called after each frame kept, with its time on the recording [s]; null: none */
    probe(fn: ((t: number) => void) | null): void;
    /** the runway's aid as the HUD reads it this frame (the recording's while one is filmed), null: none */
    hudRunway(): import("./controls").RunwayView | null;
  };
  /** the free camera set at a place as a cut (__bh.film.eye): height over the ellipsoid [m], heading and pitch [°], field [°] */
  filmEye(lat: number, lon: number, hM: number, heading: number, pitch: number, fov?: number, roll?: number, body?: string): boolean;
  /** the craft a film can follow beyond the pilot's (main.ts: the traffic, the ships, the wingmen, a fight's aircraft and missiles):
   *  their places, velocities [m/s] and axes in ECEF metres, at the simulation's step */
  filmSubjects(): Map<
    string,
    { p: readonly number[]; v: readonly number[]; fwd: readonly number[]; up: readonly number[]; len: number; name: string }
  >;
  /** what holds the flight's step this frame (game/session.ts), null when it runs */
  held(): "frozen" | "paused" | "gpu" | "wait" | "render" | "replay" | null;
  /** this frame's view pose, frozen (game/view-pose.ts), null before the first frame */
  viewPose(): import("./game/view-pose").ViewPose | null;
  /** the flight's accepted state at this frame's end, frozen (game/view-pose.ts), null before the first frame */
  simState(): import("./game/view-pose").SimState | null;
  /** Holds the render scale (0.25 … 1; null: the governor's again) — the benches, the tests */
  forceScale(x: number | null): void;
  /** the playable floor's proposal shown now (quality-policy LOW_RATE_FLOOR) — false: nothing to propose, or refused on this device */
  offerLighter(rate?: number): boolean;
  /** the flight's jitter probe (src/jitter): its samples by frame and their analysis by cause */
  jitter: unknown;
  /** the camera's smoothness sensor (src/camera/metrics.ts): its samples by frame and its faults */
  cam: unknown;
  /** the voyage under way (camera/voyager.ts): its figures [s, c, M] — null when none */
  voyage: () => unknown;
  tour: (stops: Target[], hold?: number) => string | null;
  touring: () => { stop: Target | null; i: number; of: number } | null;
  /** the real traffic's focus (traffic/focus.ts) and the feed's state: where it is asked, whom it follows, its re-centrings */
  trafficFocus: () => unknown;
  /** the spectator out (a free camera, the ship flying on) or back; whether it is out */
  spectate(on: boolean): boolean;
  /** a photograph's view on the Earth: the tripod there, or the free camera at altM over the ellipsoid; why not, or null */
  viewAt(lat: number, lon: number, o?: { altM?: number; heading?: number; pitch?: number; fov?: number; tripod?: boolean }): string | null;
  /** PLAN-REGLAGES-MACHINES EW4 — the volunteers' machine sheet (quality/machine-sheet.ts): the one action the Labo and TARS call */
  machineSheet: import("./quality/machine-sheet").MachineSheetAction;
  /** PLAN-REGLAGES-MACHINES B4/C1 — the loads' one action (load/loads-summary.ts): the summary the Labo shows, the calibration's
   *  notice and its stop — the compile meter's button and TARS's `loads` call it too */
  loadsAction: import("./load/loads-summary").LoadsAction;
  /** the Labo's loads debugger (ui/loads-debug.ts): its window (made at its first call), its sources, the trace with the memory */
  loadsDebug: {
    win: () => import("./ui/loads-debug").LoadsDebugWindow;
    sources: () => import("./load/loads-debug-model").DebugSources;
    trace: () => unknown;
  };
  /** the PWA (src/pwa.ts): the worker's state, the caches' figures */
  pwa: Pwa;
  /** the GIS viewer (gis/api.ts — docs/PLAN-GIS-VIEWER-AAA.md): its project, its explorer, its actions */
  gis: import("./gis/api").GisApi;
  /** the flown drone (drone/api.ts — PLAN-DRONE-SIM-AAA DS2f): its state, taken, armed, its mode, relaunched; TARS's drone tool */
  drone: import("./drone/api").DroneApi;
  heli: import("./heli/api").HeliApi;
  /** the Parrot Flypad read from Flypad Studio (input/flypad.ts): its state, linked at an address, let go */
  flypad: ReturnType<typeof import("./input/flypad").flypadApi>;
  /** the AAA deep-sky telescope (telescope/controller.ts) */
  telescope: import("./telescope/controller").TelescopeApi;
  /** the network's light (ui/net-light.ts): its counts now, the time in each state since reset() */
  netLight: Pick<NetLight, "stats" | "reset">;
  /** (Q6-ISS ISS4) the view through a live stream's camera on the station, or back to the view before; why not, or null */
  issCamera(id: IssCameraId | "back"): string | null;
  /** the game's mode (game/modes.ts, PLAN-MODES-AAA M1) */
  mode: {
    get(): GameMode;
    /** into a mode: why not, or null */
    set(m: GameMode): string | null;
    state(): ModeState;
    /** the top bar: the mode it shows, hidden or not */
    bar(): { mode: GameMode; hidden: boolean };
    hideBar(on: boolean): void;
  };
}

export function installBh(c: BhContext) {
  const { settings, renderer, camera, sim, tools, bench, mission, cockpitScreens, audio, skyLoading, voice, capcom, music } = c;
  const { touch, resize, applyPreset, goTo, skyGoTo, updateChart } = c;
  const refreshGui = () => c.refreshGui();
  // (a step of the flight's time: the frame clock, the simulation, what it renders — __bh.step's, the film's frames)
  const stepBy = (dt: number) => {
    advanceFrameClock(dt * 1000);
    sim.step(dt);
    // (each step watched — src/verify/runtime.ts: a frozen e2e steps several times between two frames)
    verifyMonitor.tick(camera);
    sim.applyRender(camera.piloting && !camera.cinematic ? camera.flightInfo() : null);
    sim.timeDirty = true;
    touch();
    return sim.time;
  };
  /** the film captured frame by frame (__bh.film): its rate, its frames so far — the film's clock, studio/film-clock.ts (RV2), shared
   *  with the player's Studio */
  const filmNow = () => (c.filmClock.on ? { fps: c.filmClock.fps, frames: c.filmClock.frames } : null);
  /** the film's sound rendered (PV3): its WAV's bytes, read by parts (`film.audioPart`) */
  let filmWav: Uint8Array | null = null;
  /** the page's interface for the next HDR10 frame (`film.uiLayer`): the DOM's panels as the director's capture saw them, alone */
  let filmUi: ImageBitmap | null = null;
  /** the film's last HDR10 frame (PV6): rgb48le, posted whole (`film.hdrPost`) */
  let filmHdr: Uint8Array | null = null;
  /** what posts it (`film.hdrPost`) */
  let filmPost: Worker | null = null;
  /** (PV5, the sky's films: the analemma, the star trails) a film's multiple exposure — each frame's image laid on the ones before, the
   *  brightest of each pixel kept (a photographer's « lighten »), the stack shown in the image's place: its SDR image (over the view, a
   *  canvas the director's capture sees) and its HDR10 frame (rgb48le, PQ — a monotone code: the brightest code is the brightest light).
   *  `over` (mode "over"): only a frame's brightest pixels laid on the stack — its values all at `over` or above (0…1 of the SDR
   *  image's white; the HDR10 frame's at `overNits`) —, the stack laid on each frame filmed: the analemma's Suns, the disc the one
   *  place an image at a fixed exposure saturates, over each day's own image of the valley (Sam, 5 Dec 2026: « pas besoin de rendre
   *  la vue deux fois ») */
  const filmStack: {
    on: boolean;
    over: number;
    overNits: number;
    sdr: Uint8ClampedArray<ArrayBuffer> | null;
    w: number;
    h: number;
    hdr: Uint16Array | null;
    cv: HTMLCanvasElement | null;
  } = {
    on: false,
    over: 0,
    overNits: 0,
    sdr: null,
    w: 0,
    h: 0,
    hdr: null,
    cv: null,
  };
  const stackClear = () => {
    filmStack.sdr = null;
    filmStack.hdr = null;
    filmStack.cv?.remove();
    filmStack.cv = null;
  };
  /** `src` laid on `dst` (the brightest of each value); a new stack when none or of another size. `min` > 0: only the pixels (`n`
   *  values each) whose values all reach it, the others leaving `dst` as it was (a new stack: zero there) */
  const lighten = <T extends Uint8ClampedArray<ArrayBuffer> | Uint16Array>(
    dst: T | null,
    src: ArrayLike<number>,
    make: () => T,
    min = 0,
    n = 4,
  ): T => {
    const fresh = !dst || dst.length !== src.length;
    const d = fresh ? make() : dst;
    if (fresh && min <= 0) return d;
    if (fresh) d.fill(0);
    if (min <= 0) {
      for (let i = 0; i < d.length; i++) if (src[i]! > d[i]!) d[i] = src[i]!;
      return d;
    }
    for (let p = 0; p < d.length; p += n) {
      if (src[p]! < min || src[p + 1]! < min || src[p + 2]! < min) continue;
      for (let i = p; i < p + 3; i++) if (src[i]! > d[i]!) d[i] = src[i]!;
    }
    return d;
  };
  /** the Studio's last film (`studio.start`): its result, its file's bytes (read by parts) */
  let studioRun: Promise<import("./studio/studio").StudioResult> | null = null;
  let studioLast: import("./studio/studio").StudioResult | null = null;
  let studioBytes: Uint8Array | null = null;
  /** the last video the dialog made (a recording filmed), its bytes read once */
  let recBytes: Uint8Array | null = null;
  const b64 = (u: Uint8Array) => {
    let s = "";
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
    return btoa(s);
  };
  const studioReport = (r: import("./studio/studio").StudioResult) => ({
    frames: r.frames,
    width: r.width,
    height: r.height,
    render: r.render,
    shown: r.shown,
    fps: r.fps,
    format: r.format,
    bytes: r.blob?.size ?? 0,
    stopped: r.stopped,
    error: r.error,
    wallS: Math.round(r.wallS * 10) / 10,
    sound: r.sound,
    soundError: r.soundError,
    prep: r.prep,
    foci: r.foci,
    quality: r.quality,
    preroll: r.preroll,
    held: r.held,
    file: r.file,
    rate: r.rate,
    png: r.png,
    kept: [...r.kept.keys()],
    summary: studioSummary(r.log),
    log: r.log,
  });
  const snapshot = async (name = "snapshot") =>
    fetch(`/__snapshot?name=${encodeURIComponent(name)}`, { method: "POST", body: await renderer.exportPNG(settings) });
  /**
   * Automation: renders a scene offline and saves it through the dev server (snapshots/<name>.png).
   * __bh.render("hero", "Kerr a=0.94, near edge-on", { exposure: 0.3 }, { width: 1920, spp: 128 })
   */
  const render = async (
    name: string,
    preset: string | null,
    patch: Partial<Settings> = {},
    o: Partial<OfflineOptions> & { time?: number } = {},
  ) => {
    renderer.cancelOffline();
    if (preset) applyPreset(preset);
    Object.assign(settings, { animate: false, exposure: 0, renderMode: "physical" }, patch);
    refreshGui();
    // (the Earth's maps and terrain tiles in first — up to half a minute —, and a camera on the ground
    // raised onto it: the live frames ask for them and carry the camera)
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    for (let i = 0; i < 3; i++) await frame();
    for (let w = performance.now(); !renderer.earthSettled && performance.now() - w < 30000; ) await frame();
    for (let i = 0; i < 3; i++) await frame();
    const t0 = performance.now();
    renderer.startOffline(settings, o.time ?? sim.time, {
      width: 1920,
      height: 1080,
      spp: 128,
      tolerance: 1e-6,
      eps: 0.02,
      maxSteps: 12000,
      noiseThreshold: 0.004,
      minSpp: 16,
      shutter: 0,
      budgetMs: 250,
      ...o,
    });
    while (!renderer.offlineState?.done) {
      if (renderer.offlineState?.error) throw new Error(renderer.offlineState.error);
      await new Promise((r) => setTimeout(r, 500));
      if (!renderer.offlineActive) return "cancelled";
    }
    await snapshot(`${name}.png`);
    return `${name}: ${((performance.now() - t0) / 1000).toFixed(1)} s`;
  };
  /**
   * Automation: a video of the current view — offline frames at the scene's time advancing by `rate` M
   * per second of video (the camera still, or moved by `path(u)`, u from 0 to 1: settings for the
   * frame), H.264 in an MP4 saved through the dev server (snapshots/<name>.mp4). Progress in
   * __bh.videoState.
   * __bh.video("pass", { seconds: 10, fps: 30, rate: 8, width: 1920, height: 1080, spp: 24,
   *   path: (u) => ({ azimuth: 40 + 12 * u }) })
   */
  const videoState = { frame: 0, frames: 0, started: 0, done: false, result: "" };
  const video = async (
    name: string,
    o: Partial<OfflineOptions> & { seconds?: number; fps?: number; rate?: number; path?: (u: number) => Partial<Settings> } = {},
  ) => {
    const { seconds = 10, fps = 30, rate = settings.timeSpeed, path, ...off } = o;
    const opts: OfflineOptions = {
      width: 1920,
      height: 1080,
      spp: 24,
      tolerance: 1e-5,
      eps: 0.03,
      maxSteps: 6000,
      noiseThreshold: 0.01,
      minSpp: 8,
      shutter: 0,
      budgetMs: 250,
      ...off,
    };
    opts.width &= ~1;
    opts.height &= ~1;
    const cfg = await VideoWriter.supported(opts.width, opts.height, fps);
    if (!cfg) return (videoState.result = `H.264 at ${opts.width}×${opts.height} not supported`);
    const writer = new VideoWriter(cfg, fps);
    renderer.cancelOffline();
    const t0 = sim.time;
    Object.assign(videoState, { frame: 0, frames: Math.round(seconds * fps), started: performance.now(), done: false, result: "" });
    const n = videoState.frames;
    // (a path: the camera set frame by frame, the time at the rate; else the scene goes on as live —
    // the simulation's step, the user's inputs left out)
    const previousRate = settings.timeSpeed;
    try {
      settings.timeSpeed = rate;
      let clock = 0;
      for (let i = 0; i < n; i++) {
        if (path) Object.assign(settings, path(n > 1 ? i / (n - 1) : 0));
        else {
          camera.scripted = true;
          const tf = i / fps;
          while (clock < tf - 1e-9) {
            const dt = Math.min(1 / 60, tf - clock);
            sim.step(dt);
            clock += dt;
          }
          sim.applyRender(camera.piloting && !camera.cinematic ? camera.flightInfo() : null);
          camera.scripted = false;
        }
        renderer.startOffline(settings, path ? t0 + (i / fps) * rate : sim.time, opts);
        while (!renderer.offlineState?.done) {
          if (renderer.offlineState?.error) throw new Error(renderer.offlineState.error);
          await new Promise((r) => setTimeout(r, 20));
          if (!renderer.offlineActive) return (videoState.result = "cancelled");
        }
        updateChart(true);
        const px = await renderer.exportRGBA(settings);
        await writer.addFrame(px.data, px.width, px.height);
        videoState.frame = i + 1;
      }
      await fetch(`/__snapshot?name=${encodeURIComponent(name)}.mp4`, { method: "POST", body: await writer.finish() });
      renderer.cancelOffline();
      videoState.done = true;
      return (videoState.result = `${name}.mp4: ${videoState.frames} frames in ${((performance.now() - videoState.started) / 1000).toFixed(0)} s`);
    } catch (error) {
      videoState.result = error instanceof Error ? error.message : String(error);
      throw error;
    } finally {
      writer.close();
      renderer.cancelOffline();
      camera.scripted = false;
      settings.timeSpeed = previousRate;
    }
  };
  Object.assign(globalThis, {
    __bh: {
      graphicsDiagnostic: () => gpuDiagnostics.report(),
      /** The invariants watching the game that runs (docs/PLAN-VERIFICATION-REELLE.md V3, src/verify/runtime.ts): the state
       *  invariants FLT-1/3/5/6 and the guidance machine, read once a frame and each step. report(): ok, frames, the guidance
       *  state, its steps, the violations (first frame, frames lasted); reset(); watch(on); witness(): the monitor's positive
       *  witness on the live game (nothing written); machine: its states, edges, Mermaid graph. */
      verify: {
        report: () => verifyMonitor.report(camera),
        reset: () => verifyMonitor.reset(),
        watch: (on = true) => (settings.verifyWatch = verifyMonitor.watching = on),
        witness: () => verifyMonitor.witness(camera),
        machine: {
          states: () => [...GUIDANCE_MACHINE.states],
          edges: () => GUIDANCE_MACHINE.edges().filter((e) => e.from !== e.to),
          mermaid: () => GUIDANCE_MACHINE.mermaid(),
        },
      },
      /** the boot's timeline: its stages (ms since the navigation), the main thread's long tasks and frame gaps */
      boot: () => c.boot(),
      /** the intro: what drew its background, the orb's state, its sequence played / passed, docked, lifted, its black hole kept behind
       *  the title, the GPU's time an image of it [ms] (as measured at the call before) */
      intro: () => c.intro(),
      entry: c.entry,
      ui: c.ui
        ? Object.assign(c.ui, {
            /** the Escape stack (ui/keys.ts), in opening order: each surface's layer, whether it is the front one (the one
             *  Escape closes), its element's testid or id when it registered one (a window) */
            escape: () =>
              escapeStack().map((x) => ({
                layer: x.layer,
                front: x.front,
                id: (x.el as HTMLElement | null)?.dataset?.testid || (x.el as HTMLElement | null)?.id || null,
              })),
            wm: {
              list: () => wm.list(),
              state: () => wm.state(),
              focus: (id: string) => wm.focus(id),
              dock: (id: string, zone: Parameters<typeof wm.dock>[1]) => wm.dock(id, zone),
              maximize: (id: string, on?: boolean) => wm.maximize(id, on),
              fold: (id: string, on?: boolean) => wm.fold(id, on),
              tile: () => wm.tile(),
              reset: (id?: string) => wm.reset(id),
              reclampAll: () => wm.reclampAll(),
            },
          })
        : undefined,
      menu: c.menu,
      /** the game's tools: __bh.game.help() */
      game: tools,
      /**
       * The Kerr Bench (kerr-bench/3): run({ depth: "quick" | "standard" | "complete", envs?, seconds?, costs?, flight? }) → its
       * report; env(id, seconds?) one environment placed, played and judged; the environments each depth measures
       */
      bench: {
        run: (o: RunOptions) => bench.run(o),
        cancel: () => bench.cancel(),
        get running() {
          return bench.running;
        },
        env: (id: string, seconds = 5) => {
          const { cls } = bench.classSeen();
          return bench.env(envPlace(id), seconds, cls?.floorFps ?? 30);
        },
        envs: (depth: BenchDepth = "standard") => benchEnvs(depth).map((p) => ({ id: p.id, env: p.env, label: p.label.en })),
        depths: DEPTH_ENVS,
        estimate: (depth: BenchDepth, envs?: number) => estimateSeconds(depth, envs),
        /** the last report made in this page (null: none) */
        last: () => bench.lastReport,
        /** the screen's next run narrowed (the e2e): { envs, seconds, costs, flight } — null: the depth's own */
        limit: (o: (typeof benchLimit)["value"]) => {
          benchLimit.value = o;
          return o;
        },
        /** a report read back through its schema (a file's JSON): { kind: "v3", report, dropped } or an older one's summary */
        read: (raw: unknown) => readReport(raw),
        /** the class the machine is recognised as, else the one the kit would propose */
        classSeen: () => bench.classSeen().seen,
        /** the bench's « Apply » and « Remove »: the profiles of the last complete run kept for this machine */
        localProfile: {
          state: () => c.localProfile()?.state() ?? null,
          apply: () => {
            const a = c.localProfile();
            if (!a) throw new Error("no local profile action in this page");
            return a.apply();
          },
          clear: () => {
            const a = c.localProfile();
            if (!a) throw new Error("no local profile action in this page");
            return a.clear();
          },
        },
        vram,
        /** the live GPU allocations by label, largest first (`#vram` in the address, or the bench page) */
        vramCensus,
        /** the last 4 000 WebGPU calls (allocations, destructions, uploads, pipelines, submissions), each big unlabelled one named by its caller — `#vram` */
        gpuOps,
      },
      settings,
      renderer,
      camera,
      /** unified camera state snapshot (active PoseDriver + Optics + Mount/Director — src/camera/unified.ts) */
      cameraState: () => snapshotUnifiedCamera(camera, settings),
      /** live browser DOM geometry & pixel-overlap auditor (src/ui/core/domains.ts) */
      auditLayout: () => auditLiveScreenRects(),
      touch,
      snapshot,
      render,
      video,
      videoState,
      resize,
      preset: applyPreset,
      presets,
      refresh: refreshGui,
      skyLoading,
      mx: c.mx,
      /** the tactical picture (src/radar/picture.ts — PLAN-RADAR-AAA RD2): the tracks this frame, one by id, the
       *  selection; its cost */
      radar: {
        picture: () => camera.picture,
        track: (id: string) => camera.picture?.byId.get(id) ?? null,
        select: (id: string | null) => {
          camera.pictureSelected = id;
          return id;
        },
        /** what a click in the view may select this frame (the HUD's scope's symbols, the tracks seen): their id and
         *  place [CSS px], their reach [CSS px] */
        hits: () => {
          const k = 1 / devicePixelRatio;
          return hudHits.map((h) => ({ id: h.id, x: h.x * k, y: h.y * k, r: h.r * k }));
        },
        /** the HUD's scope as drawn last: its range [m], its disc (centre and radius, CSS px) — the wheel's (P11) */
        scope: () => ({ range: scopeRange.m, disc: scopeRange.disc }),
        stats: () => {
          const P = camera.picture;
          const by: Record<string, number> = {};
          for (const T of P?.tracks ?? []) {
            const k = T.id.slice(0, T.id.indexOf(":"));
            by[k] = (by[k] ?? 0) + 1;
          }
          return { n: P?.tracks.length ?? 0, bySource: by, ms: camera.pictureMs };
        },
      },
      /** the space station: its orbit (SGP4), the tracker the game flies it with, its elements, its geometry */
      iss: {
        orbit: issOrbit,
        track: issTrack,
        elements: issElements,
        station,
        start: issStart,
        hulls: { ranger: rangerHull, station: stationHulls },
        /** its LVLH axes at a state (X, V) and time: [x ahead, y starboard, z nadir] (home frame, unit) */
        axes: issAxes,
        /** (Q6-ISS ISS4) a live-stream camera's native framing on those axes (mount [m], look, up, right, fovDeg) */
        cameraFrame: issCameraFrame,
        /** (Q6-ISS ISS5) elements given (CelesTrak's GP JSON object) — newer than those in use —: their epoch in use [ms] */
        setElements: setIssElements,
      },
      /** the James Webb Space Telescope on its Sun–Earth L2 Southern Halo orbit (system/jwst.ts) */
      jwst: {
        orbit: jwstOrbit,
        track: jwstTrack,
        axes: jwstAxes,
        start: jwstStart,
        haloLoop: jwstHaloLoop,
        /** its renderer's life cycle (jwst.ts): prepared, under preparation, its counts, its box this frame */
        gpu: () => ({
          ready: renderer.jwst.ready,
          preparing: !!renderer.jwst.preparing,
          stats: { ...renderer.jwst.stats },
          rect: [...renderer.jwst.rect],
        }),
      },
      /** SOHO where it really flew (system/soho.ts): its trajectory, attitude, parts' state, renderer, what is shown of it */
      soho: {
        orbit: sohoOrbit,
        track: sohoTrack,
        axes: sohoAxes,
        start: sohoStart,
        /** its state now: its health, its arrays, its antenna (and how far that points from the Earth [rad]), upside down or not */
        craft: () => {
          const now = sohoTrack.peek(sim.time);
          return now ? sohoCraft(now.X, sohoAxes(now.X, now.V, sim.time), sim.time) : null;
        },
        /** its rocket now (soho/launcher.ts): its parts, held or let go, and their places in the probe's frame, its frost, its engines; undefined:
         *  not there. `launch()`: the rocket's state (system/soho-launch.ts): mass, acceleration, height, speed; its flight's instants */
        rocket: () => {
          const now = sohoTrack.peek(sim.time);
          return now ? launcherNow(now.X, sohoAxes(now.X, now.V, sim.time), sim.time) : undefined;
        },
        launch: () => ({ now: rocketState(sim.time), events: launchEvents() }),
        /** its flown trajectory is in, the span it covers [TDB s past J2000] */
        loaded: sohoOrbitLoaded,
        span: sohoSpan,
        /** a UTC instant (ISO or ms) as the scene's time [M] */
        at: (when: string | number) => sceneOf(typeof when === "number" ? when : Date.parse(when)),
        /** what is shown of it: { explode, shown, glow, others, fill } (soho/pose.ts), merged; read back */
        look: (o?: Partial<typeof renderer.sohoLook>) => {
          if (o) renderer.sohoLook = { ...renderer.sohoLook, ...o };
          return { ...renderer.sohoLook };
        },
        /** its visit (soho/api.ts): `start(chapter?)` (its number, its id), `stop()`, `show(instrument|null)`, `goDate(ms)`, `at(ms)`
         *  (what a date had), `state()`; `visit` — the machine: `next()`, `prev()`, `toggle()`, `hold()`, `setExplode(on)`, `setFill(on)`,
         *  `turn(daz, del, zoom)` */
        tour: c.soho,
        gpu: () => ({
          ready: renderer.soho.ready,
          preparing: !!renderer.soho.preparing,
          stats: { ...renderer.soho.stats },
          rect: [...renderer.soho.rect],
        }),
      },
      /** Lagrange points (L1–L5), linear & N-body stability, and 3D Richardson Halo orbits (system/lagrange.ts) */
      lagrange: {
        state: lagrangeState,
        stability: lagrangeStability,
        halo: haloState,
        haloLoop: haloOrbitLoop,
        defaultAzM: defaultHaloAzM,
        azRange: haloAzRangeM,
        phase0At: haloPhase0At,
        refineHalo: refineHaloOrbit,
        testStability: testLagrangeStabilityNBody,
        idsFor: lagrangeIdsFor,
        resolve: resolveLagrangeName,
      },
      /** the free camera to a target (the camera panel's Go to) */
      goTo,
      /** the fleet: the craft, where they are, their dockings (fleet.ts) */
      fleet,
      /** our side's bodies: place and velocity at a time (home frame) */
      ourState,
      /** the sky chart: turn to a constellation or star by name, rebuild it (a video frame), what it drew */
      sky: {
        goTo: (name: string) => {
          const n = name.toLowerCase();
          const c = CONSTELLATIONS.findIndex((k) => k.name.toLowerCase() === n || k.abbr.toLowerCase() === n);
          if (c >= 0) return skyGoTo("constellation", c);
          const st = NAMED_STARS.findIndex((k) => k.name.toLowerCase() === n);
          if (st >= 0) return skyGoTo("star", st);
          throw new Error(`no constellation or star named ${name}`);
        },
        update: () => updateChart(true),
        chart: () => c.chart(),
      },
      /** the sound: __bh.sound.play("sas-on"), __bh.sound.ctx */
      sound,
      audio,
      /** the sound's console (audio/console.ts), the Sound panel's own actions: .state(), .level("engines", 0.5), .mute("master", true),
       *  .solo("world") (null: all), .music(true), .silence() (the alarms on), .listen("pull-up"), .catalogue() */
      mixer: c.mixer,
      /** the alarms' desk (audio/alarmdesk.ts): .frame (the one heard, those shown), .alerts, .raise(id), .event(id) (the tests') */
      alarms,
      /** the voices (PLAN-TARS): __bh.voice.say({ text, speaker, priority }), .said, .queue */
      voice,
      capcom,
      music,
      /** the game's mode (PLAN-MODES-AAA M1): __bh.mode.get() "ship" | "foot" | "free" | "photo", .set(m) (why not, or
       *  null), .state() (what it is read from), .bar() (the top bar: its mode, hidden), .hideBar(on) */
      mode: c.mode,
      /** TARS the agent: __bh.tars.agent.ask("…"), .agent.last (his actions), .memory, .tools(), .spent() (USD) */
      tars: c.tars,
      /** TARS's robot voice's parts (PLAN-TARS T5a): its measurement renders it offline */
      tarsVoice: { phonemes, synthesize, robotVoice },
      /** the cabin's screens: their picture (canvas: 4 × 2 slots of 512 px, the PFD first) */
      cockpitScreens,
      /** the F-35's panoramic display: __bh.pcd.pcd (its pages, touch(u, v)), __bh.pcd.stats (its CPU cost) */
      pcd: c.pcd,
      flight: c.flight,
      /** playing together (ui/netpanel.ts): loaded, its client (net), open(), create(), join(), leave() */
      net: c.net,
      /** what a pixel shows in the Ranger's cabin (ndc −1…1, y up): the face hit — point, normal, material,
       *  a screen's display and uv — or null (cockpit/pick.ts) */
      /** where a cockpit control is in the view (its box's centre): ndc (y up), or null (cockpit/controls.ts ids) */
      /** The A320's flight deck (A6), or the Shuttle's when it is flown: a control (its FlightGear label, or an object of it) — the middle of its object as
       *  posed now, in the ship's frame, and that point in the view (ndc; null behind the eye) */
      /** the A320's MCDU (0 the captain's, 1 the first officer's): its page (`pageId`), its scratchpad, its keys
       *  (`button`, `lsk`, `page`, `arrow`) and its screen (`current.screen(m)`) — null on another craft */
      a320Mcdu: (side: 0 | 1 = 0) => c.a320Mcdu?.(side) ?? null,
      /** the Space Shuttle's flight deck: its switches and lamps by property (`props`), its displays' and computers' pages (`pages`) */
      shuttleDeck: c.shuttleDeck ?? null,
      get heliDeck() {
        return c.heliDeck?.() ?? null;
      },
      /** the docking's director (controller/rdvcine.ts): one of its cameras held — « window », « bay », « ring »… —, or null: cut by the
       *  approach again */
      rdvCam: (id: RdvCamId | null = null) => {
        c.camera.rdvCine.held = id && id in RDV_CAMS ? id : null;
        return c.camera.rdvCine.held;
      },

      a320DeckAt: (what: string) => {
        const shuttle = fleet.active === "shuttle";
        const m = renderer.ship.deckOf(shuttle ? "shuttle" : "a320");
        const mats = renderer.ship.deckMats;
        if (!m || !mats) return null;
        const c = m.controls.find((x) => x.label === what || x.objects.includes(what));
        if (!c) return null;
        // (a button and its lit face: two objects of one name, the hidden one's part flattened to nothing — not counted)
        const name = c.objects.find((x) => m.objects.includes(x)) ?? "";
        const p = [0, 0, 0];
        let n = 0;
        for (let t = 0; t < m.triObj.length; t++)
          if (m.objects[m.triObj[t]!] === name)
            for (let k = 0; k < 3; k++) {
              const v = m.idx[3 * t + k]!;
              const r = 12 * Math.floor(m.verts[10 * v + 7]!);
              if (!mats[r] && !mats[r + 1] && !mats[r + 2]) continue;
              const x = m.verts[10 * v]!,
                y = m.verts[10 * v + 1]!,
                z = m.verts[10 * v + 2]!;
              for (let j = 0; j < 3; j++)
                p[j]! += mats[r + 4 * j]! * x + mats[r + 4 * j + 1]! * y + mats[r + 4 * j + 2]! * z + mats[r + 4 * j + 3]!;
              n++;
            }
        if (!n) return null;
        let q = p.map((x) => x / n) as [number, number, number];
        // (its middle hidden from the captain's eye — a button sunk in its bezel, seen aslant —: a point of its face
        // that is seen, toward one of its corners)
        const eye = shuttle
          ? ([...(renderer.shipPose?.eye ?? VESSELS.shuttle.mounts.cockpit.eye)] as [number, number, number])
          : ([0.45, 3.22, 16.193] as [number, number, number]);
        const seen = (x: [number, number, number]) => {
          const d = x.map((v, k) => v - eye[k]!) as [number, number, number];
          const l = Math.hypot(...d);
          if (deckPick?.mesh !== m) deckPick = { mesh: m, picker: new DeckPicker(m) };
          const h = deckPick.picker.pick(eye, d.map((v) => v / l) as [number, number, number], mats);
          return !!h && c.objects.includes(h.object);
        };
        if (!seen(q)) {
          // (its faces' middles, the nearest the eye first — an object holding the captain's and the first officer's
          // twin lights has its middle between them)
          const pose = (v: number) => {
            const r = 12 * Math.floor(m.verts[10 * v + 7]!);
            return [0, 1, 2].map(
              (j) =>
                mats[r + 4 * j]! * m.verts[10 * v]! +
                mats[r + 4 * j + 1]! * m.verts[10 * v + 1]! +
                mats[r + 4 * j + 2]! * m.verts[10 * v + 2]! +
                mats[r + 4 * j + 3]!,
            );
          };
          const mids: [number, number, number][] = [];
          for (let t = 0; t < m.triObj.length; t++) {
            if (m.objects[m.triObj[t]!] !== name) continue;
            const a = pose(m.idx[3 * t]!),
              b = pose(m.idx[3 * t + 1]!),
              c3 = pose(m.idx[3 * t + 2]!);
            mids.push([0, 1, 2].map((k) => (a[k]! + b[k]! + c3[k]!) / 3) as [number, number, number]);
          }
          const dist = (x: number[]) => Math.hypot(x[0]! - eye[0], x[1]! - eye[1], x[2]! - eye[2]);
          mids.sort((a, b) => dist(a) - dist(b));
          const x = mids.find(seen);
          if (x) q = x;
        }
        return { p: q, ndc: renderer.ship.cabinProject(q) };
      },
      cockpitControlAt: (id: string) => {
        const c = CONTROLS.find((x) => x.id === id);
        return c ? renderer.ship.cabinProject(controlBox(c).c) : null;
      },
      /** a point of the view (ndc) on a display's screen, on its tab for `page` (K3) — the view scanned; or
       *  null */
      cockpitScreenPoint: (slot: number, page: string) => {
        if (!cockpitHull.bvh || !cockpitHull.verts) return null;
        for (let y = 0.95; y > -0.95; y -= 0.012)
          for (let x = -0.95; x < 0.95; x += 0.012) {
            const ray = renderer.ship.cabinRay(x, y);
            const h = ray && cabinHitOf(ray.o, ray.d, cockpitHull.bvh, cockpitHull.verts);
            if (h?.screen?.slot === slot && tabAt(h.screen.u, h.screen.v) === page) return [x, y];
          }
        return null;
      },
      cabinPick: (ndcX: number, ndcY: number) => {
        const ray = renderer.ship.cabinRay(ndcX, ndcY);
        return ray && cockpitHull.bvh && cockpitHull.verts ? cabinHitOf(ray.o, ray.d, cockpitHull.bvh, cockpitHull.verts) : null;
      },
      /** the built-in scenes' names (for __bh.preset) */
      scenes: () => Object.keys(presets),
      /** the scene gallery's pictures: each scene applied, left to converge, cropped to 16:9, 640 × 360,
       *  posted to snapshots/scene-<slug>.webp (then: bun scripts/scene-thumbs.ts); `size`: larger ones, returned as data URLs and
       *  not posted (the title's: scripts/title-stills.ts) */
      captureScenes: async (names = Object.keys(presets), maxMs = 14000, size?: [number, number]) => {
        const large: string[] = [];
        const slug = (n: string) =>
          n
            .normalize("NFKD")
            .replace(/[^\w]+/g, "-")
            .replace(/^-|-$/g, "")
            .toLowerCase()
            .slice(0, 60);
        const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
        const pixelRatio = settings.pixelRatio;
        for (const name of names) {
          // (from the defaults, as a first visit would show it: no ship or exposure carried over)
          Object.assign(settings, defaultSettings(), QUALITY.high, { quality: "high", pixelRatio });
          applyPreset(name);
          // (a scene with no time of its own at 0 — not wherever the clock stood: the same picture each time)
          if (presets[name]!.time === undefined) sim.setTime(0);
          // (its shaders in first, half a second clear, a minute and a half at most, then the scene from its start: taken during the
          // compile, Titan, Venus and four others were the waiting grid, the Endurance the cockpit with its shutters down, 31 Dec 2026)
          const asked = performance.now();
          let clear = asked;
          await wait(300);
          while (performance.now() - asked < 90_000 && performance.now() - clear < 500) {
            if (!renderer.tracerSettled || renderer.compilesPending > 0 || waitRail.state.phase !== "idle") clear = performance.now();
            await wait(50);
          }
          Object.assign(settings, defaultSettings(), QUALITY.high, { quality: "high", pixelRatio });
          applyPreset(name);
          if (presets[name]!.time === undefined) sim.setTime(0);
          // (its exposure on its own light, the clock running)
          await wait(1500);
          // (still scenes are frozen and left to converge; flights and missions get a while)
          const moving = !!presets[name]!.ship || !!presets[name]!.mission;
          if (!moving) settings.animate = false;
          touch();
          const t0 = performance.now();
          await wait(2500);
          // (the Earth's maps and terrain tiles in first: up to half a minute more)
          while (!renderer.earthSettled && performance.now() - t0 < 30000) await wait(250);
          const t1 = performance.now();
          while (performance.now() - t1 < (moving ? 9000 : maxMs) && !(c.lastStats()?.phase === "converged" && !moving)) await wait(250);
          const img = await createImageBitmap(await renderer.exportPNG(settings));
          const [W, H] = size ?? [640, 360];
          const sw = Math.min(img.width, (img.height * W) / H),
            sh = (sw * H) / W;
          const cv = new OffscreenCanvas(W, H);
          const ctx = cv.getContext("2d")!;
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, W, H);
          const out = await cv.convertToBlob({ type: "image/webp", quality: size ? 0.95 : 0.82 });
          if (size) {
            const b = new Uint8Array(await out.arrayBuffer());
            let bin = "";
            for (let i = 0; i < b.length; i += 8192) bin += String.fromCharCode(...b.subarray(i, i + 8192));
            large.push(btoa(bin));
            continue;
          }
          await fetch(`/__snapshot?name=scene-${slug(name)}.webp`, { method: "POST", body: out });
        }
        return size ? large : names.length;
      },
      time: () => sim.time,
      /** the flight's phase: mode, control, stage (game/phase.ts) */
      phase: () => c.phase(),
      /** the 3D map's view: its distance and angles (the gestures' tests) */
      mapView: () => c.mapView(),
      mission,
      /** a system's bodies (ephemeris) and camera placement, for automation */
      /** the flight's recorder (game/recorder.ts): the tablet's telemetry, its CSV */
      recorder,
      /** the HUD's room (hud/layout.ts): the panels shown and the boxes the HUD's canvas drew this frame [CSS px] —
       *  the e2e "nothing overlaps" reads them */
      /** the GPU device (PLAN-MONDE M2): lost on purpose — its recovery tested —, how many frames since */
      gpu: {
        /** "simulated" (default): told as a reset; "browser": destroyed with no mark, as Safari reports a real loss
         *  (recovered); "released": the page's own release, as when it goes away (not recovered — the game stops) */
        lose: (kind: "simulated" | "browser" | "released" = "simulated") =>
          kind === "browser" ? renderer.browserLoss() : kind === "released" ? renderer.release() : renderer.simulateLoss(),
        /** the renderer's generation: one more for each made again after a loss */
        generation: () => renderer.generation,
        lost: () => renderer.lost,
        frames: () => renderer.frameTelemetry,
      },
      /** PLAN-REGLAGES-MACHINES D1 — the environment the game reads itself in (quality/environment.ts): the one held, since when, the
       *  frame's own answer waiting its dwell, the changes, and the signals it was read from (read only) */
      env: () => ({ ...envTracker.state, signals: envTracker.signals }),
      /** PLAN-REGLAGES-MACHINES D4 — the machine as the game sees it (quality/machine.ts): its fingerprint, the class recognised (null:
       *  unknown), the profile taken in the environment now and the governors' budget it gives */
      // (EW4, D31: and the volunteers' machine sheet — the same action as the Labo's ⋯ › Machine sheet and TARS's machine_sheet:
      // `sheet()` now, with the last measure; `measureSheet(seconds = 15, { deliver })` a measure then the sheet, downloaded and
      // copied with deliver; `sheetState()` running, its progress, the last sheet and how it was handed over)
      // (`cadence`: 60, or a steady 30 while the machine is hot — quality/cadence.ts)
      machine: Object.assign(
        () => ({ ...machineNow.state, budgetMs: renderer.frameBudget(settings), cadence: heatCadence.state(performance.now()) }),
        {
          sheet: () => c.machineSheet.sheet(),
          measureSheet: (seconds?: number, o?: { deliver?: boolean }) => c.machineSheet.run(seconds, o),
          sheetState: () => c.machineSheet.state(),
        },
      ),
      /** PLAN-REGLAGES-MACHINES A1 — the loads' register (load/register.ts): each frame's class I/V/A/B, the episodes V/A/B with the
       *  works under way, the longest frozen span; `holdImage(ms)`: the scene not drawn for that long, as a missing kernel (the
       *  register's positive witness) */
      /** PLAN-SCANNER-AAA — the scanner (⇧@): `pulse(mode?)` a wave, `hold(on, mode?)` the held scan, `mode(m)` its mode (the
       *  setting `scannerMode`), `stop()` all off, `state()` { mode, held, heldPhase, wave, active, pulses }; `modes` the five */
      scanner: {
        modes: [...SCAN_MODES],
        pulse: (mode?: string) => c.scanner.pulse(isScanMode(mode) ? mode : undefined),
        hold: (on = true, mode?: string) => c.scanner.hold(!!on, isScanMode(mode) ? mode : undefined),
        mode: (m: string) => {
          if (!isScanMode(m)) throw new Error(`scanner.mode: one of ${SCAN_MODES.join(", ")}`);
          c.scanner.mode(m);
        },
        stop: () => c.scanner.stop(),
        state: () => c.scanner.state(),
        /** a lever of measure (SC1): the pulse held at k (0 … 1 of its run) for repeatable captures — null: its own clock */
        pose: (k: number | null) => c.scanner.pose(k === null || k === undefined ? null : Math.min(1, Math.max(0, Number(k)))),
      },
      /** PLAN-PHARES-AAA — the lighthouses: `state()`, `near(n)`, `info(id)`, `find(query, n)`, `look(id, { dist, bearing, up })`
       *  (docs/BH-API.md) */
      lighthouses: c.lighthouses,
      /** the Circuit Playground panel (docs/PUPITRE-CPX.md): `status()`, `pages()`, `page(id | null)`, `test()`. Its port is opened by the
       *  player's click alone, in Settings › Controls */
      pupitre: c.pupitre,
      /** which GPU the game draws on, and the help for a Windows laptop on its integrated one (gpu-choice.ts, ui/gpu-tip.ts):
       *  `state()` the verdict ({ kind: "integrated" | "fixed" | "ok", label, … }, null before the adapter), `dismiss()` the
       *  title's card put away (the title's « Don't show again »), `reset()` all forgotten, `simulate(adapter, userAgent?)` a lever
       *  of test — the verdict of an adapter as a Windows Chrome would give it (`{ vendor: "intel", architecture: "gen-12lp" }`),
       *  kept as a real start keeps it: the next `simulate` of a dedicated GPU is then "fixed" */
      gpuChoice: {
        state: () => gpuChoice.verdict,
        dismiss: () => gpuChoice.dismiss(),
        reset: () => gpuChoice.reset(),
        simulate: (a: AdapterSeen, userAgent?: string) =>
          gpuChoice.observe(
            a,
            userAgent ?? "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
          ),
      },
      loads: {
        report: () => loadRegister.report(),
        reset: () => loadRegister.reset(),
        running: () => loadRegister.running(performance.now()),
        mark: (name: string) => loadRegister.mark(name, performance.now()),
        holdImage: (ms: number) => {
          renderer.holdSceneUntil = performance.now() + Math.max(0, Math.min(ms, 30_000));
        },
        /** B2's witness: the scene's realtime tracer kernels taken as missing for `ms` — stage 0 draws (class V, "stage-0") */
        missKernels: (ms: number) => {
          renderer.missKernelsUntil = performance.now() + Math.max(0, Math.min(ms, 30_000));
        },
        /** B2 — stage 0: compiled, its compile [ms], drawing this frame, on (false: the last image kept, as before) */
        stage0: () => ({
          ready: !!renderer.stage0?.ready,
          failed: !!renderer.stage0?.failed,
          compileMs: Math.round(renderer.stage0?.compileMs ?? 0),
          now: renderer.stage0Now,
          on: renderer.stage0On,
          // (C4: fading out over the scene's own image come back)
          fading: renderer.stage0Fading,
          phase: renderer.stage0Phase,
          // (D27 → D32: its look — 1 the mesh, the default; 0 the graticule alone —; the mesh's lines drawn by the last stage 0; their
          // pipeline; the Earth's outlines loaded)
          style: renderer.stage0Style,
          outlines: !!renderer.stage0?.outlinesReady,
          wireNow: renderer.stage0WireNow,
          wire: renderer.stage0Wire(),
        }),
        setStage0: (on: boolean) => {
          renderer.stage0On = on;
        },
        /** D27 (Q20) — stage 0's look, Sam's mock-ups: 0 the graticule (the default), 1 the mesh in lines, 2 the scanner, 3 the hologram */
        setStage0Style: (style: number) => {
          renderer.setStage0Style((Math.round(style) === 0 ? 0 : 1) as Stage0Style);
        },
        /** B3 — the kernels asked ahead (load/anticipation.ts): asked, in time, late, wasted, by source, the head start; `reset` too */
        anticipation: () => renderer.anticipation.report(),
        anticipationReset: () => renderer.anticipation.reset(),
        /** B4 — the calibration: its plan ("first", "changed", "done" and the keys), started at, the fingerprint, the store, the keys
         *  total / ready / left / dropped, the time announced [s]. `calibrate(keys?)`: started now (keys given: those, a test's);
         *  `calibrationStop()`: its keys left dropped (the player's choice — interruptible) */
        /** C1 — the one wait state (load/wait-state.ts): waiting, its kind (gpu, veil, compile, data), what, since [ms], the time
         *  announced [s], what the world shows (full, partial, stage0, held), the works the image does not wait for */
        wait: () => waitTracker.state,
        /** C3 — the view while the world cannot be shown (load/wait-view.ts): its phase, the view to give back, the shutters wanted
         *  and drawn */
        waitView: () => ({ ...waitView.state, shuttersDrawn: renderer.shutters }),
        /** RM11 (D17) — a long wait's rail (load/wait-rail.ts): its phase (idle, rolling, returning, yielded), what it turns
         *  (cockpit: the head on the mount; free: the free camera), the look given back after, one turn's length [s] */
        waitRail: () => ({ ...waitRail.state }),
        calibration: () => calibrator.state(renderer),
        calibrate: (keys?: number[]) => (keys ? renderer.calibrate(keys) : calibrator.start(renderer, Date.now())),
        // (the loads' one action — load/loads-summary.ts —, as the compile meter's Stop and TARS's `loads` stop_calibration: the keys
        // left dropped, `calibration().stopped` says by whom; the keys dropped returned)
        calibrationStop: () => c.loadsAction.stopCalibration("bh").stopped,
        /** B4 — what the player is told: phase (idle, running, done, stopped), shown, why, keys total/ready/left, the time announced */
        calibrationNotice: () => c.loadsAction.notice(),
        /** C1 — the Labo's « Loads » reading (TARS's `loads` status too): the register's counts and shares by class, the wait now,
         *  the works running, the last ended, the last episodes, the calibration's notice */
        summary: () => c.loadsAction.summary(),
        calibrationSave: () => calibrator.save(renderer, Date.now()),
        /** the loads' trace (load/trace.ts): the works running and ended — kernels, pipelines, predictions, stages, network,
         *  textures, tiles, workers —, the marks, the frames, the lanes' counts, and the GPU's memory estimated by family */
        trace: () => c.loadsDebug.trace(),
        /** the debugger's seven cards as it draws them (load/loads-debug-model.ts): their tone, figure and rows, both languages */
        cards: () => debugCards(c.loadsDebug.sources()),
        /** the Labo's loads debugger (ui/loads-debug.ts) — the same window as the Labo's ⋯ and ⇧F10, TARS's interface.open:loads */
        debug: {
          open: () => c.loadsDebug.win().toggle(true),
          close: () => c.loadsDebug.win().toggle(false),
          isOpen: () => c.loadsDebug.win().isOpen,
          /** its window [s]: 15, 60 or 300 */
          setWindow: (s: DebugWindow) => c.loadsDebug.win().setWindow(s),
          setPaused: (p: boolean) => c.loadsDebug.win().setPaused(p),
          /** the trace emptied (the works running stay), as its « Clear » */
          clear: () => c.loadsDebug.win().clear(),
          /** what it shows: open, window, paused, its tone, each card's tone, the bars drawn, the one pinned */
          state: () => c.loadsDebug.win().state(),
        },
      },
      hud: {
        boxes: () => {
          remeasureHud();
          return [...hudPanels(), ...hudDrawn];
        },
      },
      sys: {
        bodyState: (id: string, t: number) => bodyState(GARGANTUA_SYSTEM, id, t),
        setHolePose,
        mouth: (t?: number) => mouth(settings, t),
        /** our universe (home frame, our mouth at the origin) */
        setHomePose: (
          X: [number, number, number],
          fwd: [number, number, number],
          up?: [number, number, number],
          vel?: [number, number, number],
        ) => setHomePose(settings, X, fwd, up, vel),
        homePosition: () => homePosition(settings),
        /** (PV5) one of our bodies' figure: its equatorial radius [m] and flattening — the ellipsoid its latitudes, longitudes and
         *  heights are taken over (WGS84 for the Earth); null for an unknown id */
        figure: (id: string) => {
          const b = solarBody(id);
          // (one of Gargantua's worlds: its sphere — Edmunds' film, 20 Dec 2026)
          return b ? { a: b.radius * M_METRES, f: flatteningOf(id) } : theirFigure(id, settings.massSolar);
        },
        /** the subsolar point of one of our bodies now (the view's time): [latitude, east longitude] on its own axes [°] */
        subsolar: (id: string) => {
          const t = camera.viewController().viewTime();
          const q = toBodyFixed(id, solarState("sun", t).pos, t);
          const r = Math.hypot(...q);
          return [(Math.asin(q[2] / r) * 180) / Math.PI, (Math.atan2(q[1], q[0]) * 180) / Math.PI] as [number, number];
        },
        /** the flown craft's navigation state, our side (controller ourNav: home frame [M, c], its reference
         *  body's place and velocity, the time [M]) — what the autopilots fly from; null elsewhere */
        nav: () => camera.ourNav(cameraFrame(settings)),
        /** the local vertical (the figure's normal — WGS84's geodetic one on the Earth) in the camera's coordinates —
         *  right, up, forward —, as the HUD's horizon takes it (controller horizonAxes); null away from a world */
        viewUp: () => {
          const cam = cameraFrame(settings);
          const u = camera.horizonAxes(cam)?.up;
          if (!u) return null;
          const d = (a: readonly number[]) => u[0] * a[0]! + u[1] * a[1]! + u[2] * a[2]!;
          return [d(cam.right), d(cam.up), d(cam.fwd)] as [number, number, number];
        },
        /** the planner's own prediction (our-predict.ts predictOurs, no node) from the flown craft's state: its
         *  closest approach to a body within `days` — its height [km] and time [M]; the lab measures the
         *  planner's physics against the flight's with it (null: no state, or not within reach) */
        predictClosest: (id: string, days = 5) => {
          const nav = camera.ourNav(cameraFrame(settings));
          const b = solarBody(id);
          if (!nav || !b) return null;
          const path = predictOurs(nav.X, nav.V, nav.t, [], { tMax: (days * 86400) / M_SECONDS, maxSteps: 200000 });
          let best = { d: Infinity, i: -1 };
          for (let i = 0; i < path.pts.length; i++) {
            const P = ourState(id, path.times[i]!).pos;
            const d = Math.hypot(path.pts[i]![0] - P[0], path.pts[i]![1] - P[1], path.pts[i]![2] - P[2]);
            if (d < best.d) best = { d, i };
          }
          return best.i < 0 ? null : { km: ((best.d - b.radius) * M_METRES) / 1e3, t: path.times[best.i]!, steps: path.pts.length };
        },
        /** the planner's coast (predictOurs) from a state, with nodes ({t, dv: [P, N, R]}), to a time: the state
         *  there [M, c] (the lab: a burn as flown against the same burn as planned) */
        predictAt: (
          X: [number, number, number],
          V: [number, number, number],
          t: number,
          nodes: { t: number; dv: [number, number, number] }[],
          tAt: number,
        ) => {
          const path = predictOurs(X, V, t, nodes, { tMax: tAt - t + 1e-6, maxSteps: 200000, accel: camera.thrustMax() });
          const k = path.times.length - 1;
          return { X: path.pts[k]!, V: path.vels[k]!, t: path.times[k]! };
        },
        /** a point of the home frame [M] on a body's own turning axes [M] (tests: a craft against a runway) */
        bodyFixed: (id: string, X: [number, number, number], t: number) => toBodyFixed(id, X, t),
        /** a home-frame point's height over a body's ground as drawn and flown [m] (the gear's measure: tests) */
        heightOverGround: (id: string, X: [number, number, number], t: number) => gearHeight(id, X, t) + GEAR,
        /** an airfield's approaches (world/approaches.ts — PLAN-APPROCHES AP0): every end's, real (nav.dat) then built; fetched */
        approaches: async (code: string) => {
          const f = await fieldByCode(code);
          return f ? approachesForAsync(f) : [];
        },
        /** the geoid's N [m] at a latitude, longitude [°]: the sea's surface over the WGS84 ellipsoid (system/geoid.ts;
         *  0 until its map is in) */
        geoid: (lat: number, lon: number) => geoidDeg(lat, lon),
        /** the Earth's ground [m over the ellipsoid] at a latitude, longitude [°], as stood on (the sea at the geoid) */
        groundAt: (lat: number, lon: number) => groundRelief("earth", bodyFixedOf("earth", lat, lon, 0)),
        /** the same ground without the procedural detail — the data's alone, graded (PLAN-J7 J7-1: under an approach funnel the two equal) */
        groundBareAt: (lat: number, lon: number) => groundBare("earth", bodyFixedOf("earth", lat, lon, 0)),
        /** PLAN-J8 J8-3: the building cells' pool (system/cell-pool.ts) — `want(list)` the cells wanted now ({x, y, priority 0 view and near
         *  · 1 track · 2 behind · 3 rest, d [m]}: the whole set), `stats()`, `got()` the cells handed since `clear()` (key, bytes, from the
         *  prepared cache, ms in the worker) */
        cells: (() => {
          const got = new Map<string, { bytes: number; cached: boolean; ms: number; at: number }>();
          let on = false;
          const P = () => {
            const p = cellPool();
            if (!on) {
              on = true;
              p.listen((c) =>
                got.set(`${c.x}/${c.y}`, { bytes: c.buf.byteLength, cached: c.cached, ms: Math.round(c.ms), at: performance.now() }),
              );
            }
            return p;
          };
          return {
            want: (l: CellWant[]) => P().want(l),
            stats: () => P().stats(),
            got: () => [...got].map(([key, v]) => ({ key, ...v })),
            clear: () => got.clear(),
            /** (PLAN-REGLAGES-MACHINES M2, lightSceneryStream) the game's cell pools' shared bound: { limit, used, waiting, entered, waited } */
            gate: () => cellGate.stats(),
          };
        })(),
        /** PLAN-J8 J8-A — « all loaded before the flight » (Sam, 16 Nov 2026): whether the place is ready to be flown with nothing more to
         *  fetch — the ground's tiles in, the near scene complete (not the quick one), the building cells' pool idle (nothing queued,
         *  running, nor waiting past its bound), the far layer's wanted cells all resident (`missing`: J8-4's building-far.ts, when it
         *  says it) —; `why` names what is not yet. Read by the e2e (J8-A) before the take-off, and by anyone who waits for a place. */
        /** PLAN-J8 §0 criterion 1 (the census's side): the prepared building cells' records round a place by ring of distance
         *  (zone-cells.ts censusRings; the cells read from kerr-cells-v<format>, none prepared here — a cell not in the cache is counted
         *  in `missing`). `ringsM`: the outer radii, rising (default 0.5, 1, 2, 5, 10, 15, 20 km). */
        census: async (lat: number, lon: number, ringsM: number[] = [500, 1_000, 2_000, 5_000, 10_000, 15_000, 20_000]) => {
          const tiles = tilesWithin(BDTOPO_Z, lat, lon, ringsM[ringsM.length - 1] ?? 0);
          const cells = await readBuildingCells(tiles);
          return { cells: cells.length, missing: tiles.length - cells.length, rings: censusRings(cells, lat, lon, ringsM) };
        },
        /** PLAN-J8 §0 criterion 1, the drawn side (render session, 17 Nov 2026): the same census over the cells drawn now alone
         *  (renderer.drawnBuildingCells — the far layer's resident cells not left to the near meshes, the near meshes' resident ones), by
         *  the same rings — set against `census`: a ring's buildings prepared but not drawn are its shortfall. */
        drawnCensus: async (lat: number, lon: number, ringsM: number[] = [500, 1_000, 2_000, 5_000, 10_000, 15_000, 20_000]) => {
          const tiles = new Map(renderer.drawnBuildingCells().map((t) => [`${t.x}/${t.y}`, t]));
          const cells = await readBuildingCells([...tiles.values()]);
          return { cells: cells.length, rings: censusRings(cells, lat, lon, ringsM) };
        },
        flightReady: (o?: { track?: { points: readonly (readonly [number, number, number?])[] } }) =>
          worldReadiness({ renderer, zones: async () => (await c.pwa.zones?.list()) ?? [] }, o),
        /** PLAN-J8 J8-L: the streets' cells' pool (street-cells.ts — the lamps, the cars' roads), as `cells`: `want(list)`, `stats()`,
         *  `got()` (key, bytes, from the prepared cache, ms), `clear()` */
        streets: (() => {
          const got = new Map<string, { bytes: number; cached: boolean; ms: number; at: number }>();
          let on = false;
          const P = () => {
            const p = streetPool();
            if (!on) {
              on = true;
              p.listen((c) =>
                got.set(`${c.x}/${c.y}`, { bytes: c.buf.byteLength, cached: c.cached, ms: Math.round(c.ms), at: performance.now() }),
              );
            }
            return p;
          };
          return {
            want: (l: CellWant[]) => P().want(l),
            stats: () => P().stats(),
            got: () => [...got].map(([key, v]) => ({ key, ...v })),
            clear: () => got.clear(),
          };
        })(),
        /** PLAN-J8 J8-8: the near meshes' cells' pool (mesh-cells.ts, kerr-mesh-v1), as `streets`: `want(list)`, `stats()`, `got()`
         *  (key, bytes, buildings, triangles, from the prepared cache, ms), `clear()` */
        meshes: (() => {
          const got = new Map<string, { bytes: number; buildings: number; triangles: number; cached: boolean; ms: number; at: number }>();
          let on = false;
          const P = () => {
            const p = meshPool();
            if (!on) {
              on = true;
              p.listen((c) => {
                const h = readMeshHeader(c.buf);
                got.set(`${c.x}/${c.y}`, {
                  bytes: c.buf.byteLength,
                  buildings: h?.buildings ?? 0,
                  triangles: h?.triangles ?? 0,
                  cached: c.cached,
                  ms: Math.round(c.ms),
                  at: performance.now(),
                });
              });
            }
            return p;
          };
          return {
            want: (l: CellWant[]) => P().want(l),
            stats: () => P().stats(),
            got: () => [...got].map(([key, v]) => ({ key, ...v })),
            clear: () => got.clear(),
          };
        })(),
        /** PLAN-J8 J8-8b: the forest cells' pool (forest-cells.ts, kerr-forest-v1), as `meshes`: `want(list)`, `stats()`, `got()` (key,
         *  bytes, candidates, from the prepared cache, ms), `clear()` */
        forests: (() => {
          const got = new Map<string, { bytes: number; candidates: number; cached: boolean; ms: number; at: number }>();
          let on = false;
          const P = () => {
            const p = forestPool();
            if (!on) {
              on = true;
              p.listen((c) =>
                got.set(`${c.x}/${c.y}`, {
                  bytes: c.buf.byteLength,
                  candidates: readForestHeader(c.buf)?.candidates ?? 0,
                  cached: c.cached,
                  ms: Math.round(c.ms),
                  at: performance.now(),
                }),
              );
            }
            return p;
          };
          return {
            want: (l: CellWant[]) => P().want(l),
            stats: () => P().stats(),
            got: () => [...got].map(([key, v]) => ({ key, ...v })),
            clear: () => got.clear(),
          };
        })(),
        /** the craft's gear (gear.ts GEARS: each leg on the craft's axes) */
        gears: () => GEARS,
        /** the Earth's runways as drawn (sites.ts EARTH_RUNWAYS: threshold, landing direction — WGS84) */
        runways: () => EARTH_RUNWAYS,
        /** where the camera is over the body it is nearest, our side: its geodetic latitude, longitude [°]
         *  and height over the ellipsoid [m] (null: about the hole, or by the Sun alone) */
        geodetic: () => {
          const X = homePosition(settings);
          if (!X) return null;
          const t = sim.time;
          const id = referenceBody(X, t);
          const b = id === "sun" ? null : solarBody(id);
          if (!b) return null;
          const g = cartToGeodetic(b.radius, flatteningOf(id), toBodyFixed(id, X, t));
          return {
            body: id,
            lat: (g.lat * 180) / Math.PI,
            lon: (g.lon * 180) / Math.PI,
            altM: g.h * M_METRES,
            radiusM: b.radius * M_METRES,
          };
        },
        /** where the camera sees a body (CPU geodesics, retarded, aberrated): a look direction */
        look: (id: string) => bodyLook(settings, cameraFrame(settings), id as Body, sim.time).look,
      },
      /** Freezes the loop's own simulation; step(dt) then advances it (camera, mission, time) by dt. */
      freeze: (on: boolean) => c.freeze(on),
      /** what holds the flight's step this frame — "frozen" (freeze), "paused" (a menu), "gpu" (a device made again), "render",
       *  "replay" —, null when it runs (game/session.ts) */
      held: () => c.held(),
      /** this frame's view pose — the view's own settings, the scene's time, the canvas, the scale, the frame's number —, frozen
       *  (game/view-pose.ts, audit AR-07) */
      viewPose: () => c.viewPose(),
      /** the flight's accepted state at this frame's end — time, frame, generation, what held it, the craft flown —, frozen */
      simState: () => c.simState(),
      /** holds the render scale (the image rendered at that share of the canvas, upscaled by the display); null: released */
      forceScale: (x: number | null) => c.forceScale(x),
      offerLighter: (rate?: number) => c.offerLighter(rate),
      /** the flight's jitter probe (src/jitter, docs/progress/JITTER-VOL.md): start(max?), stop(), mark(label), samples(from?),
       *  report({ from, to, sigma }) — the image's jitter in pixels a frame by cause (flight, rig, camera shake, display
       *  shake, pacing) */
      jitter: c.jitter,
      /** the camera's smoothness sensor (src/camera/metrics.ts, PLAN-CAMERA-AAA CAM0): start(max?), stop(), mark(label —
       *  "cut" forgives the next frame's move), samples(), report({ from, to }) — the jumps, snapped aims, fov jumps and
       *  speed breaks a viewer sees */
      cam: c.cam,
      /** the voyage under way (camera/voyager.ts, PLAN-CAMERA-AAA CAM4): name, T and Tau (the world's and the traveller's
       *  durations [s]), t and tau (so far [s]), beta, gamma, betaPeak, a [1/M], u (the share of the way), left [M], phase,
       *  limited — null when none */
      voyage: c.voyage,
      /** an itinerary (main.ts): tour(stops, hold? [s]) voyages to each stop in turn — through the wormhole where one
       *  lies beyond it (a voyage to its mouth, down its throat, on) —, holding `hold` wall seconds at each; null: begun.
       *  touring(): { stop, i, of } while under way, else null */
      tour: c.tour,
      touring: c.touring,
      /** the real traffic's focus (traffic/focus.ts — the flown craft, else the view's eye): { focus: { lat, lon, alt, airR,
       *  seaR, who, jumps } | null, here, moves, status, at, asks: { air, sea, trace }, planes, ships } */
      trafficFocus: c.trafficFocus,
      spectate: (on: boolean) => c.spectate(on),
      /** the airport view (controller/airportview.ts — PLAN-AEROPORT-AAA): its arrivals and departures filmed one after the other —
       *  await __bh.airport.start("LFPG", "auto"), .mode("tower"), .next(), .state(), .caption(), .stop() */
      airport: {
        audit: (enabled?: boolean, rateHz?: number) => {
          if (enabled !== undefined) trafficAudit.toggle(enabled, rateHz);
          return trafficAudit.drain();
        },
        start: async (code?: string, mode: AirportMode = "cinema") => {
          const f = await airportByCode(c.camera, code);
          if (!f) throw new Error(`no airport ${code ?? "near"}`);
          const why = await airportLaunch(c.camera, f, mode, () => c.spectate(true));
          if (why) throw new Error(why);
          return f.icao || f.ident;
        },
        stop: () => airportStop(),
        mode: (m: AirportMode) => airportMode(m),
        next: () => airportNext(),
        caption: () => airportCaption(),
        activity: (enabled?: boolean) => airportExperience(c.camera, enabled),
        /** (the e2e replay's sampler — tests/flight/lib/sampler.ts) the view's light state: its airport and centre, the director's mode
         *  and shot, the one filmed, the queue's ids, events and arrivals/departures — null: off */
        brief: () => {
          const S = airportState();
          return S
            ? {
                code: S.code,
                lat: S.lat,
                lon: S.lon,
                mode: S.dir.mode,
                shot: S.shot,
                // (the one filmed now — a cutaway's (R1) while its sequence's subject waits —, its sequence's)
                current: S.presented?.c.id ?? S.current,
                subject: S.current,
                eyeDist: S.eyeDist === undefined ? null : Math.round(S.eyeDist),
                fov: S.eyeFov === undefined ? null : Math.round(S.eyeFov * 10) / 10,
                queue: S.queue.map((A) => ({ id: A.c.id, eta: Math.round(A.eta * 10) / 10, dep: !!A.dep, rw: A.way.name })),
              }
            : null;
        },
        state: () => {
          const S = airportState();
          return S
            ? {
                experience: airportExperience(c.camera),
                code: S.code,
                name: S.name,
                mode: S.dir.mode,
                shot: S.shot,
                current: S.current,
                done: [...S.done],
                queue: S.queue.map((A) => ({
                  provenance: A.c.provenance ?? "observed",
                  id: A.c.id,
                  cs: A.c.cs,
                  type: A.c.type,
                  runway: A.way.name,
                  eta: A.eta,
                  dep: !!A.dep,
                  gnd: A.c.gnd,
                  over: A.c.over,
                })),
              }
            : null;
        },
      },
      viewAt: (lat: number, lon: number, o?: { altM?: number; heading?: number; pitch?: number; fov?: number; tripod?: boolean }) =>
        c.viewAt(lat, lon, o),
      /** (Q6-ISS ISS4) the ISS's live-stream cameras: issCamera(id) looks through one (its native framing; no craft flown),
       *  issCamera("back") gives the view before back — why not, or null —; issCameras() lists them (id, label, status,
       *  calibrated, fovDeg) — the Camera panel's and TARS's action */
      issCamera: (id: IssCameraId | "back") => c.issCamera(id),
      issCameras: () => issCameraList(),
      /** the offline cache: ready(), stats(), clearTiles(), update(), waiting */
      pwa: c.pwa,
      gis: c.gis,
      drone: c.drone,
      heli: c.heli,
      flypad: c.flypad,
      telescope: c.telescope,
      /** the network's light: stats() — in flight now by kind, requests, failures, 429s, MB, seconds in each state and the
       *  share of the time data was asked with nothing in flight (stallShare) since reset() */
      netLight: { stats: () => c.netLight.stats(), reset: () => c.netLight.reset() },
      /** the calendar's "now" for the scenes of the real time (the station, the fleet): fixed by tests */
      setDate: setDateNow,
      /** the ground's height above a body's mean radius at latitude, east longitude [°] — the relief the
       *  craft stands on (the Earth's: its tiles, once in) [m] */
      relief: (body: string, lat: number, lon: number) =>
        universeOf(body) === "gargantua"
          ? theirRelief(body, lat, lon, camera.viewController().viewTime(), settings.spin, settings.massSolar)
          : groundRelief(body, bodyFixedOf(body, lat, lon, 0)),
      step: (dt: number) => stepBy(dt),
      /**
       * A film captured frame by frame (docs/PLAN-VIDEOS-PROMO.md PV0 — tests/e2e/lib/director.ts's promo mode): the flight frozen, the loop
       * drawing only the frames asked (`frame()`: one step of 1/fps s, then that step's frame alone — its motion, its blur on the film's
       * shutter; `converge(n)`: n frames over the scene as it stands, while its data come in), the renderer's clock and the real traffic's
       * on the film's. `stop()` gives the page back its own time.
       */
      /**
       * The player's Studio (PLAN-RENDU-VIDEO-AAA RV2, studio/studio.ts): a film of the scene from now, everything on screen but the
       * interface, each frame waited for until its data and compiles are in (capped, told). `start(job)` begins it (false: one is
       * rendering), `state()` its progress — `{ running, frame, frames, elapsedS }` —, then, once done, its report; `stop()` ends it;
       * `videoPart(offset, length)` its file's bytes (base64); `framePng(i)` a kept frame (job.keep) as a PNG (base64).
       */
      studio: {
        start: async (o: import("./studio/studio").StudioJob & { pngFolder?: string }) => {
          if (c.studio.active) return false;
          studioLast = null;
          studioBytes = null;
          // (RV4: `pngFolder` — each frame also a PNG, in that folder of the browser's own file system: the e2e's stand-in for the
          // folder the player picks; emptied first)
          const { pngFolder, ...job } = o;
          let pngDir: FileSystemDirectoryHandle | null = null;
          if (pngFolder) {
            const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("studio", { create: true });
            await dir.removeEntry(pngFolder, { recursive: true }).catch(() => {});
            pngDir = await dir.getDirectoryHandle(pngFolder, { create: true });
          }
          studioRun = c.studio.render({ ...job, pngDir, onFrame: undefined });
          void studioRun.then(async (r) => {
            studioLast = r;
            studioBytes = r.blob ? new Uint8Array(await r.blob.arrayBuffer()) : null;
            studioRun = null;
          });
          return true;
        },
        state: () => {
          const s = c.studio.state();
          if (s) return { running: true, ...s };
          if (studioRun) return { running: true, frame: 0, frames: 0, elapsedS: 0 };
          // (the last film's — ours, else the render dialog's)
          const last = studioLast ?? c.studio.last;
          return last ? { running: false, ...studioReport(last) } : null;
        },
        stop: () => c.studio.stop(),
        /** RV5: while a film renders, the settings it holds as the player had them (null: no film) — the ones put back after */
        played: () => c.studio.played(),
        /** a measuring lever (RV8): false — a film's route not prepared before its first frame (the baseline); default true */
        prepRoute: (on = true) => {
          c.studio.prepRoute = on;
          return on;
        },
        /** a measuring lever (RV8, 5 Dec 2026): false — a film's near scene not centred along its route (the game's own centring) */
        focusRoute: (on = true) => {
          c.studio.focusRoute = on;
          return on;
        },
        /** a measuring lever (RV4, 5 Dec 2026): false — the film's picture kept in the memory until its end (the old path), not
         *  spooled into the browser's own file system */
        spoolToDisk: (on = true) => {
          c.studio.spoolToDisk = on;
          return on;
        },
        /** RV4: the PNGs of a `pngFolder` — their count, their names' first and last, their sizes [bytes] (first, total) */
        pngInfo: async (folder: string) => {
          const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("studio", { create: true });
          const d = await dir.getDirectoryHandle(folder);
          const files: { name: string; size: number }[] = [];
          for await (const [name, h] of (d as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries())
            if (h.kind === "file") files.push({ name, size: (await (h as FileSystemFileHandle).getFile()).size });
          files.sort((a, b) => a.name.localeCompare(b.name));
          return {
            count: files.length,
            first: files[0]?.name ?? null,
            last: files.at(-1)?.name ?? null,
            firstBytes: files[0]?.size ?? 0,
            bytes: files.reduce((s, f) => s + f.size, 0),
          };
        },
        /** RV4: a PNG of a `pngFolder` (base64) */
        pngFile: async (folder: string, name: string) => {
          const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("studio", { create: true });
          const f = await (await (await dir.getDirectoryHandle(folder)).getFileHandle(name)).getFile();
          return b64(new Uint8Array(await f.arrayBuffer()));
        },
        /** RV4: the browser's own file system as the Studio leaves it — its films and spools (names, sizes) */
        files: async () => {
          const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("studio", { create: true });
          const out: { name: string; kind: string; size: number }[] = [];
          for await (const [name, h] of (dir as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries())
            out.push({ name, kind: h.kind, size: h.kind === "file" ? (await (h as FileSystemFileHandle).getFile()).size : 0 });
          return out;
        },
        videoPart: (offset: number, length = 4 << 20) =>
          studioBytes ? b64(studioBytes.subarray(offset, Math.min(studioBytes.length, offset + length))) : "",
        /** The sound's sync witness (RV4): a 3 s film of 320×180 at 24 i/s through the Studio's writer — black, white at frames 24 and
         *  48 — with 10 ms beeps of 1 kHz at `beeps` [s] (default 1 and 2.05: one on its white frame, one 50 ms late — the witness
         *  that the measure sees an offset); its bytes by `videoPart`, what the writer said. */
        syncProbe: async (beeps: number[] = [1, 2.05], disk = true) => {
          const fps = 24;
          const sr = 48000;
          const cfg = await VideoWriter.supported(320, 180, fps, "mp4");
          if (!cfg || cfg.format !== "mp4") throw new Error("syncProbe: no MP4 encoder");
          // (RV4, 5 Dec 2026: through the film's own path — the picture spooled into the browser's file system, the file put together
          // into one of its files —, else the memory's)
          const onDisk = disk && opfsWritable();
          const w = new VideoWriter(cfg, fps, onDisk ? await opfsSpool(`spool-sync-${Date.now()}.bin`) : undefined);
          const cv = new OffscreenCanvas(320, 180);
          const g = cv.getContext("2d")!;
          for (let i = 0; i < 3 * fps; i++) {
            g.fillStyle = i === fps || i === 2 * fps ? "#fff" : "#000";
            g.fillRect(0, 0, 320, 180);
            await w.addImage(cv);
          }
          const buf = new AudioBuffer({ length: 3 * sr, numberOfChannels: 2, sampleRate: sr });
          for (const t of beeps)
            for (let c = 0; c < 2; c++) {
              const d = buf.getChannelData(c);
              const at = Math.round(t * sr);
              for (let k = 0; k < 480; k++) d[at + k] = 0.5 * Math.sin((2 * Math.PI * 1000 * k) / sr);
            }
          const s = await w.addSound(buf);
          const blob = await w.finish(onDisk ? await fileSink(await browserFilm(`sync-${Date.now()}.mp4`), "browser") : undefined);
          studioBytes = new Uint8Array(await blob.arrayBuffer());
          return { ...s, bytes: studioBytes.length, beeps, disk: onDisk };
        },
        framePng: async (i: number) => {
          const cv = studioLast?.kept.get(i);
          if (!cv) return "";
          return b64(new Uint8Array(await (await cv.convertToBlob({ type: "image/png" })).arrayBuffer()));
        },
        /**
         * The game's recordings (RV7, Sam's D6): `toggle()` is ● on the time bar (begins, or ends and keeps one), `state()` the recorder's
         * `{ on, seconds, frames, last }`, `list()` the recordings kept (latest first), `film(job)` Render › Video's « a recording » —
         * `{ recording: id, from?, to?, width?, height?, fps?, draft?, format? }`, why not or null —, its progress by `video.state()`'s
         * twin `__bh.studio.state()`; `videoPart(offset, length)` the last video made by the dialog (base64), `lastVideo()` its figures.
         */
        /** a measuring lever (Studio.trace): each film frame's log keeps what the scene drew of the others — `sceneOthers` */
        trace: (on = true) => {
          c.studio.trace = on;
          return on;
        },
        /** what the scene drew of the others at the last frame (the same as a traced film frame's `scene`) */
        scene: () => sceneOthers(c.renderer, (c.pcd?.pcd as Parameters<typeof sceneOthers>[1]) ?? null, c.recordings.hudRunway()),
        rec: {
          /** a measuring lever: false — the recording's fields not written again before each film frame is drawn (the witness) */
          reapply: (on: boolean) => c.recordings.reapply(on),
          /** a measuring lever: fn(t) after each frame kept, t its time on the recording [s] — the scene read at the frame kept */
          probe: (fn: ((t: number) => void) | null) => c.recordings.probe(fn),
          toggle: () => c.recordings.toggle(),
          state: () => c.recordings.state(),
          list: () => c.recordings.list(),
          film: (o: Omit<import("./renderdialog").VideoJob, "shot">) => {
            recBytes = null;
            return c.recordings.film(o);
          },
          lastVideo: () => {
            const v = c.recordings.lastVideo();
            return v
              ? {
                  name: v.name,
                  frames: v.frames,
                  seconds: v.seconds,
                  width: v.width,
                  height: v.height,
                  fps: v.fps,
                  format: v.format,
                  bytes: v.blob.size,
                  draft: v.draft,
                  sound: v.sound ?? null,
                  soundError: v.soundError ?? null,
                }
              : null;
          },
          videoPart: async (offset: number, length = 4 << 20) => {
            const v = c.recordings.lastVideo();
            if (!v) return "";
            recBytes ??= new Uint8Array(await v.blob.arrayBuffer());
            return b64(recBytes.subarray(offset, Math.min(recBytes.length, offset + length)));
          },
        },
      },
      film: {
        start: (o: { fps?: number; shutter?: number; audio?: boolean } = {}) => {
          // (its sound taped frame by frame — PV3, audio/film-sound.ts —, unless refused)
          filmWav = null;
          return c.filmClock.start(o);
        },
        // (a frame the director captures: its sound taped by the loop's next pass; a pre-roll's — `take: false` — not)
        frame: (o: { take?: boolean } = {}) => {
          if (!c.filmClock.on) throw new Error("__bh.film.frame: no film started");
          return c.filmClock.frame(o);
        },
        converge: (n = 1) => c.filmClock.converge(n),
        /**
         * PV5 — the frame just stepped rendered to convergence (Sam, 3 Dec 2026: « on n'attend pas que chaque image soit convergée »):
         * a traced scene's live frame is one sample a pixel at the live steps, blended with the last; this renders the scene as it
         * stands at the film's time offline — `spp` samples a pixel at the quality kernel's tolerance, the renderer's own video path
         * (automation `video`) — at the canvas's size, and leaves it shown for the capture; the next `frame` lets it go. Frames drawn
         * meanwhile (the film's clock held) until done, `capS` at most. The traced scenes only: the Earth's raster has no offline path.
         * (RV3: the film clock's `still`, the Studio's too.)
         */
        still: (o: Partial<OfflineOptions> & { capS?: number } = {}) => c.filmClock.still(settings, sim.time, o),
        state: () =>
          c.filmClock.on
            ? {
                fps: c.filmClock.fps,
                frames: c.filmClock.frames,
                held: c.filmHold.n,
                completed: c.renderer.completedFrames,
                taped: sound.tape ? { frames: sound.tape.taken, calls: sound.tape.recs.length } : null,
              }
            : null,
        /** The film's sound (PV3): its tape played back offline — the engines, the wind, the game's own events; none of the beeps,
         *  voices, radio, alarms, music —, as long as the frames taped at its fps; kept as a 16-bit WAV for `audioPart`. Its length,
         *  its levels [dBFS], the calls and frames taped. */
        audio: async (o: { sampleRate?: number } = {}) => {
          const tape = sound.tape;
          const film = filmNow();
          if (!film || !tape) throw new Error("__bh.film.audio: no film with its sound taped");
          const buf = await renderTape(tape, {
            fps: film.fps,
            frames: tape.taken,
            sampleRate: o.sampleRate ?? 48000,
            mix: filmMixOf(sound.mixNow()),
            make: (ctx) => new SoundEngine({ offline: ctx }),
          });
          const chans = [0, 1].map((k) => buf.getChannelData(Math.min(k, buf.numberOfChannels - 1)));
          filmWav = wavOf(chans, buf.sampleRate);
          return {
            seconds: buf.duration,
            sampleRate: buf.sampleRate,
            bytes: filmWav.length,
            frames: tape.taken,
            calls: tape.recs.length,
            ...levelOf(chans),
          };
        },
        /** The rendered WAV's bytes from `offset`, at most `length` (base64): read by parts — a long film's is tens of MB. */
        audioPart: (offset: number, length = 4 << 20) => {
          if (!filmWav) return "";
          const part = filmWav.subarray(offset, Math.min(filmWav.length, offset + length));
          let s = "";
          for (let i = 0; i < part.length; i += 0x8000) s += String.fromCharCode(...part.subarray(i, i + 0x8000));
          return btoa(s);
        },
        /** PV6 — the frame just drawn as an HDR10 frame `width` × `height` (the film's size): the display's extended-range image at the
         *  canvas's size (renderer.exportHDR — settings.hdr "on"), the page's 2D overlays shown (the overlay, the cockpit's HUD) laid
         *  over it at SDR white, brought to the film's size, BT.2020 and PQ on 16 bits (src/hdr10.ts); kept for `hdrPost` as rgb48le.
         *  Its bytes, its brightest pixel [cd/m²], its mean. */
        hdrFrame: async (width: number, height: number) => {
          const cv = document.getElementById("view") as HTMLCanvasElement;
          const img = await renderer.exportHDR(settings, cv.width, cv.height);
          // (the 2D canvases the film shows over the image: #overlay, the cockpit's HUD — at the image's size)
          let ui: Uint8ClampedArray | null = null;
          const over = [...document.querySelectorAll<HTMLCanvasElement>("canvas#overlay, canvas.fl-hud")].filter(
            (e) => e.width > 0 && e.height > 0 && getComputedStyle(e).visibility !== "hidden" && getComputedStyle(e).display !== "none",
          );
          if (over.length || filmUi) {
            const oc = new OffscreenCanvas(img.width, img.height);
            const ctx = oc.getContext("2d")!;
            for (const e of over) {
              const r = e.getBoundingClientRect();
              const k = img.width / Math.max(cv.clientWidth, 1);
              ctx.drawImage(e, r.left * k, r.top * k, r.width * k, r.height * k);
            }
            // (the DOM's interface over them — a film keeping the game's panels: the airport view's —, the whole page at the image's size)
            if (filmUi) {
              ctx.drawImage(filmUi, 0, 0, img.width, img.height);
              filmUi.close();
              filmUi = null;
            }
            ui = ctx.getImageData(0, 0, img.width, img.height).data;
          }
          const f = hdr10Frame(img.data, img.width, img.height, width, height, ui);
          // (a multiple exposure: this frame laid on the stack, the stack the frame — or, "over", its brightest pixels added, the stack
          // laid on this frame)
          if (filmStack.on && !filmStack.over) {
            filmStack.hdr = lighten(filmStack.hdr, f.data, () => f.data.slice());
            f.data.set(filmStack.hdr);
          } else if (filmStack.on) {
            // (0: `over` of the film's own peak — hdrPeak × SDR white: the Sun's disc sits there; at 1 000 cd/m² fixed, a peak of 812
            // stacked nothing, the HDR10 final without its analemma, sky-final)
            const nits = filmStack.overNits || filmStack.over * Math.max(1, settings.hdrPeak) * SDR_WHITE_NITS;
            const min = Math.round(pqEncode(nits) * 65535);
            filmStack.hdr = lighten(filmStack.hdr, f.data, () => new Uint16Array(f.data.length), min, 3);
            lighten(f.data, filmStack.hdr, () => f.data);
          }
          filmHdr = new Uint8Array(f.data.buffer, f.data.byteOffset, f.data.byteLength);
          return {
            bytes: filmHdr.length,
            width: f.width,
            height: f.height,
            source: [img.width, img.height],
            maxNits: f.maxNits,
            meanNits: f.meanNits,
          };
        },
        /** The page's interface alone for the next `hdrFrame` (a PNG with its alpha, base64 — the director's capture with the image and
         *  the 2D canvases hidden, VIDEOS-PROMO §10): laid over it at SDR white; null: none. Its size. */
        uiLayer: async (png: string | null) => {
          filmUi?.close();
          filmUi = null;
          if (!png) return null;
          const bytes = Uint8Array.from(atob(png), (ch) => ch.charCodeAt(0));
          filmUi = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
          return [filmUi.width, filmUi.height];
        },
        /** The radio's lines said during the film, each with its frame (the airport's — FilmTape.voices): their voices made after it
         *  (tests/e2e/lib/radio-voices.ts). */
        radio: () => ({ fps: filmNow()?.fps ?? 0, lines: sound.tape?.voices ?? [] }),
        /** The HDR10 frame's bytes posted whole to a server of the filming's own (the director's, on this machine): 12 MB at 1080p. By a
         *  worker of its own, let alone by the e2e's Earth cache: a request DevTools listens to goes through it (3.2 s a frame, 29 Dec 2026).
         *  How many. */
        hdrPost: async (url: string) => {
          if (!filmHdr) return 0;
          filmPost ??= new Worker(
            `${URL.createObjectURL(
              new Blob(["onmessage = async (e) => { await fetch(e.data[0], { method: 'POST', body: e.data[1] }); postMessage(1); }"], {
                type: "text/javascript",
              }),
            )}#film-post`,
            { name: "film-post" },
          );
          const w = filmPost;
          const bytes = filmHdr.slice();
          await new Promise<void>((ok, no) => {
            w.onmessage = () => ok();
            w.onerror = (e) => no(new Error(`hdrPost: ${e.message}`));
            w.postMessage([url, bytes], [bytes.buffer]);
          });
          return bytes.length;
        },
        /** (PV5) The film's multiple exposure: "on" each frame from now laid on the stack (the brightest of each pixel kept) and the stack
         *  shown — over the view, in the HDR10 frame —; "over" only each frame's pixels at `over` of white or above (all three values;
         *  the HDR10 frame's at `overNits` cd/m², else at `over` of its peak) laid on the stack, the stack laid on each frame filmed (the analemma's Suns
         *  over each day's image); "off" the view itself again (the stack kept for an "on" after); "reset" emptied. The director grows
         *  its SDR image with `stackFrame` before each capture. */
        stack: (mode: "on" | "over" | "off" | "reset", over = 0.97, overNits = 0) => {
          if (mode === "reset") stackClear();
          else {
            filmStack.on = mode !== "off";
            if (mode !== "off") {
              filmStack.over = mode === "over" ? over : 0;
              filmStack.overNits = overNits;
            }
            if (filmStack.cv) filmStack.cv.style.display = filmStack.on ? "" : "none";
          }
          return { on: filmStack.on, over: filmStack.over, w: filmStack.w, h: filmStack.h };
        },
        /** (PV5) The frame just drawn laid on the stack's SDR image (as the screen shows it, tone-mapped) — "over": its brightest pixels
         *  only, the stack then laid on it —, the result drawn over the view for the capture; null: no stack on */
        stackFrame: async () => {
          if (!filmStack.on) return null;
          const img = await renderer.exportRGBA(settings, true);
          const S = filmStack.sdr && filmStack.w === img.width && filmStack.h === img.height ? filmStack.sdr : null;
          let shown: Uint8ClampedArray<ArrayBuffer>;
          if (!filmStack.over) shown = filmStack.sdr = lighten(S, img.data, () => new Uint8ClampedArray(img.data));
          else {
            // (only the stacked pixels shown over the view, the rest clear: the view under them at its own resolution — the exported
            // image is the scene's, half the canvas's at a raster ×0.5)
            filmStack.sdr = lighten(S, img.data, () => new Uint8ClampedArray(img.data.length), Math.round(filmStack.over * 255));
            shown = new Uint8ClampedArray(filmStack.sdr);
            for (let i = 0; i < shown.length; i += 4) shown[i + 3] = shown[i]! | shown[i + 1]! | shown[i + 2]! ? 255 : 0;
          }
          filmStack.w = img.width;
          filmStack.h = img.height;
          const view = document.getElementById("view") as HTMLCanvasElement;
          if (!filmStack.cv) {
            const cv = document.createElement("canvas");
            cv.id = "film-stack";
            const r = view.getBoundingClientRect();
            Object.assign(cv.style, {
              position: "fixed",
              left: `${r.left}px`,
              top: `${r.top}px`,
              width: `${r.width}px`,
              height: `${r.height}px`,
              zIndex: "5",
              pointerEvents: "none",
            });
            document.body.appendChild(cv);
            filmStack.cv = cv;
          }
          const cv = filmStack.cv;
          if (cv.width !== filmStack.w || cv.height !== filmStack.h) {
            cv.width = filmStack.w;
            cv.height = filmStack.h;
          }
          const px = shown;
          if (!filmStack.over) for (let i = 3; i < px.length; i += 4) px[i] = 255;
          cv.getContext("2d")!.putImageData(new ImageData(px, filmStack.w, filmStack.h), 0, 0);
          return [filmStack.w, filmStack.h];
        },
        /** The free camera set at a place as a cut, each frame if wanted (the director's orbits and framings — PV1, PV2): latitude,
         *  longitude [°, WGS84], height over the ellipsoid [m], heading and pitch [°], field [°], roll [°]; `body` (PV5) another of ours —
         *  its own axes, `hM` over its figure */
        eye: (lat: number, lon: number, hM: number, heading: number, pitch: number, fov?: number, roll = 0, body = "earth") =>
          c.filmEye(lat, lon, hM, heading, pitch, fov, roll, body),
        /** (PV5, the ISS's docking) the station's port camera — the mount `station` — moved over the docking: `h` metres over the port
         *  on the station's zenith side, `ahead` metres out along its axis, straight down at the Earth, the axis across the picture
         *  (controls.ts stationOver); null or 0: back along the port's axis */
        stationOver: (h: number | null, ahead = 2) => {
          c.camera.stationOver = h ? { h, ahead } : null;
          return true;
        },
        /** A film's subject (PV4: the director's shots about any craft): `self` the pilot's, `wing:<k>`, `cbt:<id>`, `msl:<id>`,
         *  `trf:`/`ais:` …, or `msl:last` the newest missile in flight, `cbt:first` the fight's first aircraft alive — its id, place,
         *  velocity [m/s], axes (ECEF metres), length [m]; null: none such now */
        subject: (id: string) => {
          if (id === "self") {
            const o = c.camera.netOwn();
            return o ? { id, p: [...o.p], v: [...o.v], fwd: [...o.fwd], up: [...o.up], len: 16 } : null;
          }
          // (a carrier at sea — `cv:<i>`, the i-th spawned —: its middle at the waterline, its bow, its deck's normal)
          if (id.startsWith("cv:")) {
            const k = c.camera.carrierNow()[Number(id.slice(3))];
            if (!k) return null;
            const len = k.sp.kind === "ford" ? 333 : k.sp.kind === "cdg" ? 261 : k.sp.kind === "kiev" ? 273 : 210;
            return { id, p: [...k.P.p], v: [...k.P.v], fwd: [...k.P.bow], up: [...k.P.up], len };
          }
          const m = c.filmSubjects();
          let key = id;
          if (id === "msl:last" || id === "bmb:last") {
            const pre = id.slice(0, 4);
            const ids = [...m.keys()].filter((k) => k.startsWith(pre)).sort((a, b) => Number(a.slice(4)) - Number(b.slice(4)));
            key = ids.at(-1) ?? "";
          } else if (id === "cbt:first") {
            const W = c.camera.combat?.status === "run" ? c.camera.combat.world : null;
            const q = W?.targets.find((x) => x.alive && x.peer === undefined && (x.kind === "fighter" || x.kind === "drone"));
            key = q ? `cbt:${q.id}` : "";
          }
          const s = m.get(key);
          return s ? { id: key, p: [...s.p], v: [...s.v], fwd: [...s.fwd], up: [...s.up], len: s.len } : null;
        },
        /** The lens's focus on a distance [m] (the depth of field on, its aperture `aperture` × 3 % of the height); 0: autofocus */
        focus: (m: number, aperture?: number) => {
          c.settings.dof = true;
          c.settings.dofFocus = m > 0 ? m / M_METRES : 0;
          if (aperture !== undefined) c.settings.dofAperture = aperture;
          return true;
        },
        /** A tripod for the free camera's tower view (its subject the craft filmed): set down at a place, `h` metres over its ground —
         *  WGS84, the relief there —, kept there (PLAN-VIDEOS-PROMO PV1: a ground camera the craft passes) */
        tripod: (lat: number, lon: number, h = 1.7) => {
          const vc = camera.viewController();
          const g = groundRelief("earth", bodyFixedOf("earth", lat, lon, 0));
          vc.subject.tower = { body: "earth", q: bodyFixedOf("earth", lat, lon, g + h), ground: { lat, lon, h } };
          vc.subject.towerFixed = true;
          return true;
        },
        stop: () => {
          if (!c.filmClock.stop()) return false;
          filmWav = null;
          filmHdr = null;
          filmStack.on = false;
          stackClear();
          filmUi?.close();
          filmUi = null;
          return true;
        },
      },
      setTime: (t: number) => sim.setTime(t),
      /** the simulation (sim.ts): its clocks, its step */
      sim,
      /** the embedded Linux On-Board Computer (docs/PLAN-LINUX-OBC.md): lazy-booted Alpine / Debian aarch64 in Web Worker */
      obc: {
        status: () => obc.status(),
        boot: () => obc.boot(),
        stop: () => obc.stop(),
        reboot: () => obc.reboot(),
        suspend: () => obc.suspend(),
        resume: () => obc.resume(),
        resetDataDisk: () => obc.resetDataDisk(),
        getConfig: () => obc.getConfig(),
        setConfig: (patch: Parameters<typeof obc.setConfig>[0]) => obc.setConfig(patch),
        switchDistro: (distro: "alpine" | "debian") => obc.switchDistro(distro),
        exec: (command: string, timeoutMs?: number) => obc.exec(command, timeoutMs),
        write: (input: string, by?: "pilot" | "terminal") => obc.write(input, by),
        readScreen: () => obc.readScreen(),
        telemetry: () => obc.telemetry(),
        openConsole: () => obc.openConsole(),
        closeConsole: () => obc.closeConsole(),
        toggleConsole: () => obc.toggleConsole(),
        runScript: (name: string) => obc.runScript(name, "pilot"),
        installToolchain: (profile: Parameters<typeof obc.installToolchain>[0]) => obc.installToolchain(profile),
        setWispUrl: (url: string) => obc.setWispUrl(url),
        testWisp: (url?: string) => obc.testWisp(url),
        listFiles: (dir?: string) => obc.listFiles(dir),
        readGuestFile: (path: string) => obc.readGuestFile(path),
        writeGuestFile: (path: string, content: string) => obc.writeGuestFile(path, content),
        captureFbDataUrl: () => obc.captureFbDataUrl(),
        scripts: () => obc.scripts(),
        resize: (cols: number, rows: number) => obc.resize(cols, rows),
        kernelStats: () => obc.kernelStats(),
        syncDisk: () => obc.syncDisk(),
        diskInfo: () => obc.diskInfo(),
        probeGuest: () => obc.probeGuest(),
        killProcess: (pid: number, signal?: "TERM" | "KILL") => obc.killProcess(pid, signal),
        routeToCockpit: (target: Parameters<typeof obc.routeToCockpit>[0] = "craft") => obc.routeToCockpit(target),
        /** a key of a cockpit's display on its computer page: "boot", the flown craft's console "tui", its picture "fb" */
        cockpitKey: (what: "boot" | "tui" | "fb") => obc.cockpitKey(what),
        /** the flown craft as the guest reads it (/obc/craft.json): its programs, its orders */
        craft: () => obc.craft(),
        /** an order of the flown craft, as a program of the guest gives it */
        order: (id: string, value?: number) => obc.order(id, value),
        screenCapture: () => obc.screenCapture(),
        releaseScreenCapture: () => obc.releaseScreenCapture(),
        getLogs: () => obc.getLogs(),
        clearLogs: () => obc.clearLogs(),
        getProfile: () => obc.getProfile(),
        listTabs: () => obc.listTabs(),
        activeTabId: () => obc.activeTabId(),
        openTab: (opts?: Parameters<typeof obc.openTab>[0]) => obc.openTab(opts, "pilot"),
        switchTab: (id: string) => obc.switchTab(id),
        closeTab: (id: string) => obc.closeTab(id),
        writeTab: (id: string, input: string, by?: "pilot" | "terminal") => obc.writeTab(id, input, by),
        resizeTab: (id: string, cols: number, rows: number) => obc.resizeTab(id, cols, rows),
        warmupState: () => obc.getWarmupState(),
        hostCommands: () => obc.getHostCommandNames(),
      },
    },
  });
}

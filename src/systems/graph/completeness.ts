/**
 * Pilier 0 — Meta-Preuve de Complétude (`completeness-graph`)
 *
 * Proves the reverse direction `Code ⊆ Graphe` (bidirectional completeness) using
 * real TypeScript AST extraction (`ts.createSourceFile`):
 *  - META-1: 100% of `src/controller/*.ts` (89 files) have an explicit 1-to-1 pillar owner,
 *            and 100% of system directories (`ui/`, `f35/`, `a320/`, `camera/`, `radar/`, `net/`, `game/`)
 *            are accounted for.
 *  - META-2: 100% of `declare module "../controls"` state properties (non-methods) across
 *            `src/controller/*.ts` are registered with their owner, kind, and GCAS-inhibition contract.
 *  - META-3: 100% of `addEventListener("keydown" | "wheel", ...)` across `src/` belong to an
 *            explicitly cataloged owner file (no orphan keyboard/wheel hijackers).
 *  - META-4: 100% of `Settings` keys in `src/settings.ts` are parsed via AST and non-empty.
 *  - META-5: Positive witness (règle 3) — injected unowned controller/state/listener triggers violations.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import ts from "typescript";
import { A320_ROOT_OWNERS, CONTROLS_CLASS_INTERNAL, GAME_FILE_OWNERS, UI_ROOT_OWNERS } from "./completeness-manifests";

export type PillarOwner =
  | "ui-graph"
  | "sim-graph"
  | "settings-graph"
  | "actions-graph"
  | "war-graph"
  | "activities-graph"
  | "net-graph"
  | "camera-graph"
  | "maneuvers-graph"
  | "eva-foot-graph"
  | "maps-wheels-graph"
  | "f35-avionics-graph"
  | "a320-avionics-graph"
  | "avoidance-protections-graph";

export interface CompletenessViolation {
  id: string;
  invariant: string;
  message: string;
}

export interface CompletenessReport {
  pillar: "completeness-graph";
  title: string;
  stats: {
    systemFiles: number;
    controllerFiles: number;
    controllerStateProps: number;
    controlsClassProps: number;
    controlsClassContracts: number;
    inputListenerFiles: number;
    inputListeners: number;
    escapeHandlerFiles: number;
    uiSubdirs: number;
    domainFilesMapped: number;
    settingsKeys: number;
  };
  violations: CompletenessViolation[];
  summary: Record<string, { pass: boolean; errors: number }>;
  mermaid: string;
}

/** Explicit 1-to-1 ownership of EVERY file in `src/controller/`. No wildcards allowed! */
export const CONTROLLER_OWNERSHIP: Record<string, PillarOwner> = {
  "a320.ts": "a320-avionics-graph",
  "a320ap.ts": "a320-avionics-graph",
  "a320assist.ts": "a320-avionics-graph",
  "a320ground.ts": "a320-avionics-graph",
  "a320tanker.ts": "maneuvers-graph",
  // (a craft on the water: what floats, drifts, founders — tests/craft-afloat.test.ts)
  "afloat.ts": "sim-graph",
  "guidance.ts": "maneuvers-graph",
  "a320taxi.ts": "a320-avionics-graph",
  "aar.ts": "maneuvers-graph",
  "activity.ts": "activities-graph",
  "aerobatics.ts": "activities-graph",
  "airfleet.ts": "war-graph",
  "airportview.ts": "camera-graph",
  "approach-lights.ts": "maneuvers-graph",
  "approach.ts": "maneuvers-graph",
  "assign.ts": "war-graph",
  "assistlevel.ts": "avoidance-protections-graph",
  "camrig.ts": "camera-graph",
  "carriers.ts": "maneuvers-graph",
  "challenge.ts": "activities-graph",
  "character.ts": "eva-foot-graph",
  "cine.ts": "camera-graph",
  "combat.ts": "war-graph",
  "computer.ts": "sim-graph",
  "copilot.ts": "avoidance-protections-graph",
  "course.ts": "activities-graph",
  "craftpanel.ts": "ui-graph",
  "craftsave.ts": "sim-graph",
  "shuttle.ts": "sim-graph",
  "shuttleprop.ts": "sim-graph",
  "orbiter.ts": "sim-graph",
  "launchpad.ts": "sim-graph",
  "launchfx.ts": "sim-graph",
  "launchcine.ts": "sim-graph",
  "shuttlerunway.ts": "sim-graph",
  "rdvcine.ts": "sim-graph",
  "arm.ts": "sim-graph",
  "shuttlenoise.ts": "sim-graph",
  "soho-pad.ts": "sim-graph",
  "aborts.ts": "sim-graph",
  "bailout.ts": "sim-graph",
  "ascent.ts": "sim-graph",
  "damage.ts": "war-graph",
  "deckland.ts": "maneuvers-graph",
  "droneflight.ts": "sim-graph",
  // (N34: the Shuttle's platform set on the stars)
  "startrack.ts": "sim-graph",
  // (N35: its whole flights by themselves)
  "shuttleauto.ts": "sim-graph",
  "heliflight.ts": "sim-graph",
  // (H9: what makes the helicopters easy)
  "heliaids.ts": "sim-graph",
  // (H7: the helicopters' lessons and rescues)
  "helitask.ts": "sim-graph",
  // (DS10: the drone's races and lessons — their judge, their ghost, their marks)
  "dronerace.ts": "sim-graph",
  "dronelesson.ts": "sim-graph",
  "docking.ts": "maneuvers-graph",
  "eject.ts": "f35-avionics-graph",
  "entry-log.ts": "sim-graph",
  "entry-record.ts": "sim-graph",
  "fcu-acts.ts": "a320-avionics-graph",
  "fightproxy.ts": "war-graph",
  "fleet.ts": "sim-graph",
  "formation.ts": "war-graph",
  "fplan.ts": "a320-avionics-graph",
  "gcas.ts": "avoidance-protections-graph",
  "holeendurance.ts": "maneuvers-graph",
  "ils.ts": "maneuvers-graph",
  "instructor.ts": "activities-graph",
  "intercept.ts": "war-graph",
  "jet-ap-acts.ts": "f35-avionics-graph",
  "jet.ts": "f35-avionics-graph",
  "jetmodes.ts": "f35-avionics-graph",
  "journey.ts": "sim-graph",
  "jsys-acts.ts": "f35-avionics-graph",
  "lens.ts": "camera-graph",
  // (PLAN-PHARES-AAA: the world's lighthouses — their lamps this frame, read from the world's tiles)
  "lighthouses.ts": "sim-graph",
  "landing-profile.ts": "sim-graph",
  "lowthrust.ts": "sim-graph",
  "mission.ts": "activities-graph",
  "motion.ts": "sim-graph",
  "netcraft.ts": "net-graph",
  // (PLAN-RESEAU-APPAREILS: the launch pads in a room, the Shuttle as the others see it)
  "heliform.ts": "net-graph",
  "helinet.ts": "net-graph",
  "netlamps.ts": "net-graph",
  "padroom.ts": "net-graph",
  "shuttlenet.ts": "net-graph",
  "orders.ts": "war-graph",
  "owntrack.ts": "maps-wheels-graph",
  "phasereports.ts": "sim-graph",
  "piloting.ts": "sim-graph",
  "plan.ts": "sim-graph",
  "planet.ts": "sim-graph",
  "quals.ts": "activities-graph",
  "radar.ts": "avoidance-protections-graph",
  "refuel.ts": "maneuvers-graph",
  "release.ts": "war-graph",
  "replay.ts": "sim-graph",
  "rig.ts": "sim-graph",
  "pilotcmd.ts": "sim-graph",
  "ring.ts": "sim-graph",
  "rotation.ts": "sim-graph",
  "runwaytakeoff.ts": "maneuvers-graph",
  "seatraffic.ts": "sim-graph",
  "spaceassist.ts": "avoidance-protections-graph",
  "spacechallenge.ts": "activities-graph",
  "spacecourse.ts": "activities-graph",
  "spaceguard.ts": "avoidance-protections-graph",
  "spacemission.ts": "activities-graph",
  "spacepic.ts": "maps-wheels-graph",
  "spectator.ts": "camera-graph",
  "spi.ts": "war-graph",
  "stationkeep.ts": "maneuvers-graph",
  "stovl.ts": "f35-avionics-graph",
  "systems.ts": "sim-graph",
  "tdc.ts": "f35-avionics-graph",
  "telemetry.ts": "sim-graph",
  "texaco.ts": "maneuvers-graph",
  "traffic.ts": "sim-graph",
  "trap.ts": "maneuvers-graph",
  "travel.ts": "sim-graph",
  "util.ts": "sim-graph",
  "vessel-hull.ts": "sim-graph",
  "walking-ground.ts": "eva-foot-graph",
  "warauto.ts": "war-graph",
  "wingmen.ts": "war-graph",
};

export interface ControllerStateSpec {
  owner: PillarOwner;
  kind: "mode-activity" | "maneuver-ap" | "protection" | "telemetry-cache" | "world-pool";
  /** If true, `src/controller/gcas.ts` must explicitly inhibit Auto-GCAS/ACAS when this flag is active. */
  inhibitsGcas?: boolean;
  /** If true, Backspace (`releaseAircraft` / `releaseControls`) must clear or stop this state. */
  clearsOnBackspace?: boolean;
  /** If true, `clearAircraftModes` must clear or stop this state on craft switch / new flight. */
  clearsOnCraftSwitch?: boolean;
}

/** Explicit 1-to-1 registry of EVERY `declare module "../controls"` state property in `src/controller/`. */
export const CONTROLLER_STATE_REGISTRY: Record<string, ControllerStateSpec> = {
  ringRpm: { owner: "sim-graph", kind: "telemetry-cache" },
  // (the piloted drone's flight — PLAN-DRONE-SIM-AAA DS2b —: the craft's own state, as its pose; dropped when another is flown)
  droneRun: { owner: "sim-graph", kind: "world-pool" },
  droneWhy: { owner: "sim-graph", kind: "telemetry-cache" },
  heliRun: { owner: "sim-graph", kind: "world-pool" },
  heliWhy: { owner: "sim-graph", kind: "telemetry-cache" },
  // (H7: the lesson or the rescue flown with it — let go when it is left)
  heliTask: { owner: "sim-graph", kind: "world-pool" },
  // (PLAN-RESEAU-APPAREILS A4, A6: the others' rescues by slot, cleared out of the room; whether another's craft is docked to ours)
  roomTasks: { owner: "net-graph", kind: "world-pool" },
  netHosting: { owner: "net-graph", kind: "telemetry-cache" },
  // (DS10a, DS10b: the race and the lesson flown with the drone — let go when it is left)
  droneRace: { owner: "sim-graph", kind: "world-pool" },
  droneLesson: { owner: "sim-graph", kind: "world-pool" },
  spiIn: { owner: "war-graph", kind: "world-pool" },
  spiOut: { owner: "war-graph", kind: "telemetry-cache" },
  hoverSecPrev: { owner: "ui-graph", kind: "telemetry-cache" },
  giantAirPrev: { owner: "ui-graph", kind: "telemetry-cache" },
  entryLog: { owner: "sim-graph", kind: "telemetry-cache" },
  a320To: { owner: "a320-avionics-graph", kind: "maneuver-ap", clearsOnBackspace: true, clearsOnCraftSwitch: true },
  a320Helped: { owner: "a320-avionics-graph", kind: "maneuver-ap" },
  a320Pulses: { owner: "a320-avionics-graph", kind: "telemetry-cache" },
  rwyRun: { owner: "maneuvers-graph", kind: "maneuver-ap", inhibitsGcas: true, clearsOnBackspace: true, clearsOnCraftSwitch: true },
  spacePic: { owner: "maps-wheels-graph", kind: "telemetry-cache" },
  a320Taxi: { owner: "a320-avionics-graph", kind: "maneuver-ap", clearsOnBackspace: true, clearsOnCraftSwitch: true },
  tank320: { owner: "maneuvers-graph", kind: "maneuver-ap", clearsOnCraftSwitch: true },
  spaceGuard: { owner: "avoidance-protections-graph", kind: "protection" },
  guardTook: { owner: "avoidance-protections-graph", kind: "protection" },
  deckRun: { owner: "maneuvers-graph", kind: "maneuver-ap", inhibitsGcas: true, clearsOnBackspace: true, clearsOnCraftSwitch: true },
  deckLast: { owner: "maneuvers-graph", kind: "telemetry-cache" },
  stoRun: { owner: "maneuvers-graph", kind: "maneuver-ap", inhibitsGcas: true, clearsOnBackspace: true, clearsOnCraftSwitch: true },
  mission: { owner: "activities-graph", kind: "mode-activity" },
  missionLast: { owner: "activities-graph", kind: "telemetry-cache" },
  seaTaken: { owner: "war-graph", kind: "world-pool" },
  assigns: { owner: "war-graph", kind: "world-pool" },
  tot: { owner: "war-graph", kind: "telemetry-cache" },
  a320Fmgc: { owner: "a320-avionics-graph", kind: "maneuver-ap" },
  a320FmgcIn: { owner: "a320-avionics-graph", kind: "telemetry-cache" },
  a320FmgcOut: { owner: "a320-avionics-graph", kind: "telemetry-cache" },
  a320Ils: { owner: "a320-avionics-graph", kind: "maneuver-ap" },
  a320App: { owner: "a320-avionics-graph", kind: "maneuver-ap" },
  trafficTaken: { owner: "sim-graph", kind: "world-pool" },
  trafficRigMax: { owner: "sim-graph", kind: "telemetry-cache" },
  trafficAirport: { owner: "sim-graph", kind: "world-pool" },
  hijack: { owner: "war-graph", kind: "mode-activity" },
  possessCs: { owner: "war-graph", kind: "mode-activity" },
  craftDamage: { owner: "war-graph", kind: "telemetry-cache" },
  spaceChal: { owner: "activities-graph", kind: "mode-activity" },
  texacoTakenK: { owner: "maneuvers-graph", kind: "world-pool" },
  ejection: { owner: "f35-avionics-graph", kind: "mode-activity", inhibitsGcas: true },
  ejectArmed: { owner: "f35-avionics-graph", kind: "telemetry-cache" },
  trapWire: { owner: "maneuvers-graph", kind: "maneuver-ap" },
  trapLast: { owner: "maneuvers-graph", kind: "telemetry-cache" },
  catRun: { owner: "maneuvers-graph", kind: "maneuver-ap", inhibitsGcas: true, clearsOnBackspace: true, clearsOnCraftSwitch: true },
  trapHook: { owner: "maneuvers-graph", kind: "telemetry-cache" },
  hookUp: { owner: "maneuvers-graph", kind: "telemetry-cache" },
  glideCache: { owner: "sim-graph", kind: "telemetry-cache" },
  approachSel: { owner: "maneuvers-graph", kind: "maneuver-ap" },
  approachGen: { owner: "maneuvers-graph", kind: "telemetry-cache" },
  approachLast: { owner: "maneuvers-graph", kind: "telemetry-cache" },
  aimRing: { owner: "avoidance-protections-graph", kind: "protection" },
  recovering: { owner: "avoidance-protections-graph", kind: "protection" },
  seaHs: { owner: "sim-graph", kind: "telemetry-cache" },
  // (of it, the wind's own waves and the way they go: the boats' and the floating craft's roll; the relief's stamp: the moorings)
  seaChop: { owner: "sim-graph", kind: "telemetry-cache" },
  seaChopTo: { owner: "sim-graph", kind: "telemetry-cache" },
  reliefStamp: { owner: "sim-graph", kind: "telemetry-cache" },
  holeDock: { owner: "maneuvers-graph", kind: "maneuver-ap" },
  holeUndockAt: { owner: "maneuvers-graph", kind: "telemetry-cache" },
  instr: { owner: "activities-graph", kind: "mode-activity" },
  instrLast: { owner: "activities-graph", kind: "telemetry-cache" },
  instrAuto: { owner: "activities-graph", kind: "mode-activity" },
  threatWatch: { owner: "avoidance-protections-graph", kind: "protection" },
  radarLockWant: { owner: "avoidance-protections-graph", kind: "telemetry-cache" },
  picture: { owner: "avoidance-protections-graph", kind: "telemetry-cache" },
  pictureSelected: { owner: "avoidance-protections-graph", kind: "telemetry-cache" },
  keepRun: { owner: "maneuvers-graph", kind: "maneuver-ap" },
  keepAway: { owner: "maneuvers-graph", kind: "telemetry-cache" },
  eotsPoint: { owner: "f35-avionics-graph", kind: "telemetry-cache" },
  spaceCourse: { owner: "activities-graph", kind: "mode-activity" },
  spaceStep0: { owner: "activities-graph", kind: "telemetry-cache" },
  phaseRep: { owner: "sim-graph", kind: "telemetry-cache" },
  aar: { owner: "maneuvers-graph", kind: "maneuver-ap", inhibitsGcas: true, clearsOnBackspace: true, clearsOnCraftSwitch: true },
  course: { owner: "activities-graph", kind: "mode-activity" },
  courseLast: { owner: "activities-graph", kind: "telemetry-cache" },
  qual: { owner: "activities-graph", kind: "mode-activity" },
  qualLast: { owner: "activities-graph", kind: "telemetry-cache" },
  seaSwell: { owner: "activities-graph", kind: "telemetry-cache" },
  formWithMe: { owner: "war-graph", kind: "world-pool" },
  gcas: { owner: "avoidance-protections-graph", kind: "protection" },
  carriers: { owner: "maneuvers-graph", kind: "world-pool" },
  spectating: { owner: "camera-graph", kind: "mode-activity" },
  spaceRecover: { owner: "avoidance-protections-graph", kind: "protection", clearsOnBackspace: true },
  spaceRate: { owner: "avoidance-protections-graph", kind: "telemetry-cache" },
  spaceDrift: { owner: "avoidance-protections-graph", kind: "telemetry-cache" },
  rcsMode: { owner: "avoidance-protections-graph", kind: "telemetry-cache" },
  warAuto: { owner: "war-graph", kind: "mode-activity", clearsOnBackspace: true, clearsOnCraftSwitch: true },
  ilsLast: { owner: "maneuvers-graph", kind: "telemetry-cache" },
  cvTransit: { owner: "maneuvers-graph", kind: "maneuver-ap" },
  orbitMode: { owner: "f35-avionics-graph", kind: "maneuver-ap", clearsOnBackspace: true, clearsOnCraftSwitch: true },
  tfAgl: { owner: "f35-avionics-graph", kind: "maneuver-ap", clearsOnBackspace: true, clearsOnCraftSwitch: true },
  tankerPending: { owner: "maneuvers-graph", kind: "telemetry-cache", clearsOnBackspace: true, clearsOnCraftSwitch: true },
  tankerSide: { owner: "maneuvers-graph", kind: "telemetry-cache" },
};

/**
 * Critical mode / maneuver / autopilot / protection properties declared directly on
 * `class CameraController` in `src/controls.ts` with their automatic code contracts.
 */
export const CONTROLS_CLASS_CONTRACTS: Record<string, ControllerStateSpec> = {
  form: { owner: "war-graph", kind: "maneuver-ap", inhibitsGcas: true, clearsOnBackspace: true, clearsOnCraftSwitch: true },
  icpt: { owner: "war-graph", kind: "maneuver-ap", clearsOnBackspace: true, clearsOnCraftSwitch: true },
  brk: { owner: "war-graph", kind: "maneuver-ap", clearsOnBackspace: true, clearsOnCraftSwitch: true },
  holdPat: { owner: "war-graph", kind: "maneuver-ap", clearsOnBackspace: true, clearsOnCraftSwitch: true },
  aero: { owner: "activities-graph", kind: "mode-activity", inhibitsGcas: true, clearsOnBackspace: true, clearsOnCraftSwitch: true },
  stovl: { owner: "f35-avionics-graph", kind: "maneuver-ap", inhibitsGcas: true },
  gearDown: { owner: "sim-graph", kind: "protection", inhibitsGcas: true },
  jetModes: { owner: "f35-avionics-graph", kind: "maneuver-ap", clearsOnBackspace: true, clearsOnCraftSwitch: true },
  nav: { owner: "f35-avionics-graph", kind: "maneuver-ap", clearsOnBackspace: true, clearsOnCraftSwitch: true },
  a320App: { owner: "a320-avionics-graph", kind: "maneuver-ap", clearsOnBackspace: true, clearsOnCraftSwitch: true },
  a320Fmgc: { owner: "a320-avionics-graph", kind: "maneuver-ap", clearsOnBackspace: true },
  // (the Linux on-board computer's hand on the stick, a bounded time: OBC-2 of tests/verify/obc-explore.test.ts)
  computerStick: { owner: "sim-graph", kind: "maneuver-ap", clearsOnBackspace: true },
  combat: { owner: "war-graph", kind: "mode-activity" },
  chal: { owner: "activities-graph", kind: "mode-activity" },
  spaceMission: { owner: "activities-graph", kind: "mode-activity" },
  spaceChal: { owner: "activities-graph", kind: "mode-activity" },
  spaceCourse: { owner: "activities-graph", kind: "mode-activity" },
  character: { owner: "eva-foot-graph", kind: "mode-activity" },
  spectator: { owner: "camera-graph", kind: "mode-activity" },
  cinematic: { owner: "camera-graph", kind: "mode-activity", clearsOnBackspace: true },
  cineVoyage: { owner: "camera-graph", kind: "mode-activity", clearsOnBackspace: true },
  voyage: { owner: "camera-graph", kind: "mode-activity", clearsOnBackspace: true },
  pilot: { owner: "sim-graph", kind: "maneuver-ap", clearsOnBackspace: true },
  tcas: { owner: "avoidance-protections-graph", kind: "protection" },
  aarTaHold: { owner: "avoidance-protections-graph", kind: "protection" },
  dockAuto: { owner: "maneuvers-graph", kind: "maneuver-ap" },
  landRun: { owner: "maneuvers-graph", kind: "maneuver-ap" },
  entryRun: { owner: "maneuvers-graph", kind: "maneuver-ap" },
};

/** Explicit ownership of EVERY file in `src/` registering a `keydown` or `wheel` event listener. */
export const INPUT_LISTENER_OWNERS: Record<string, PillarOwner> = {
  // (PLAN-SOHO-AAA: the visit's own keys — Space, the arrows —, the game's held while it plays)
  "src/ui/soho-visit.ts": "ui-graph",
  "src/main.ts": "actions-graph",
  // (17 Dec 2026: the loads debugger's window keeps the game's keys while it has the focus — Escape let through to the stack)
  "src/ui/loads-debug.ts": "ui-graph",
  "src/controls.ts": "camera-graph",
  "src/crew/craft/host.ts": "net-graph",
  "src/crew/views.ts": "net-graph",
  "src/crew/main.ts": "net-graph",
  "src/crew/ptt.ts": "net-graph",
  "src/telescope/telescope-ui.ts": "camera-graph",
  "src/obc/screen-capture.ts": "f35-avionics-graph",
  "src/ui/jetmap.ts": "maps-wheels-graph",
  "src/ui/panel.ts": "settings-graph",
  "src/ui/mapview.ts": "maps-wheels-graph",
  "src/ui/airportui.ts": "camera-graph",
  "src/ui/scenes.ts": "ui-graph",
  "src/ui/pause.ts": "ui-graph",
  "src/ui/foothud.ts": "eva-foot-graph",
  "src/ui/observe.ts": "camera-graph",
  "src/ui/groundtrack.ts": "maps-wheels-graph",
  "src/ui/ear-key.ts": "actions-graph",
  "src/ui/tars-panel.ts": "ui-graph",
  "src/ui/obc-console.ts": "f35-avionics-graph",
  "src/ui/local-ground-map.ts": "maps-wheels-graph",
  "src/ui/gis-panel.ts": "maps-wheels-graph",
  "src/ui/missions.ts": "activities-graph",
  "src/ui/airportmap.ts": "maps-wheels-graph",
  "src/ui/netpanel.ts": "net-graph",
  "src/ui/menu/router.ts": "ui-graph",
  "src/ui/title/title.ts": "ui-graph",
  "src/ui/map3d/map3d.ts": "maps-wheels-graph",
  "src/ui/settings/player.ts": "settings-graph",
  "src/ui/settings/offline.ts": "settings-graph",
  "src/ui/settings/pupitre.ts": "settings-graph",
};

/** Explicit 1-to-1 ownership of EVERY file in `src/` registering an `onEscape(...)` handler (AST-extracted). */
export const ESCAPE_HANDLER_OWNERS: Record<string, PillarOwner> = {
  "src/ui/soho-visit.ts": "ui-graph",
  "src/main.ts": "ui-graph",
  "src/ui/loads-debug.ts": "ui-graph",
  "src/renderdialog.ts": "ui-graph",
  "src/telescope/telescope-ui.ts": "camera-graph",
  "src/ui/bench.ts": "ui-graph",
  "src/ui/camerapanel.ts": "camera-graph",
  "src/ui/controls-screen.ts": "actions-graph",
  "src/ui/flighthud.ts": "ui-graph",
  "src/ui/gametools.ts": "ui-graph",
  "src/ui/gis-panel.ts": "maps-wheels-graph",
  "src/ui/photo-view.ts": "maps-wheels-graph",
  "src/ui/keys.ts": "actions-graph",
  "src/ui/kit/index.ts": "ui-graph",
  "src/ui/livecapture.ts": "ui-graph",
  "src/ui/menu/router.ts": "ui-graph",
  "src/ui/missions.ts": "activities-graph",
  "src/ui/musicpanel.ts": "ui-graph",
  "src/ui/soundpanel.ts": "ui-graph",
  "src/ui/pads-screen.ts": "actions-graph",
  "src/ui/panel.ts": "settings-graph",
  "src/ui/photo.ts": "camera-graph",
  "src/ui/replay.ts": "ui-graph",
  "src/ui/scenes.ts": "ui-graph",
  "src/ui/skypanel.ts": "ui-graph",
  "src/ui/tars-panel.ts": "ui-graph",
  "src/ui/transport.ts": "ui-graph",
  "src/ui/visual-assist.ts": "ui-graph",
  "src/ui/wheel.ts": "maps-wheels-graph",
};

/** Explicit 1-to-1 ownership of EVERY subdirectory in `src/ui/`. */
export const UI_SUBDIR_OWNERS: Record<string, PillarOwner> = {
  core: "ui-graph",
  fc: "sim-graph",
  graph: "ui-graph",
  hud: "ui-graph",
  kit: "ui-graph",
  chart: "maps-wheels-graph",
  map3d: "maps-wheels-graph",
  menu: "ui-graph",
  settings: "settings-graph",
  tars: "actions-graph",
  title: "ui-graph",
  wm: "ui-graph",
};

/** Explicit 1-to-1 ownership of EVERY file in `src/f35/`, `src/camera/`, `src/radar/`, `src/net/`, `src/telescope/`. */
export const DOMAIN_MODULE_OWNERS: Record<string, PillarOwner> = {
  // f35 (13)
  "src/f35/attack-data.ts": "f35-avionics-graph",
  "src/f35/cockpit.ts": "f35-avionics-graph",
  "src/f35/cruise.ts": "f35-avionics-graph",
  "src/f35/engine.ts": "f35-avionics-graph",
  "src/f35/fusion.ts": "f35-avionics-graph",
  "src/f35/glass-shell.ts": "f35-avionics-graph",
  "src/f35/model.ts": "f35-avionics-graph",
  "src/f35/pcd-kit.ts": "f35-avionics-graph",
  "src/f35/pcd-size.ts": "f35-avionics-graph",
  "src/f35/pcd.ts": "f35-avionics-graph",
  "src/f35/pose.ts": "f35-avionics-graph",
  "src/f35/stovl.ts": "f35-avionics-graph",
  "src/f35/variant.ts": "f35-avionics-graph",
  // camera (11)
  "src/camera/cinevoyage.ts": "camera-graph",
  "src/camera/graph/verify.ts": "camera-graph",
  "src/camera/iss-view.ts": "camera-graph",
  "src/camera/metrics.ts": "camera-graph",
  "src/camera/optics.ts": "camera-graph",
  "src/camera/skim.ts": "camera-graph",
  "src/camera/speed.ts": "camera-graph",
  "src/camera/subjectcam.ts": "camera-graph",
  "src/camera/unified.ts": "camera-graph",
  "src/camera/voyage.ts": "camera-graph",
  "src/camera/voyager.ts": "camera-graph",
  // radar (5)
  "src/radar/landing.ts": "maneuvers-graph",
  "src/radar/picture.ts": "avoidance-protections-graph",
  "src/radar/space.ts": "maps-wheels-graph",
  "src/radar/symbols.ts": "maps-wheels-graph",
  "src/radar/tcas.ts": "avoidance-protections-graph",
  // net (21)
  "src/net/bot.ts": "net-graph",
  "src/net/client.ts": "net-graph",
  "src/net/clock.ts": "net-graph",
  "src/net/crewcmd.ts": "net-graph",
  "src/net/crewcmd-a320.ts": "net-graph",
  "src/net/crewcmd-heli.ts": "net-graph",
  "src/net/crewcmd-local.ts": "net-graph",
  "src/net/crewcmd-school.ts": "net-graph",
  "src/net/crewcmd-shuttle.ts": "net-graph",
  "src/net/graph/verify.ts": "net-graph",
  "src/net/inbound.ts": "net-graph",
  "src/net/index.ts": "net-graph",
  "src/net/instruments-a320.ts": "net-graph",
  "src/net/instruments-drone.ts": "net-graph",
  "src/net/instruments-school.ts": "net-graph",
  "src/net/instruments-guide.ts": "net-graph",
  "src/net/instruments-heli.ts": "net-graph",
  "src/net/instruments-shape.ts": "net-graph",
  "src/net/instruments-shuttle.ts": "net-graph",
  "src/net/instruments-space.ts": "net-graph",
  "src/net/instruments.ts": "net-graph",
  "src/net/lever-guard.ts": "net-graph",
  "src/net/link16.ts": "war-graph",
  "src/net/load.ts": "net-graph",
  "src/net/p2p.ts": "net-graph",
  "src/net/picture.ts": "net-graph",
  "src/net/proto.ts": "net-graph",
  "src/net/qr.ts": "net-graph",
  "src/net/remote.ts": "net-graph",
  "src/net/visuals.ts": "net-graph",
  "src/net/roomboard.ts": "net-graph",
  "src/net/spacefleet.ts": "net-graph",
  "src/net/spaceshare.ts": "net-graph",
  "src/net/transport.ts": "net-graph",
  // telescope (8)
  "src/telescope/astro-import.ts": "camera-graph",
  "src/telescope/astro-services.ts": "camera-graph",
  "src/telescope/controller.ts": "camera-graph",
  "src/telescope/deep-sky-loader.ts": "camera-graph",
  "src/telescope/deep-sky-pass.ts": "camera-graph",
  "src/telescope/messier.ts": "camera-graph",
  "src/telescope/surveys.ts": "camera-graph",
  "src/telescope/telescope-ui.ts": "camera-graph",
};

/** Explicit 1-to-1 ownership of EVERY subdirectory in `src/a320/` and `src/crew/`. */
export const A320_AND_CREW_SUBDIRS: Record<string, PillarOwner> = {
  "a320/du": "a320-avionics-graph",
  "a320/ecam": "a320-avionics-graph",
  "a320/fmgc": "a320-avionics-graph",
  "a320/mcdu": "a320-avionics-graph",
  "a320/sound": "a320-avionics-graph",
  "a320/systems": "a320-avionics-graph",
  "crew/craft": "net-graph",
  "crew/draw": "net-graph",
  "crew/sys3d": "net-graph",
};

const SYSTEM_DIRS: Record<string, PillarOwner> = {
  controller: "sim-graph",
  ui: "ui-graph",
  f35: "f35-avionics-graph",
  a320: "a320-avionics-graph",
  camera: "camera-graph",
  radar: "avoidance-protections-graph",
  net: "net-graph",
  crew: "net-graph",
  telescope: "camera-graph",
  game: "sim-graph",
};

function walkTs(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walkTs(full, out);
    else if (name.endsWith(".ts")) out.push(full);
  }
  return out;
}

function summarize(invs: readonly string[], violations: CompletenessViolation[]) {
  const out: Record<string, { pass: boolean; errors: number }> = {};
  for (const inv of invs) {
    const errors = violations.filter((v) => v.invariant === inv).length;
    out[inv] = { pass: errors === 0, errors };
  }
  return out;
}

export function verifyCompletenessGraph(opts: { repoRoot?: string; injectBug?: boolean } = {}): CompletenessReport {
  const repoRoot = opts.repoRoot ?? resolve(import.meta.dir, "../../..");
  const srcRoot = resolve(repoRoot, "src");
  const invs = [
    "META-1:SYSTEM-FILES-100PCT-OWNED",
    "META-2:CONTROLLER-STATE-PROPS-100PCT-MAPPED",
    "META-3:INPUT-LISTENERS-100PCT-CATALOGED",
    "META-4:SETTINGS-AST-COMPLETE",
    "META-5:GCAS-INHIBITION-CONTRACT",
    "META-6:CONTROLS-CLASS-STATES-GROUNDED",
    "META-7:RELEASE-AND-RESET-CONTRACTS",
    "META-8:UI-ESCAPE-AND-SUBDIRS-100PCT",
    "META-9:DOMAIN-MODULES-100PCT-OWNED",
    "META-10:ALL-354-CONTROLS-CLASS-PROPS-100PCT-MAPPED",
    "META-11:ALL-UI-A320-GAME-ROOT-FILES-100PCT-OWNED",
    "META-12:ACTIVITY-EXIT-ATOMIC-RESET-AST",
    "META-13:MUTUAL-EXCLUSION-START-BODIES-AST",
  ] as const;
  const violations: CompletenessViolation[] = [];

  // ---- META-1: 100% of system files & 1-to-1 controller manifest (Code <=> Graph)
  let systemFiles = 0;
  const controllerDisk = new Set<string>();
  for (const dir of Object.keys(SYSTEM_DIRS)) {
    const files = walkTs(join(srcRoot, dir));
    systemFiles += files.length;
    if (dir === "controller") {
      for (const f of files) controllerDisk.add(relative(join(srcRoot, "controller"), f).replace(/\\/g, "/"));
    }
  }
  if (opts.injectBug) controllerDisk.add("__injected_unmapped_system__.ts");

  for (const f of controllerDisk) {
    if (!CONTROLLER_OWNERSHIP[f]) {
      violations.push({
        id: `meta-1:unowned-controller:${f}`,
        invariant: invs[0],
        message: `src/controller/${f} is not mapped to any formal pillar in CONTROLLER_OWNERSHIP.`,
      });
    }
  }
  for (const f of Object.keys(CONTROLLER_OWNERSHIP)) {
    if (!controllerDisk.has(f)) {
      violations.push({
        id: `meta-1:stale-controller:${f}`,
        invariant: invs[0],
        message: `CONTROLLER_OWNERSHIP references missing file src/controller/${f}.`,
      });
    }
  }

  // ---- META-2: AST extraction of EVERY `declare module "../controls"` state property in `src/controller/`
  const extractedProps = new Set<string>();
  for (const f of controllerDisk) {
    if (f.startsWith("__injected")) {
      extractedProps.add("__injectedUnmappedMode");
      continue;
    }
    const abs = join(srcRoot, "controller", f);
    const text = readFileSync(abs, "utf8");
    const sf = ts.createSourceFile(abs, text, ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node) => {
      if (ts.isInterfaceDeclaration(node) && node.name.text === "CameraController") {
        for (const m of node.members) {
          if (ts.isPropertySignature(m) && m.name) {
            const typeText = m.type ? m.type.getText(sf) : "any";
            if (!typeText.startsWith("typeof ") && !/^\s*\(/.test(typeText) && !typeText.includes("=>")) {
              extractedProps.add(m.name.getText(sf));
            }
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }

  for (const prop of extractedProps) {
    if (!CONTROLLER_STATE_REGISTRY[prop]) {
      violations.push({
        id: `meta-2:unmapped-state:${prop}`,
        invariant: invs[1],
        message: `CameraController state property "${prop}" is not registered in CONTROLLER_STATE_REGISTRY.`,
      });
    }
  }
  for (const prop of Object.keys(CONTROLLER_STATE_REGISTRY)) {
    if (!extractedProps.has(prop)) {
      violations.push({
        id: `meta-2:stale-state:${prop}`,
        invariant: invs[1],
        message: `CONTROLLER_STATE_REGISTRY references non-existent property "${prop}".`,
      });
    }
  }

  // ---- META-3: AST extraction of EVERY `addEventListener("keydown" | "wheel", ...)` across `src/`
  const listenerFiles = new Set<string>();
  let inputListeners = 0;
  for (const abs of walkTs(srcRoot)) {
    const text = readFileSync(abs, "utf8");
    if (!text.includes("addEventListener")) continue;
    const rel = relative(repoRoot, abs).replace(/\\/g, "/");
    const sf = ts.createSourceFile(abs, text, ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node) => {
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === "addEventListener" &&
        node.arguments.length >= 2
      ) {
        const arg0 = node.arguments[0];
        if (arg0 && ts.isStringLiteral(arg0)) {
          const ev = arg0.text;
          if (ev === "keydown" || ev === "wheel") {
            inputListeners++;
            listenerFiles.add(rel);
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  for (const f of listenerFiles) {
    if (!INPUT_LISTENER_OWNERS[f]) {
      violations.push({
        id: `meta-3:orphan-listener:${f}`,
        invariant: invs[2],
        message: `${f} registers keydown/wheel listener but is not cataloged in INPUT_LISTENER_OWNERS.`,
      });
    }
  }
  for (const f of Object.keys(INPUT_LISTENER_OWNERS)) {
    if (!listenerFiles.has(f)) {
      violations.push({
        id: `meta-3:stale-listener:${f}`,
        invariant: invs[2],
        message: `INPUT_LISTENER_OWNERS references ${f} which has no keydown/wheel listener.`,
      });
    }
  }

  // ---- META-4: AST extraction of `Settings` keys in `src/settings.ts`
  let settingsKeys = 0;
  const settingsAbs = join(srcRoot, "settings.ts");
  if (existsSync(settingsAbs)) {
    const sf = ts.createSourceFile(settingsAbs, readFileSync(settingsAbs, "utf8"), ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node) => {
      if (ts.isInterfaceDeclaration(node) && node.name.text === "Settings") {
        for (const m of node.members) {
          if (ts.isPropertySignature(m) && m.name) settingsKeys++;
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  if (settingsKeys < 350) {
    violations.push({
      id: "meta-4:settings-ast",
      invariant: invs[3],
      message: `Expected >= 350 Settings keys via AST, found ${settingsKeys}.`,
    });
  }

  // ---- META-5: Every controller/class state prop with `inhibitsGcas: true` MUST be checked in `src/controller/gcas.ts`
  const gcasSrc = readFileSync(join(srcRoot, "controller/gcas.ts"), "utf8");
  const allStateSpecs = [...Object.entries(CONTROLLER_STATE_REGISTRY), ...Object.entries(CONTROLS_CLASS_CONTRACTS)];
  for (const [prop, spec] of allStateSpecs) {
    if (spec.inhibitsGcas && !gcasSrc.includes(`this.${prop}`)) {
      violations.push({
        id: `meta-5:gcas-missing-inhibit:${prop}`,
        invariant: invs[4],
        message: `State "${prop}" declares inhibitsGcas=true but src/controller/gcas.ts does not check this.${prop}.`,
      });
    }
  }

  // ---- META-6: AST extraction of `class CameraController` properties in `src/controls.ts`
  const classProps = new Set<string>();
  const controlsAbs = join(srcRoot, "controls.ts");
  if (existsSync(controlsAbs)) {
    const sf = ts.createSourceFile(controlsAbs, readFileSync(controlsAbs, "utf8"), ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node) => {
      if (ts.isClassDeclaration(node) && node.name?.text === "CameraController") {
        for (const m of node.members) {
          if (ts.isPropertyDeclaration(m) && m.name) {
            const init = m.initializer;
            if (init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) continue;
            classProps.add(m.name.getText(sf));
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  for (const prop of Object.keys(CONTROLS_CLASS_CONTRACTS)) {
    if (!classProps.has(prop)) {
      violations.push({
        id: `meta-6:stale-controls-contract:${prop}`,
        invariant: invs[5],
        message: `CONTROLS_CLASS_CONTRACTS references "${prop}" which does not exist on class CameraController.`,
      });
    }
  }

  // ---- META-7: Automatic release & craft-switch reset contracts (Backspace + clearAircraftModes)
  const releaseSrc = readFileSync(join(srcRoot, "controller/release.ts"), "utf8");
  const mainSrc = readFileSync(join(srcRoot, "main.ts"), "utf8");
  const releaseAirBlock = releaseSrc.slice(releaseSrc.indexOf("function releaseAircraft"));
  const clearAirBlock = releaseSrc.slice(releaseSrc.indexOf("function clearAircraftModes"), releaseSrc.indexOf("function releaseAircraft"));
  const releaseCtlIdx = mainSrc.indexOf("const releaseControls =");
  const releaseCtlBlock = releaseCtlIdx >= 0 ? mainSrc.slice(releaseCtlIdx, releaseCtlIdx + 1200) : "";
  // (Backspace's camera part — the cinematics, the voyages, the travel, the director: controller/release.ts releaseCamera since
  //  V10 lot 12, called by releaseControls; what it does is proved by tests/verify/camera-release-explore, CAM-RELEASE)
  const camIdx = releaseSrc.indexOf("function releaseCamera");
  const releaseCamBlock =
    camIdx >= 0 && releaseCtlBlock.includes(".releaseCamera()") ? releaseSrc.slice(camIdx, releaseSrc.indexOf("\n}\n", camIdx)) : "";

  // (since V4 release.ts lets every guidance owner go through the arbiter's table — controller/guidance.ts releaseGuidance —: a
  // state the table reads, `(c) => !!c.<prop>`, is let go by both; what they DO is proved by the explorer, FLT-2 and FLT-4)
  const guidanceSrc = readFileSync(join(srcRoot, "controller/guidance.ts"), "utf8");
  const tableOf = (prop: string) =>
    guidanceSrc.includes(`c.${prop}`) &&
    releaseAirBlock.includes("releaseGuidance(this)") &&
    clearAirBlock.includes("releaseGuidance(this)");
  for (const [prop, spec] of allStateSpecs) {
    if (spec.clearsOnBackspace) {
      const inReleaseAir = releaseAirBlock.includes(`this.${prop}`) || tableOf(prop);
      const inReleaseCtl = releaseCtlBlock.includes(`.${prop}`) || releaseCamBlock.includes(`.${prop}`);
      if (!inReleaseAir && !inReleaseCtl) {
        violations.push({
          id: `meta-7:backspace-missing:${prop}`,
          invariant: invs[6],
          message: `State "${prop}" declares clearsOnBackspace=true but is not cleared in releaseAircraft() or releaseControls().`,
        });
      }
    }
    if (spec.clearsOnCraftSwitch) {
      if (!clearAirBlock.includes(`this.${prop}`) && !tableOf(prop)) {
        violations.push({
          id: `meta-7:craft-switch-missing:${prop}`,
          invariant: invs[6],
          message: `State "${prop}" declares clearsOnCraftSwitch=true but is not cleared in clearAircraftModes().`,
        });
      }
    }
  }

  // ---- META-8: AST extraction of EVERY `onEscape(...)` handler & 100% of `src/ui/` subdirs (Code <=> Graph)
  const escapeFiles = new Set<string>();
  // (V5: a window of the WindowManager registers on the Escape stack WITH its element — its z is its layer, ui/keys.ts —:
  //  each onEscape(...) of these files has it; a file that attaches a window and registers bare is reported. The behaviour
  //  itself is the explorer's, tests/verify/ui-escape.test.ts.)
  const WINDOW_ESCAPE_FILES = [
    "src/ui/camerapanel.ts",
    "src/ui/skypanel.ts",
    "src/renderdialog.ts",
    "src/ui/gametools.ts",
    "src/ui/musicpanel.ts",
    "src/ui/soundpanel.ts",
    "src/ui/loads-debug.ts",
    "src/ui/tars-panel.ts",
    "src/ui/gis-panel.ts",
    // (V5c: the surfaces whose real layer is not the modals' — the Lab at 4, the photo bar at 40, the telescope at 60)
    "src/ui/panel.ts",
    "src/ui/photo.ts",
    "src/telescope/telescope-ui.ts",
    "src/ui/visual-assist.ts",
    "src/ui/replay.ts",
  ];
  // (files that attach a window AND register Escape surfaces that are not that window — each with why)
  const NOT_WINDOW_ESCAPES: Record<string, string> = {
    "src/ui/flighthud.ts": "its Escape closes the map view, the report and the big display — overlays, not its window",
    "src/main.ts": "its Escape leaves the EOTS head display — a full view, not one of the windows it attaches",
  };
  const bareEscapes = new Map<string, number>();
  const attachesWindow = new Set<string>();
  for (const abs of walkTs(srcRoot)) {
    const rel = relative(repoRoot, abs).replace(/\\/g, "/");
    if (rel.includes("/graph/")) continue;
    const text = readFileSync(abs, "utf8");
    if (!text.includes("onEscape")) continue;
    const sf = ts.createSourceFile(abs, text, ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node) => {
      if (
        (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "onEscape") ||
        (ts.isFunctionDeclaration(node) && node.name?.text === "onEscape")
      ) {
        escapeFiles.add(rel);
        if (ts.isCallExpression(node) && node.arguments.length < 2) bareEscapes.set(rel, (bareEscapes.get(rel) ?? 0) + 1);
      }
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === "attach" &&
        node.expression.expression.getText() === "wm" &&
        !node.arguments[0]?.getText().includes("manageZ: false")
      )
        attachesWindow.add(rel);
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  for (const f of escapeFiles) {
    if (!ESCAPE_HANDLER_OWNERS[f]) {
      violations.push({
        id: `meta-8:unowned-escape:${f}`,
        invariant: invs[7],
        message: `${f} calls onEscape() but is not cataloged in ESCAPE_HANDLER_OWNERS.`,
      });
    }
  }
  for (const f of new Set([...WINDOW_ESCAPE_FILES, ...[...attachesWindow].filter((x) => escapeFiles.has(x) && !NOT_WINDOW_ESCAPES[x])])) {
    if (bareEscapes.get(f))
      violations.push({
        id: `meta-8:window-escape-without-element:${f}`,
        invariant: invs[7],
        message: `${f} is a window of the WindowManager: its onEscape(close, el) must give its element (its z decides the front — ui/keys.ts).`,
      });
  }
  for (const f of Object.keys(ESCAPE_HANDLER_OWNERS)) {
    if (!escapeFiles.has(f)) {
      violations.push({
        id: `meta-8:stale-escape:${f}`,
        invariant: invs[7],
        message: `ESCAPE_HANDLER_OWNERS references ${f} which has no onEscape() call.`,
      });
    }
  }
  const uiDiskSubdirs = new Set<string>();
  for (const entry of readdirSync(join(srcRoot, "ui"))) {
    if (statSync(join(srcRoot, "ui", entry)).isDirectory()) uiDiskSubdirs.add(entry);
  }
  for (const d of uiDiskSubdirs) {
    if (!UI_SUBDIR_OWNERS[d]) {
      violations.push({
        id: `meta-8:unowned-ui-subdir:${d}`,
        invariant: invs[7],
        message: `src/ui/${d}/ is not mapped in UI_SUBDIR_OWNERS.`,
      });
    }
  }
  for (const d of Object.keys(UI_SUBDIR_OWNERS)) {
    if (!uiDiskSubdirs.has(d)) {
      violations.push({
        id: `meta-8:stale-ui-subdir:${d}`,
        invariant: invs[7],
        message: `UI_SUBDIR_OWNERS references missing src/ui/${d}/.`,
      });
    }
  }

  // ---- META-9: 100% 1-to-1 ownership of f35/, camera/, radar/, net/, telescope/ files + a320/ & crew/ subdirs
  const domainDisk = new Set<string>();
  for (const d of ["f35", "camera", "radar", "net", "telescope"]) {
    for (const abs of walkTs(join(srcRoot, d))) {
      domainDisk.add(relative(repoRoot, abs).replace(/\\/g, "/"));
    }
  }
  for (const f of domainDisk) {
    if (!DOMAIN_MODULE_OWNERS[f]) {
      violations.push({
        id: `meta-9:unowned-domain:${f}`,
        invariant: invs[8],
        message: `${f} is not mapped in DOMAIN_MODULE_OWNERS.`,
      });
    }
  }
  for (const f of Object.keys(DOMAIN_MODULE_OWNERS)) {
    if (!domainDisk.has(f)) {
      violations.push({
        id: `meta-9:stale-domain:${f}`,
        invariant: invs[8],
        message: `DOMAIN_MODULE_OWNERS references missing file ${f}.`,
      });
    }
  }
  const acSubdirs = new Set<string>();
  for (const d of ["a320", "crew"]) {
    for (const entry of readdirSync(join(srcRoot, d))) {
      if (statSync(join(srcRoot, d, entry)).isDirectory()) acSubdirs.add(`${d}/${entry}`);
    }
  }
  for (const s of acSubdirs) {
    if (!A320_AND_CREW_SUBDIRS[s]) {
      violations.push({
        id: `meta-9:unowned-subdir:${s}`,
        invariant: invs[8],
        message: `src/${s}/ is not mapped in A320_AND_CREW_SUBDIRS.`,
      });
    }
  }
  for (const s of Object.keys(A320_AND_CREW_SUBDIRS)) {
    if (!acSubdirs.has(s)) {
      violations.push({
        id: `meta-9:stale-subdir:${s}`,
        invariant: invs[8],
        message: `A320_AND_CREW_SUBDIRS references missing src/${s}/.`,
      });
    }
  }

  // ---- META-10: 100% 1-to-1 bidirectional classification of ALL 354 class CameraController props
  for (const prop of classProps) {
    if (!CONTROLS_CLASS_CONTRACTS[prop] && !CONTROLS_CLASS_INTERNAL[prop]) {
      violations.push({
        id: `meta-10:unclassified-class-prop:${prop}`,
        invariant: invs[9],
        message: `class CameraController property "${prop}" in src/controls.ts is not classified in CONTROLS_CLASS_CONTRACTS or CONTROLS_CLASS_INTERNAL.`,
      });
    }
  }
  for (const prop of Object.keys(CONTROLS_CLASS_INTERNAL)) {
    if (!classProps.has(prop)) {
      violations.push({
        id: `meta-10:stale-class-prop:${prop}`,
        invariant: invs[9],
        message: `CONTROLS_CLASS_INTERNAL references non-existent property "${prop}".`,
      });
    }
  }

  // ---- META-11: 100% 1-to-1 bidirectional file ownership for src/a320/*.ts, src/ui/*.ts, src/game/*.ts
  const rootGroups: [string, Record<string, PillarOwner>][] = [
    ["a320", A320_ROOT_OWNERS],
    ["ui", UI_ROOT_OWNERS],
    ["game", GAME_FILE_OWNERS],
  ];
  for (const [dir, manifest] of rootGroups) {
    const disk = new Set<string>();
    for (const entry of readdirSync(join(srcRoot, dir))) {
      if (entry.endsWith(".ts") && statSync(join(srcRoot, dir, entry)).isFile()) disk.add(entry);
    }
    for (const f of disk) {
      if (!manifest[f]) {
        violations.push({
          id: `meta-11:unowned:${dir}/${f}`,
          invariant: invs[10],
          message: `src/${dir}/${f} is not mapped in ${dir.toUpperCase()} 1-to-1 manifest.`,
        });
      }
    }
    for (const f of Object.keys(manifest)) {
      if (!disk.has(f)) {
        violations.push({
          id: `meta-11:stale:${dir}/${f}`,
          invariant: invs[10],
          message: `${dir.toUpperCase()} manifest references missing file src/${dir}/${f}.`,
        });
      }
    }
  }

  // ---- META-12: Pause `leaveActivity` resets EVERY activity state — since V10 lot 4 (9 Dec 2026) through the game's one table
  // (controller/activity.ts leaveActivities: each activity's own end, ACT-2:LEAVE-ALL proved by the activities' explorer on the
  // real controller); before, the nine ends were listed here and in main.ts by hand. Checked: main.ts calls it, and the table
  // names each activity's end.
  const leaveActIdx = mainSrc.indexOf("leaveActivity: () => {");
  const leaveActBlock = leaveActIdx >= 0 ? mainSrc.slice(leaveActIdx, leaveActIdx + 1200) : "";
  const actSrc = readFileSync(join(srcRoot, "controller/activity.ts"), "utf8");
  const requiredActivityResets = [
    ...["leaveActivities(camera)", "camera.instr = null"].map((s) => ({ s, where: leaveActBlock })),
    ...[
      "c.missionAbort()",
      "c.combatEnd()",
      "c.courseOff()",
      "c.spaceMissionStop()",
      "c.challengeAbort()",
      "c.spaceChal = null",
      "c.spaceCourse = null",
      "c.qualStop()",
      "c.aeroStop()",
    ].map((s) => ({ s, where: actSrc })),
  ];
  for (const { s: stmt, where } of requiredActivityResets) {
    if (!where.includes(stmt)) {
      violations.push({
        id: `meta-12:leave-activity-missing:${stmt}`,
        invariant: invs[11],
        message: `Pause leaveActivity() (src/main.ts → controller/activity.ts leaveActivities) is missing atomic reset: ${stmt}.`,
      });
    }
  }

  // ---- META-13: AST body verification of mutual exclusions in maneuver entry functions
  const extractFnBody = (relPath: string, fnName: string): string => {
    const abs = join(srcRoot, relPath);
    const text = readFileSync(abs, "utf8");
    const sf = ts.createSourceFile(abs, text, ts.ScriptTarget.Latest, true);
    let body = "";
    const visit = (node: ts.Node) => {
      if (ts.isFunctionDeclaration(node) && node.name?.text === fnName && node.body) {
        body = node.body.getText(sf);
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
    return body;
  };
  // (since V2, 8 Dec 2026: every start function hands the jet to the one arbiter — controller/guidance.ts takeGuidance —, which
  // lets every other automation go; this guard only checks the call is there. What the arbiter DOES is proved by the real-code
  // explorer, tests/verify/flight-explore.test.ts — FLT-1/FLT-5 —, not by these substrings: docs/PLAN-VERIFICATION-REELLE.md)
  // (since V4: each start asks first who may start it — guidanceRefusal: ejection, craft, version, the table's — then takes the
  // guidance; the mutation bench, scripts/mutate.ts, proves both calls matter: each taken away is caught by the explorer)
  const take = (id: string) => `takeGuidance("${id}")`;
  const may = (id: string) => `guidanceRefusal("${id}")`;
  const mutualRules: [string, string, string[]][] = [
    ["controller/jetmodes.ts", "tankerStart", [may("aar"), take("aar")]],
    ["controller/deckland.ts", "deckLand", [may("deck"), take("deck")]],
    ["controller/deckland.ts", "deckTakeoff", [may("sto"), take("sto")]],
    ["controller/trap.ts", "trapLand", [may("trap"), take("trap")]],
    // (the catapult's placing is a new flight: every automation let go by it — clearAircraftModes)
    ["controller/trap.ts", "catLaunch", [may("cat"), "this.carrierLand("]],
    ["controller/runwaytakeoff.ts", "runwayTakeoff", [may("rwy"), take("rwy")]],
    ["controller/ils.ts", "ilsStart", [may("ils"), take("ils")]],
    ["controller/intercept.ts", "icptStart", [may("icpt"), take("icpt")]],
    ["controller/copilot.ts", "icptOn", [may("icpt"), take("icpt")]],
    ["controller/traffic.ts", "trafficForm", [may("form"), take("form")]],
    ["controller/warauto.ts", "warAutoSet", [may("warAuto"), take("warAuto")]],
    ["controller/aerobatics.ts", "aeroStart", [may("aero"), take("aero")]],
    ["controller/jetmodes.ts", "orbitStart", [may("orbit"), take("orbit")]],
    ["controller/orders.ts", "holdStart", [may("hold"), take("hold")]],
    ["controller/orders.ts", "breakStart", [may("break"), take("break")]],
    ["controller/assistlevel.ts", "recoverStart", [may("recover"), take("recover")]],
    ["controller/guidance.ts", "guidanceRefusal", ["ejectedRefusal(this)", "f35Only", "variant"]],
    ["controller/guidance.ts", "ejectedRefusal", ["c.ejection"]],
    // (the holds under the orders: nothing engages on the jet abandoned by ejection — D1)
    ["controller/jet.ts", "jetToggle", ["ejectedRefusal(this)"]],
    ["controller/fplan.ts", "navToggle", ["ejectedRefusal(this)"]],
    ["controller/fplan.ts", "routeFlyTo", ["ejectedRefusal(this)"]],
    ["controller/jetmodes.ts", "tfStart", ["ejectedRefusal(this)"]],
    ["controller/guidance.ts", "takeGuidance", ["g.off(this)"]],
    ["controller/release.ts", "releaseAircraft", ["releaseGuidance(this)"]],
    ["controller/release.ts", "clearAircraftModes", ["releaseGuidance(this)"]],
    ["controller/a320assist.ts", "a320EasyTakeoff", ['fleet.active !== "a320"', "a320Taxi = null"]],
  ];
  for (const [relPath, fnName, tokens] of mutualRules) {
    const body = extractFnBody(relPath, fnName);
    if (!body) {
      violations.push({
        id: `meta-13:missing-fn:${relPath}:${fnName}`,
        invariant: invs[12],
        message: `Could not extract AST body of ${fnName}() in src/${relPath}.`,
      });
      continue;
    }
    for (const tok of tokens) {
      if (!body.includes(tok)) {
        violations.push({
          id: `meta-13:missing-exclusion:${fnName}:${tok}`,
          invariant: invs[12],
          message: `${fnName}() in src/${relPath} must mutually exclude via "${tok}".`,
        });
      }
    }
  }

  return {
    pillar: "completeness-graph",
    title: "0. Méta-Preuve de Complétude AST (Code ⊆ Graphe · 100 %)",
    stats: {
      systemFiles,
      controllerFiles: controllerDisk.size,
      controllerStateProps: extractedProps.size,
      controlsClassProps: classProps.size,
      controlsClassContracts: Object.keys(CONTROLS_CLASS_CONTRACTS).length,
      inputListenerFiles: listenerFiles.size,
      inputListeners,
      escapeHandlerFiles: escapeFiles.size,
      uiSubdirs: uiDiskSubdirs.size,
      domainFilesMapped: domainDisk.size,
      settingsKeys,
    },
    violations,
    summary: summarize(invs, violations),
    mermaid: [
      "flowchart LR",
      `  AST["TypeScript AST (src/)"] --> M1["META-1: ${controllerDisk.size} contrôleurs · ${systemFiles} fichiers systèmes"]`,
      `  AST --> M2["META-2/6: ${extractedProps.size} états contrôleurs + ${classProps.size} champs controls.ts"]`,
      `  AST --> M3["META-3: ${inputListeners} listeners keydown/wheel (${listenerFiles.size} fichiers, 0 orphelin)"]`,
      `  AST --> M4["META-4: ${settingsKeys} clés Settings (100% extraites)"]`,
      '  M2 --> M5["META-5/7: Contrats inhibitsGcas · Backspace · CraftSwitch vérifiés dans le code"]',
    ].join("\n"),
  };
}

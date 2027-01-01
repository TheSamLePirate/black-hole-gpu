import { frameNow } from "./frameclock";
import { t } from "./i18n";
import type { AarTaHold, TcasAdvisory } from "./radar/tcas";
import type { MlsReading } from "./game/mls";
import { JetPad, type JetPadOut } from "./input/jetpad";
import { SpacePad, type SpacePadOut } from "./input/spacepad";
import { DronePad, type DronePadGameAction, type DronePadOut } from "./input/dronepad";
import type { RadioRead } from "./input/radio";
import { Autothrottle, type JetModes, noJetModes } from "./game/jet";
import { CineBrain } from "./cine/brain";
import { Follow } from "./cine/follow";
import type { CockpitPointer } from "./cockpit/input";
import { setHomePose, type cameraFrame } from "./camera";
import type { RealInfo } from "./realweather";
import type { WeatherState } from "./weather";
import type { FlightReport } from "./game/report";
import { Weather } from "./wind";
import type { Vec3 } from "./physics";
import { timeRate } from "./clock";
import type { Settings } from "./settings";
import type { Body, Quat } from "./targeting";
import { AirFlight } from "./flightair";
import type { EntryGuidance } from "./entry";
import type { Site } from "./game/sites";
import type { V3 as KV3 } from "./fc/kepler";
import { Contrails, MAX_SEGMENTS, SEG_FLOATS } from "./contrails";
import type { KerrOrbit } from "./fc/kerr-ops";
import type { LocalState, PlanetFrame } from "./landing";
import { FlightComputer, type Want } from "./pilot";
import type { DescentCmd } from "./descent";
import { dvLocal, type ManeuverNode, type PlanPath } from "./maneuver";
import type { Mount, MountPose } from "./mounts";
import type { AssistGraph } from "./ui/hud/graph";
import { fleet, type Pose } from "./fleet";
import type { VesselId } from "./vessels";
import { type GamepadInput, sharedPad, type PadAction } from "./gamepad";
import { PadControls } from "./input/devices";
import type { KeyAction } from "./input/keymap";
import { nodeDvHome, type OurPath } from "./system/our-predict";
import type { OurMission } from "./system/our-plan";
import type { RendezvousPoint } from "./system/iss-plan";
import { lin } from "./math/vec3";

import { installRotation } from "./controller/rotation";
import { installLens } from "./controller/lens";
import { installMotion } from "./controller/motion";
import { installPiloting } from "./controller/piloting";
import { installComputer } from "./controller/computer";
import { installFleet } from "./controller/fleet";
import { installDroneFlight } from "./controller/droneflight";
import { installHeliAids } from "./controller/heliaids";
import { installHeliFlight } from "./controller/heliflight";
import { installDroneLesson } from "./controller/dronelesson";
import { installHeliNet, RoomTasks } from "./controller/helinet";
import { installHeliTask } from "./controller/helitask";
import { installDroneRace } from "./controller/dronerace";
import { installDocking, type NetDocked } from "./controller/docking";
import { installPlan } from "./controller/plan";
import { installPlanet } from "./controller/planet";
import { installRig } from "./controller/rig";
import { installLowthrust, type RunwayGeo } from "./controller/lowthrust";
import { installJourney } from "./controller/journey";
import { installTelemetry } from "./controller/telemetry";
import { PlanetCharacter } from "./controller/character";
import { installSpectator } from "./controller/spectator";
import { type AeroRun, installAerobatics } from "./controller/aerobatics";
import type { FigureId } from "./game/aerobatics";
import { GStrain } from "./game/gstrain";
import { installRadar, Radar, type RadarSource } from "./controller/radar";
import { installSpacePic } from "./controller/spacepic";
import { installTdc } from "./controller/tdc";
import { Tdc } from "./input/tdc";
import { installOwnTrack, type TrackPoint } from "./controller/owntrack";
import { TrailStore } from "./radar/picture";
import type { RadarObject } from "./game/radar";
import { type FormState, installFormation } from "./controller/formation";
import { type IcptState, installIntercept } from "./controller/intercept";
import { installOrders } from "./controller/orders";
import { installGuidance } from "./controller/guidance";
import { installRelease } from "./controller/release";
import type { TrafficFeed } from "./traffic/feed";
import { installWingmen, type RemoteWing, type WingState } from "./controller/wingmen";
import { installAirfleet } from "./controller/airfleet";
import { installAssign } from "./controller/assign";
import { installSpi } from "./controller/spi";
import { installDamage } from "./controller/damage";
import { installEject } from "./controller/eject";
import { installA320Tanker } from "./controller/a320tanker";
import { installTexaco } from "./controller/texaco";
import { installWarAuto } from "./controller/warauto";
import { installTraffic } from "./controller/traffic";
import type { Landed } from "./controller/motion";
import { installSeaTraffic } from "./controller/seatraffic";
import { installCarriers } from "./controller/carriers";
import { installDeckland } from "./controller/deckland";
import { installRunwayTakeoff } from "./controller/runwaytakeoff";
import { installTrap } from "./controller/trap";
import { installQuals } from "./controller/quals";
import type { Order } from "./game/orders";
import type { Racetrack } from "./game/racetrack";
import { installJet } from "./controller/jet";
import { installFplan, noNav, type NavState } from "./controller/fplan";
import { installChallenge, type ChalState } from "./controller/challenge";
import { installCombat, type CombatState } from "./controller/combat";
import { installMission } from "./controller/mission";
import { installIls } from "./controller/ils";
import { installApproach } from "./controller/approach";
import { installAssistLevel } from "./controller/assistlevel";
import { installPilotCmd } from "./controller/pilotcmd";
import { installSpaceAssist } from "./controller/spaceassist";
import { installStationKeep } from "./controller/stationkeep";
import { installSpaceGuard } from "./controller/spaceguard";
import { installRing } from "./controller/ring";
import { installRefuel } from "./controller/refuel";
import { installHoleEndurance } from "./controller/holeendurance";
import { installCraftPanel } from "./controller/craftpanel";
import { installPhaseReports } from "./controller/phasereports";
import { installSpaceChallenge } from "./controller/spacechallenge";
import { installSpaceMission } from "./controller/spacemission";
import { installSpaceCourse } from "./controller/spacecourse";
import { installSystems } from "./controller/systems";
import { installGcas } from "./controller/gcas";
import { installJetModes } from "./controller/jetmodes";
import { installAar } from "./controller/aar";
import { installCopilot } from "./controller/copilot";
import { installCourse } from "./controller/course";
import { installReplay } from "./controller/replay";
import { installInstructor } from "./controller/instructor";
import { installNetcraft } from "./controller/netcraft";
import { installStovl, noStovl, type StovlState } from "./controller/stovl";
import type { A320Fcs } from "./a320/fcs";
import { installA320 } from "./controller/a320";
import type { Rdv } from "./shuttle/rendezvous";
import { RdvCine } from "./controller/rdvcine";
import { ShuttleFlight } from "./shuttle/flight";
import { installShuttle } from "./controller/shuttle";
import { installArm, ShuttleArm } from "./controller/arm";
import { installStarTrack } from "./controller/startrack";
import { installShuttleAuto, type ShuttleAuto } from "./controller/shuttleauto";
import { installOrbiter, Orbiter } from "./controller/orbiter";
import { installShuttleProp, ShuttleProp } from "./controller/shuttleprop";
import { installAscent } from "./controller/ascent";
import { installLaunchpad, Pads } from "./controller/launchpad";
import { installA320Ap } from "./controller/a320ap";
import { installA320Assist } from "./controller/a320assist";
import { installA320Ground } from "./controller/a320ground";
import { installA320Taxi } from "./controller/a320taxi";
import { CamShake } from "./camshake";
import { installCine } from "./controller/cine";
import { installCamRig } from "./controller/camrig";
import { installTravel } from "./controller/travel";
import { installVoyager, type Voyage } from "./camera/voyager";
import { installCineVoyage, type CineVoyage } from "./camera/cinevoyage";
import { installSubjectCam, type Tower } from "./camera/subjectcam";
import { isTyping } from "./controller/util";
export { FLIGHT_KEYS, LANDING, TELE_MIN, finalGate, isTyping, landingProfile, wrapYaw } from "./controller/util";
export type { LandingFix } from "./controller/util";
import type { LandingFix } from "./controller/util";

export type Cinematic = "orbit" | "dive" | "journey" | null;
/** A low-thrust transfer in flight (see CameraController.transfer). */
export type LowThrust = {
  stage: "spiral" | "coast" | "circ" | "drift" | "rdv" | "wait" | "final";
  /** rendezvous: when it is due (coordinate time); which side of the body it meets it on */
  tEnd?: number;
  side?: number;
  /** the radius the current spiral goes to */
  rs: number;
  /** the current spiral climbs; how close to its radius it must stop */
  up?: boolean;
  tol?: number;
  gap?: number;
  note?: string;
  /** the warp before the transfer (given back at its end) */
  warp?: number;
} & ({ goal: "orbit"; r2: number } | { goal: "body"; body: Body; orbit: boolean; mode: "coorbital" | "cruise" });
export type PoseKeys = "anchor" | "whL" | "distance" | "inclination" | "azimuth" | "yaw" | "pitch" | "roll";

/**
 * Camera interaction. Two rotation modes (settings.rotation):
 *  - orbit: drag turns around the target body (the hole, the star, the wormhole), the wheel sets
 *    the distance to it, and the camera keeps aiming at its apparent image (lensed, light-delayed,
 *    aberrated; see targeting.ts) with a user offset (right-drag). Orbiting the star follows it
 *    along its orbit, co-moving. Selecting a body turns the view to it smoothly (quaternion slerp).
 *  - free: drag turns the camera about itself, right-drag rolls, the wheel dollies.
 * Clicking a body's image selects it; double-clicking flies the view to it and frames it.
 * Also: momentum, smooth logarithmic zoom, keyboard, and cinematic modes. Touch: a finger drags, two
 * pinch (what the wheel does in the mode) and turn the view together (a right-drag), a double tap is a
 * double click. Cinematic modes:
 *  - orbit: the observer circles the hole (azimuth drift)
 *  - dive: exact free fall from rest at infinity (E = 1, L = Q = 0) integrated in proper time,
 *          seen from the infalling ("rain") frame; ends just outside the horizon.
 *  - journey: through Interstellar's wormhole, from our side to the black hole (or back).
 * Free flight with six degrees of freedom (FLIGHT_KEYS: translations along the camera's axes and roll;
 * right-drag turns the camera about its own axes, without limit) follows straight lines: spatial
 * geodesics of the wormhole metric near it (so it can cross the throat), flat lines near the hole.
 */
/** The Ranger's docking ring: its rear hatch's centre (ship frame: x left, y up, z nose) [m]. */

/** The docking aid: the nearest free port in reach (the station's, a craft's) and the flown assembly's
 *  nearest free port against it. */
/** what a craft docks to: the station, one of the fleet's craft, another player's ("net:<slot>", R7) */
export type DockTarget = VesselId | "iss" | `net:${number}`;

/** A scripted view's eye, home frame: its place [M], its look and up (unit), its velocity [c], its vertical field [°] */
export interface ScriptedEye {
  X: Vec3;
  fwd: Vec3;
  up: Vec3;
  V: Vec3;
  fov: number;
}
export interface DockInfo {
  /** what it docks to, its name, its port (index, name); its kind (another player's: the craft he flies) */
  target: DockTarget;
  kind: VesselId | "iss";
  title: string;
  port: number;
  name: string;
  /** the flown assembly's craft whose port it is, and which */
  own: VesselId;
  ownPort: number;
  /** the rings' distance, its part along the target port's axis (> 0: outside) and across it [m] */
  range: number;
  along: number;
  lateral: number;
  /** the closing rate along the axis and the drift across it [m/s] */
  closing: number;
  lateralRate: number;
  /** the two ports' axes apart (docked: facing) [deg] */
  angle: number;
  /** the flown craft's turn against the target's [deg/s] (a capture: within 3) */
  spin: number;
  docked: boolean;
  /** the own ring's centre and axis, the target port's (home) */
  ring: Vec3;
  ownAxis: Vec3;
  c: Vec3;
  a: Vec3;
  /** the flown craft's place and axes (home) */
  X: Vec3;
  sh: [Vec3, Vec3, Vec3];
  /** the target's centre and velocity, its axes, its turn (the station's: once an orbit) */
  tgt: { X: Vec3; V: Vec3 };
  A: [Vec3, Vec3, Vec3];
  om: Vec3;
  /** the velocity against the target's point at the ring [m/s] */
  vrel: Vec3;
}

/** The runway in reach as the eye sees it (CameraController.runwayView): directions in camera
 *  coordinates, distances [m]; along (< 0 before the threshold) and across (> 0 right of the axis) [m]. */
export interface RunwayView {
  name: string;
  rwy: number;
  /** its published designation (23L) when known */
  des?: string;
  /** its length [m] (a world runway's own — PLAN-RADAR-AAA RD13 —; the sites' 4 500) */
  len?: number;
  along: number;
  across: number;
  agl: number;
  /** the height the final's profile reads: over the threshold on the autopilot's final, else agl [m] */
  hp?: number;
  corners: { d: Vec3; r: number }[];
  line: { d: Vec3; r: number }[];
  aim: { d: Vec3; r: number };
  /** Aim point along the runway, from the threshold [m]. */
  aimAlong?: number;
  gRef: number | null;
  gam: number | null;
  final: boolean;
  /** the PAPI on the final: how many of its four lights are white (4 high … 2 on the path … 0 low), null off it */
  papi: number | null;
  /** the path in the sky on the final: gates every 1.5 km down the landing profile, their corners as seen */
  gates: { d: Vec3; r: number }[][];
  /** the landing profile flown on the final (the autopilot's, or the pilot's own — hand-flown —: its
   *  steep slope and pull-up frozen as it nears), the speed over the ground [m/s], the flare in [s] */
  fix: LandingFix | null;
  manual: boolean;
  speed: number;
  /** Full ground-relative speed [m/s]; speed is its horizontal part for the profile. */
  groundSpeed?: number;
  flareIn: number | null;
  /** the surface wind there (PLAN-METEO W4: the weather's, at 10 m): where from [°], its speed and gusts
   *  [m/s], along the runway (> 0: head wind) and across it (> 0: from the right) — null: no air */
  wind: { from: number; u10: number; gust: number; head: number; cross: number } | null;
  /** the runway's guidance as the Shuttle's (game/mls.ts, PLAN-AEROPORTS A4): azimuth, elevation, coverage, distance */
  mls: MlsReading;
  /** the site, as landed (its end in service) */
  site: Site;
  /** its approach chart's fixes still ahead (game/procedures.ts, A5): where the eye sees them, their heights [m] */
  fixes: { id: string; h: number; d: Vec3; r: number }[];
  /** the airport's other runways (PLAN-APPROCHES AP7 — settings.hudAllRunways): their outlines, their ends' numbers */
  others?: { le: string; he: string; corners: { d: Vec3; r: number }[] }[];
}

/** A row of the hub's card: its name, its value — and, past its mark, how bad: "warn" (amber), "bad" (red). */
export type HubRow = [string, string] | [string, string, "warn" | "bad"];

/** The hub's card (CameraController.hubInfo): the autopilot, what it does now, its figures, its prediction. */
export interface HubInfo {
  /** the hub's own autopilot (CIRC's node: "circularize") */
  mode: string;
  title: string;
  phase: string;
  rows: HubRow[];
  /** what it predicts ("→ …"), or null */
  next: string | null;
  /** the phase's progress 0…1, or null */
  bar: number | null;
  /** the assistant's graph (ui/hud/graph.ts), or none */
  graph?: AssistGraph | null;
  /** a burn's cue for the director: its ignition [s from now, ≤ 0 lit], the Δv left and planned [m/s],
   *  lit, and done — the engine to cut */
  cue?: { tIgn: number; left: number; dv: number; burning: boolean; cut: boolean } | null;
  /** the director's lines (assisted): the countdowns and figures the phase calls for */
  say?: string[];
}

/** The future as the eye sees it (CameraController.futureView): directions in camera coordinates. */
export interface FutureView {
  pts: { d: Vec3; r: number; t: number; hid: boolean }[];
  marks: { t: number; d: Vec3; r: number; hid: boolean }[];
  impact: {
    kind: "ground" | "air" | "horizon" | "star";
    t: number;
    d: Vec3;
    r: number;
    hid: boolean;
    ground?: { kind: "ground"; t: number; d: Vec3; r: number; hid: boolean };
  } | null;
}

export class CameraController {
  cinematic: Cinematic = null;
  /** Input is ignored while disabled (e.g. during an offline render). */
  enabled = true;
  /** the player's hands off (enabled false) but the view still placed by the game each frame — a multiple
   *  exposure's frames: their tripods set, carried, aimed by the rig as the series applies them */
  placedByGame = false;
  /** the GoPro lens bends the view (Q6 I8, main.ts): the pointer's picks read through it (controller/rotation.ts canvasLook) */
  lensOn = false;
  vAz = 0; // °/s
  vInc = 0;
  vYaw = 0;
  vPitch = 0;
  targetDistance: number;
  pointers = new Map<number, { x: number; y: number }>();
  dragLook = false;
  lastMove = 0;
  pinchDist = 0;
  /** two fingers: their midpoint at the last move (null: not two) */
  pinchMid: { x: number; y: number } | null = null;
  /** a finger's last tap (a second within 320 ms nearby: a double tap), and when one was taken */
  lastTap: { x: number; y: number; t: number } | null = null;
  tapDblAt = -Infinity;
  keys = new Set<string>();
  codes = new Set<string>();
  /** the character each physical key held put in `keys` (let go with its key, whatever the keyup's character — FX-12) */
  private keyOfCode = new Map<string, string>();
  /** A video steps the scene (sim.ts): the user's keys and controller are left out. */
  scripted = false;
  /** A video in a frozen instant: the camera's cinematics go on, the scene's time does not. */
  bulletTime = false;
  diveSaved: Partial<Settings> | null = null;
  diveHold = 0;
  targetL: number;
  /** Game-style flight: pointer locked, the mouse turns the camera, the wheel sets the speed. */
  flyMode = false;
  /** Speed multiplier of free flight (wheel in fly mode). */
  flySpeed = 1;
  /** how long a key that moves the view has been held [s] — the travel's boost grows with it */
  moveHeld = 0;

  /** The keys' travel boost this frame: ×1 at a tap, growing with the time held (×3 after 2 s, ×11 after
   *  5 s, ×41 after 10 s … ×500) — a touch to place the view, a long press to cross a region. */
  travelBoost(dt: number, move: number[]): number {
    if (move[0] || move[1] || move[2]) this.moveHeld += dt;
    else this.moveHeld = 0;
    return this.boostNow();
  }
  boostNow(): number {
    return Math.min(1 + 0.4 * this.moveHeld * this.moveHeld, 500);
  }
  /** Gravity: the camera is a massive body following Kerr geodesics; the flight keys thrust. */
  gravity = false;
  /** Current flight velocity in the camera's axes (forward, right, up), in units of the distance scale per second. */
  flyVel: Vec3 = [0, 0, 0];
  /** Last free-fall prediction for the overlay (dt: coordinate time between points [M]). */
  /** (hit: the body the path runs into, when its fate is "star") */
  path: {
    pts: Vec3[];
    fate: "horizon" | "escape" | "continues" | "wormhole" | "star" | "local";
    at: number;
    dt: number;
    hit?: Body;
  } | null = null;
  /** Piloting the Ranger (on whenever the ship is): the flight computer and its last outputs. */
  readonly pilot = new FlightComputer();
  /** the checklists' steps ticked (a failure's kind "f:<kind>" or a normal list "n:<id>" → their indices): shared by
   *  the tablet's Systems page and the crew's consoles (PLAN-VAISSEAUX K6) */
  readonly sysTicks = new Map<string, Set<number>>();
  /** when the flight began [s of the scene] (the crew's mission elapsed time — PLAN-VAISSEAUX K4); NaN: not yet */
  metT0 = Number.NaN;
  piloting = false;
  /** Near the station (5 km): the nearest port and the ship's docking ring against it — for the HUD. */
  dockInfo: DockInfo | null = null;
  /** let go of the station, not yet clear of the port */
  undocking = false;
  /** the touch screen's flight controls (ui/touchflight.ts), −1…1: read with the keys (`climb`: a helicopter's lever, sprung) */
  readonly touchInput: { pitch: number; yaw: number; roll: number; climb?: number } = { pitch: 0, yaw: 0, roll: 0 };
  /** the stick as a program of the on-board computer holds it (obc/sim-adapter.ts), on that craft alone, for the time it asked */
  readonly computerStick: { vessel: VesselId | null; pitch: number; yaw: number; roll: number } = {
    vessel: null,
    pitch: 0,
    yaw: 0,
    roll: 0,
  };
  /** Pilot messages (autopilot engaged, impossible manoeuvre…) for the app to show. */
  onPilotMessage?: (text: string) => void;
  /** a click in the F-35's cockpit (ndc): on its panoramic display, a touch — true: taken (main.ts) */
  onJetTouch?: (nx: number, ny: number) => boolean;
  /** True when the pointer is over a 3D cockpit screen/control or a 3D screen owns capture: suppresses dblclick camera reset. */
  isCockpitScreenInteraction?: (nx: number, ny: number) => boolean;
  /** Pointer down/move/up routed to a 3D cockpit OBC/MCDU screen (returns true when captured so the camera does not drag). */
  onCockpitScreenPointer?: (phase: "down" | "move" | "up", nx: number, ny: number, button: number) => boolean;
  /** Mouse wheel routed to a hovered or captured 3D cockpit OBC/MCDU screen (returns true so camera FOV does not zoom). */
  onCockpitScreenWheel?: (nx: number, ny: number, dir: number) => boolean;
  /** the wheel over a radar (PLAN-RADAR-AAA P11 — main.ts: the HUD's scope, the PCD's TSD and FCR): its range a step;
   *  true: taken (the camera's field untouched). (x, y) CSS px in the canvas, (nx, ny) its NDC, `dir` the notch's sign */
  onRadarWheel?: (x: number, y: number, nx: number, ny: number, dir: number) => boolean;
  private radarWheelAcc = 0;
  /** the F-35 chosen where it is not: put it on a runway (main.ts: GameTools.lineUp) */
  onJetStart?: () => void;
  /** the flown craft entering the air (the last moment before an entry: a point to resume from) */
  onAirEntry?: () => void;
  /** the craft lost to the air (heat, load): why */
  onCraftLost?: (why: string) => void;
  /** a lost helicopter whole again: set down, put in the air, its exercise begun again (the page: its screen gone, the time on) */
  onCraftBack?: () => void;
  /** a frame of flight in the air, the craft not lost: its flight seconds and its load [g] (game/resume-point.ts: a recent
   *  point to resume from) */
  onAirborne?: (dtSec: number, g: number) => void;
  /** the flight's number: a new one at each newFlight (a scene, a placement, a load) — what belongs to a flight is kept
   *  with it (game/resume-point.ts) */
  flightGen = 0;
  /** the flight spared its damage (« Go on without damage » on the craft-lost screen — audit FX-20, Sam's choice: this flight
   *  only, the setting left as it is): its number, −1 none */
  noDamageGen = -1;
  /** the damage on now: the setting, unless this flight was spared it */
  get damageOn() {
    return this.s.damage && this.noDamageGen !== this.flightGen;
  }
  /** the flight's end — a landing's, a docking's —: its figures graded (game/report.ts), for the HUD's card */
  /** the flight graded (null: the last report let go — a new flight) */
  onFlightReport?: (r: FlightReport | null) => void;
  /** the last report's moment (performance.now): a bounce's second contact reports nothing */
  reportedAt: number | null = null;
  /** a touchdown to report, from its step (motion.ts reportLanding: graded at the next frame's start) */
  reportDue: { body: string; verdict: "landed" | "hard"; sink: number; along: number } | null = null;
  /** the flown craft in the air: its forces, skin, load (flightair.ts) */
  readonly airFlight = new AirFlight();
  /** the time warp held down in the air: said once per descent */
  airWarpSaid = false;
  /** The camera's place on the ship: moves smoothly (0.6 s) from one attach point to the next. */
  /** the outside views (mounts.ts: around, free): about the ship — yaw, pitch [deg] (0: behind it),
   *  distance [m]; free — the eye [m] and the look's yaw, pitch [deg] in the ship's frame (0: its nose) */
  outside = { yaw: 0, pitch: 12, dist: 42, eye: [18, 6, -36] as Vec3, fyaw: -25, fpitch: -5, fvel: [0, 0, 0] as Vec3 };
  /** the fly-by: where the camera stands (the local frame's axes, metres from the ship; null: to place) and
   *  its eye on the ship's axes this frame */
  flyby: { E: Vec3 | null; eye: Vec3 } = { E: null, eye: [22, 6, 40] };
  /** the ship's views locked on the target: its direction on the ship's axes (x left, y up, z nose) */
  shipAim: Vec3 | null = null;
  mountEff: MountPose | null = null;
  mountAnim: { from: MountPose; t: number } | null = null;
  lastMount = "";
  /** The pose used for the previous frame (a new attach point starts from it). */
  lastPose: MountPose | null = null;
  /**
   * The flight plan: manoeuvre nodes (absolute coordinate times), the predicted path through them
   * (refreshed from the current state), the executing node's delivered Δv and the warp to restore.
   */
  plan: { nodes: ManeuverNode[]; path: PlanPath | null; at: number; note: string; kind?: "align"; universe?: "ours" | "gargantua" } = {
    nodes: [],
    path: null,
    at: 0,
    note: "",
  };
  /** the executing burn's direction (local), fixed when it starts */
  burnDir: Vec3 | null = null;
  nodeDone = 0;
  nodeBurning = false;
  /** our universe: the executing node's Δv [P, N, R] as its burn along the orbital frame delivers it */
  burnFollow: Vec3 | null = null;
  /** the prograde hold a mission's cruise set (given back before a burn) */
  missionHold = false;
  /** the wormhole's side the ship was on (a crossing is said once) */
  shipSide: "ours" | "gargantua" | null = null;
  /** crossing the throat at the mission's warp (real time given back beyond it) */
  traversing = false;
  /** the crossing's warp still the mission's: none asked for by the pilot since (requestWarp) */
  crossingWarp = false;
  userWarp: number | null = null;
  /** Last autopilot goal and its velocity change still to make (|ΔU|), for the displays. */
  lastWant: Want | null = null;
  /** the orbit autopilot's last wanted 4-velocity (ZAMO components) and the proper time it was for */
  prevWant: { U: Vec3; tau: number; body: string } | null = null;
  /** the warp to give back once a low-thrust cruise has reached its orbit */
  warpAfter: number | null = null;
  /** rapidity spent by the flown craft's engines since its tank was filled (the propellant gauge) —
   *  each craft keeps its own (fleet.spent) */
  get spent() {
    return fleet.spent[fleet.active] ?? 0;
  }
  set spent(w: number) {
    fleet.spent[fleet.active] = w;
  }
  /** Entry universe retained while the physical cylinder projects to a mouth sphere. */
  tunnelEntry: "ours" | "gargantua" | null = null;
  wormholePath: import("./system/wormhole-predict").WormholePath | null = null;
  wormholePredictionError: string | null = null;
  wormholePathKey = "";
  wormholePathAt = 0;
  wormholePending = 0;
  predictionContext = "";
  predictionGeneration = 0;
  pathKey = "";
  pathCost = 0;
  /** the free-fall path asked of the planner's worker, not back yet */
  kerrPending = false;
  /** the flight's sub-steps allowed this frame (400 per 1/60 s) */
  subCap = 400;
  /** With gravity on: the camera stands on the star's surface. */
  landed = false;
  /** Proper time elapsed on the camera's clock while gravity is on [M]. */
  properTime = 0;
  journey: { t: number; dir: "out" | "back"; start: Pick<Settings, PoseKeys> } | null = null;
  /** Body under the mouse pointer (canvas CSS pixels), for the hover label. */
  hover: { body: Body; x: number; y: number } | null = null;
  /** Last user interaction with the camera (performance.now()), to show / fade the target marker. */
  activity = -1e9;
  /** Game controller: the sticks and triggers fly and turn like the keys; buttons go to the app. */
  readonly pad: GamepadInput = sharedPad();
  /**
   * The spectator (src/controller/spectator.ts): a second, headless controller over its own settings —
   * the camera away from the ship, anywhere —, the ship flying on as it was; null: the view is the ship's.
   */
  spectator: CameraController | null = null;
  readonly character = new PlanetCharacter(this);
  /** the spectator follows the ship (carried with it; its offset from it [m, world axes] and that offset's rate), or is free */
  spectatorFollow = true;
  specOff: [number, number, number] = [0, 0, 0];
  specVel: [number, number, number] = [0, 0, 0];
  /** the spectator gliding out of the ship: its offset from the eye's to behind the ship [m] */
  specGlide: { from: [number, number, number]; to: [number, number, number]; t: number; T: number } | null = null;
  /** a walk left for the free camera: where its view stands, as a world point at a time — the follow's offset taken
   *  from it at the next frame, once the ship's own place there is known (the ship's rig lags a walk's length) */
  specRebase: ((time: number) => [number, number, number]) | null = null;
  /** a spectator's distance to the flown ship [M] (its keys' speed scales with it too: slow by the ship) */
  nearShip = Infinity;
  /** a headless controller's pad this frame, polled by the main one (undefined: poll its own) */
  padFrame: ReturnType<GamepadInput["poll"]> | undefined = undefined;
  /** the controllers read through their profiles (PLAN-HOTAS: a HOTAS, a pad set by the player), once a
   *  frame (lens.ts); a button's keymap action handed to the app */
  readonly padControls = new PadControls();
  onPadKeyAction?: (action: KeyAction, arg?: string) => void;
  /** the absolute throttle lever's last reading, and the throttle it last set (picked up: it holds the
   *  throttle while that is still its own, takes it back passing through it) */
  leverWas: number | null = null;
  leverSet: number | null = null;
  /** the full-screen map's part of the pad, when it is open: what is left for the craft (null: the map is not open) — ui/flighthud.ts */
  mapPad: ((pad: import("./gamepad").PadState, dt: number) => import("./gamepad").PadState | null) | null = null;
  /** the toe brakes asked (the pedals' — 0…1) */
  toeBrake = 0;
  onPadAction?: (a: PadAction) => void;
  lastSide = 0;
  hoverAt = 0;
  down: { x: number; y: number; t: number } | null = null;
  /** Scene time of this update and of the previous one [M] (the star moves). */
  time = NaN;
  prevTime = NaN;
  shipTime = NaN;
  /** the time the frame being made will be drawn at, when another clock sets it (a spectator: the flown ship's,
   *  which the scene's clock follows); NaN: this controller's own, now + dt × the warp */
  frameEnd = NaN;
  /** Orbit mode: the camera's orientation relative to the aim at the target. */
  offset: Quat | null = null;
  /** yaw/pitch/roll as last written by the tracking (any other change updates the offset). */
  written = "";
  /** Smooth turn of the view to the target (offset → identity). */
  focus: { from: Quat; t: number; dur: number } | null = null;
  aimCache: { body: Body; key: string; look: Vec3; lensed: boolean } | null = null;
  /** Orbiting the star: wheel target distance, pending drag increments (°), co-moving fraction. */
  followD: number | null = null;
  followOrbit: [number, number] = [0, 0];
  leveling = false;
  /**
   * Flight to a framing position around the star or the mouth: along an arc around the body (its
   * frame: co-rotating for the star), direction n0 → n1 and distance d0 → d1 (log), eased.
   */
  flight: { body: Body; t: number; dur: number; C: Vec3; n0: Vec3; n1: Vec3; d0: number; d1: number } | null = null;

  constructor(
    public canvas: HTMLCanvasElement,
    public s: Settings,
    public onCinematicChange: (mode: Cinematic) => void,
    /** headless: a spectator's — no listeners of its own (the main controller hands it the input), not the fleet's flown craft */
    readonly headless = false,
  ) {
    this.targetDistance = s.distance;
    this.targetL = s.whL;
    if (headless) return;
    fleet.activePose = () => this.activePoseNow();
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    canvas.addEventListener("pointerdown", this.onDown);
    canvas.addEventListener("pointermove", this.onMove);
    canvas.addEventListener("pointerup", this.onUp);
    canvas.addEventListener("pointercancel", this.onUp);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    canvas.addEventListener("dblclick", this.onDblClick);
    canvas.addEventListener("pointerleave", () => {
      this.setHover(null);
      if (this.cockpit && !this.ckHeld) {
        this.cockpit.input.move(NaN, NaN);
        this.cockpit.tip(null, 0, 0);
      }
    });
    document.addEventListener("pointerlockchange", () => {
      this.flyMode = document.pointerLockElement === canvas;
      this.onCinematicChange(this.cinematic);
    });
    // fly mode: the mouse turns the camera like in a game (right = turn right, up = look up)
    document.addEventListener("mousemove", (e) => {
      if (!this.flyMode || !this.enabled) return;
      if (this.character.active) {
        this.character.orbit(e.movementX, e.movementY);
        return;
      }
      // (a spectator out: the mouse turns its view)
      const v = this.spectator ?? this;
      const k = 0.12 * Math.min(1, v.s.fov / 60);
      v.rotateView(e.movementX * k, -e.movementY * k, 0);
    });
    addEventListener("keydown", (e: KeyboardEvent) => {
      if (isTyping(e)) return;
      if (e.metaKey || e.ctrlKey) return;
      // (a key in a menu — the pause, the title —: the menu's, not the flight's, even with the game going on)
      if ((e.target as HTMLElement | null)?.closest?.("[aria-modal=true]")) return;
      this.keys.add(e.key);
      this.codes.add(e.code);
      if (e.code) this.keyOfCode.set(e.code, e.key);
    });
    addEventListener("keyup", (e: KeyboardEvent) => {
      // (the character its key put in let go with it — audit FX-12: on AZERTY `+` is ⇧ and the `=` key; ⇧ let go first,
      // the keyup carries `=`, and `+` stayed held — the zoom running on — until the window lost the focus)
      const was = this.keyOfCode.get(e.code);
      if (was !== undefined) this.keys.delete(was);
      this.keyOfCode.delete(e.code);
      this.keys.delete(e.key);
      this.codes.delete(e.code);
    });
    addEventListener("blur", () => {
      this.character.releaseInput();
      this.keys.clear();
      this.codes.clear();
      this.keyOfCode.clear();
    });
  }

  /**
   * The craft flown as a puppet (docs/PLAN-RESEAU.md R4: a spectator following another player, a kill cam): its
   * place, velocity and axes (home frame, units of c, its nose and top) given each frame instead of its flight —
   * every view on it as on one's own; `ground`: it stands on its gear (its phase "landed" — no false lift-off called).
   * Null: flown.
   */
  puppet:
    | (() => {
        X: [number, number, number];
        vel: [number, number, number];
        fwd: [number, number, number];
        up: [number, number, number];
        ground?: boolean;
      } | null)
    | null = null;

  /** The puppet is another player's craft (ui/netsession.ts: watched, ridden in): what our systems, our radar and our guards say is not
   *  about him — no alarm of ours on his flight. (An ejection's wreck, a crew's bail-out are puppets too: our own.) */
  followsOther = false;

  /** The puppet's pose this frame set as the flown craft's (through the view's mount, as placeAt does); false: none. `dt`: the frame's
   *  seconds — placed for the instant the frame is drawn, its end, this controller's clock there too as a flight's (shipClock). Placed for
   *  its start until 28 Dec 2026, the Earth had moved on along its orbit by the time it was drawn: the eye 417 m off its place at 60
   *  images/s, 1.25 km at 20 — under the sea, or far over it. */
  puppetStep(dt = 0): boolean {
    if (!this.puppet) return false;
    const before = this.shipTime;
    if (dt > 0 && this.s.animate && timeRate(this.s) > 0 && Number.isFinite(this.time))
      this.shipTime = Number.isFinite(this.frameEnd) ? this.frameEnd : this.time + timeRate(this.s) * dt;
    const P = this.puppet();
    if (!P) {
      this.shipTime = before;
      return false;
    }
    // (his craft's kind ours: the switch flyShip makes, made here — the puppet placed over it at once)
    if (this.s.vessel !== fleet.active) this.switchVessel(this.s.vessel);
    // (ours is not flown: its docking aid is not his)
    this.dockInfo = this.dockedView = null;
    // (set down nowhere of ours: where he is — the landed state the switch may have left dropped; landed as his is)
    if (this.ourLanded) this.setOurLanded(null);
    this.landed = !!P.ground;
    const S = this.shipMatrix();
    const { up, fwd: f } = P;
    const left: [number, number, number] = [up[1] * f[2] - up[2] * f[1], up[2] * f[0] - up[0] * f[2], up[0] * f[1] - up[1] * f[0]];
    const ax = [left, up, f];
    const cam = (k: number): [number, number, number] => {
      const v = [0, 1, 2].map((i) => ax[0]![i]! * S[k]![0]! + ax[1]![i]! * S[k]![1]! + ax[2]![i]! * S[k]![2]!) as [number, number, number];
      const l = Math.hypot(...v) || 1;
      return [v[0] / l, v[1] / l, v[2] / l];
    };
    setHomePose(this.s, P.X, cam(2), cam(1), P.vel);
    this.s.anchor = "wormhole";
    this.sync();
    return true;
  }

  /** Call after the distance was changed from elsewhere (GUI, preset). */
  sync() {
    this.targetDistance = this.s.distance;
    this.targetL = this.s.whL;
    this.followD = null;
    this.vAz = this.vInc = this.vYaw = this.vPitch = 0;
  }

  /** The camera orbits the wormhole (its distance is ℓ) rather than the hole. */
  get aroundWormhole() {
    return this.s.wormhole && this.s.anchor === "wormhole";
  }

  /** Orbit: turns the view back onto the target. Free: levels the horizon (roll → 0). */
  resetView() {
    this.vYaw = this.vPitch = 0;
    if (this.tracking) this.startFocus();
    else this.leveling = true;
  }

  /**
   * The view is kept on the target: around it always, else when locked on it (lookAt) — not during the
   * dive, the journey or game-style flight, nor on the ship (its views aim by their own means) nor on
   * the tripod (it aims itself, turning with its ground).
   */
  get tracking() {
    const s = this.s;
    const aimed = s.rotation === "orbit" || (s.lookAt && s.rotation !== "tripod");
    // (not when the rig turns about a planet, a moon — the classic aim resumes where it cannot: a body
    // beyond the wormhole, aimed at through its mouth)
    return (
      aimed &&
      !this.piloting &&
      !this.flyMode &&
      this.cinematic !== "dive" &&
      this.cinematic !== "journey" &&
      !(this.rig.on && this.rigOrbits())
    );
  }
  /** Drags move the camera around the target (around it, not while it falls freely). */
  get orbiting() {
    return this.tracking && this.s.rotation === "orbit" && !this.gravity;
  }

  /** The ship's views locked on the target: where the target sits in the view [°, right / up of centre]. */
  lookOff: [number, number] = [0, 0];

  /** Co-moving with the star (for the HUD). */
  get riding() {
    return this.s.motion === "comoving" ? 1 : 0;
  }

  /** The cockpit's controls under the pointer (PLAN-COCKPIT — main.ts sets it): their input, whether the
   *  cabin is what the view shows, the tip shown (a control's id, or none) */
  cockpit: { input: CockpitPointer; active(): boolean; tip(id: string | null, x: number, y: number): void } | null = null;
  /** a control held by the pointer: which pointer, where it was pressed and when, where it is */
  private ckHeld: { id: number; x0: number; y0: number; t: number; x: number; y: number } | null = null;
  /** a control of the A320's deck held, or under the pointer: a modifier then is the knob's (pull), not the thrust levers' (modGate) */
  get deckPointerBusy(): boolean {
    const ck = this.cockpit;
    return !!this.ckHeld || (!!ck?.input.middle && ck.active() && ck.input.hover !== null);
  }
  /** a 3D cockpit screen held by the pointer (OBC / MCDU capture: prevents camera drag while clicking/dragging the screen) */
  private ckScreenHeld: { id: number; x0: number; y0: number; t: number } | null = null;
  private ckWheel = 0;
  private screenWheelAcc = 0;

  /** A pointer's place in the view's ndc (−1…1, y up). */
  private ndcOf(e: { clientX: number; clientY: number }): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2];
  }

  onDown = (e: PointerEvent) => {
    if (this.character.active && this.enabled) {
      this.character.pointer(e, "down");
      return;
    }
    // (a spectator out: the pointer is its)
    if (this.spectator) {
      this.spectator.onDown(e);
      return;
    }
    if (!this.enabled || this.flyMode) return;
    // (in the cabin: pressed on a control, the control is held — the look's drags stay the right button's
    // and Shift's)
    const ck = this.cockpit;
    // (the A320's: the middle button — or Alt with the left — pulls FlightGear's knobs)
    const middle = !!ck?.input.middle && (e.button === 1 || (e.button === 0 && e.altKey));
    // (and Shift with the left pulls them too — FlightGear's own: `devices/status/keyboard/shift` — on a control; elsewhere Shift
    // still turns the look. Before 26 Nov 2026 a Shift-click never reached the A320's deck: it turned the look, and a click always
    // pushed — PLAN-A320-VOL-AAA K1)
    const deckShift = e.shiftKey && !!ck?.input.middle;
    if (ck && (e.button === 0 || middle) && (!e.shiftKey || deckShift) && this.pointers.size === 0 && ck.active()) {
      const [nx, ny] = this.ndcOf(e);
      if (ck.input.down(nx, ny, middle ? 1 : 0, { shift: e.shiftKey })) {
        this.canvas.setPointerCapture(e.pointerId);
        this.ckHeld = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t: performance.now(), x: e.clientX, y: e.clientY };
        this.setHover(null);
        this.canvas.style.cursor = "grabbing";
        ck.tip(ck.input.focus, e.clientX, e.clientY);
        return;
      }
    }
    // (3D cockpit screen capture: left-click on an OBC or MCDU screen captures keyboard & mouse without dragging the camera;
    // clicking outside a captured screen releases capture cleanly)
    if (e.button === 0 && !e.shiftKey && this.pointers.size === 0 && this.onCockpitScreenPointer) {
      const [nx, ny] = this.ndcOf(e);
      if (this.onCockpitScreenPointer("down", nx, ny, e.button)) {
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch {
          // synthetic or already-ended pointer id
        }
        this.ckScreenHeld = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t: performance.now() };
        this.setHover(null);
        this.canvas.style.cursor = "pointer";
        return;
      }
    }
    // (a middle click: game-style mouse look, the free camera's)
    if (e.button === 1 && !this.piloting) {
      e.preventDefault();
      this.setFlyMode(true);
      return;
    }
    this.canvas.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.dragLook = e.button === 2 || e.shiftKey;
    this.vAz = this.vInc = this.vYaw = this.vPitch = 0;
    this.down = this.pointers.size === 1 && e.button === 0 ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
    this.focus = null;
    this.flight = null;
    this.leveling = false;
    this.activity = performance.now();
    this.setHover(null);
    if (this.pointers.size === 2) {
      this.pinchDist = this.pinchSpan();
      this.pinchMid = this.pinchCentre();
    }
    if (this.cinematic === "orbit") this.setCinematic(null);
  };

  onUp = (e: PointerEvent) => {
    if (this.character.active) {
      this.character.pointer(e, "up");
      return;
    }
    // (a spectator out: the pointer is its)
    if (this.spectator) {
      this.spectator.onUp(e);
      return;
    }
    // (a 3D cockpit screen held: release pointer and run any screen touch click)
    const sh = this.ckScreenHeld;
    if (sh && e.pointerId === sh.id) {
      this.ckScreenHeld = null;
      const [nx, ny] = this.ndcOf(e);
      this.onCockpitScreenPointer?.("up", nx, ny, e.button);
      if (Math.hypot(e.clientX - sh.x0, e.clientY - sh.y0) < 6 && performance.now() - sh.t < 500) {
        this.onJetTouch?.(nx, ny);
      }
      this.canvas.style.cursor = "";
      return;
    }
    // (a control let go: a click, or the end of its drag)
    const h = this.ckHeld;
    if (h && e.pointerId === h.id) {
      this.ckHeld = null;
      this.cockpit?.input.up(Math.hypot(e.clientX - h.x0, e.clientY - h.y0) < 5 && performance.now() - h.t < 600);
      this.canvas.style.cursor = this.cockpit?.input.hover ? "pointer" : "";
      return;
    }
    this.pointers.delete(e.pointerId);
    this.pinchMid = null;
    // released after a pause: no fling
    if (performance.now() - this.lastMove > 80) this.vAz = this.vInc = this.vYaw = this.vPitch = 0;
    // a click (no drag): select the body under the pointer
    const d = this.down;
    this.down = null;
    if (d && this.pointers.size === 0 && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5 && performance.now() - d.t < 400) {
      const r = this.canvas.getBoundingClientRect();
      // (in the cabin, a click on its walls or its screens: no body beyond them)
      const [nx, ny] = this.ndcOf(e);
      // (the F-35's cockpit: a touch on its panoramic display — main.ts)
      if (this.onJetTouch?.(nx, ny)) return;
      // (flying in the air: a click selects a track — in the view, on the HUD's scope —, never a body: PLAN-RADAR-AAA RD9)
      if (this.onTrackPick?.(e.clientX - r.left, e.clientY - r.top)) return;
      const inside = this.cockpit?.active() ? this.cockpit.input.move(nx, ny) : null;
      // (in the telescope: a stray click on empty sky never hijacks the tracked target)
      if (inside || this.s.telescope) {
        // (nothing: the cabin hides the sky there, or telescope holds its tracked target)
      } else if (this.pickIss(e.clientX - r.left, e.clientY - r.top)) {
        if (this.s.target !== "iss" && this.selectTarget("iss")) this.onPilotMessage?.(t("Target: the ISS"));
      } else {
        const body = this.pickAt(e.clientX - r.left, e.clientY - r.top);
        if (body && body !== this.s.target) this.selectTarget(body);
      }
      // (a finger: two taps in a row are a double click — the browsers' own dblclick is unreliable
      // there)
      if (e.pointerType === "touch") {
        const now = performance.now();
        const l = this.lastTap;
        if (l && now - l.t < 320 && Math.hypot(e.clientX - l.x, e.clientY - l.y) < 30) {
          this.lastTap = null;
          this.tapDblAt = now;
          this.onDblClick(e, true);
        } else this.lastTap = { x: e.clientX, y: e.clientY, t: now };
      }
    }
  };

  /** Double-click: on a body, orbit it and fly the view to it (framed); on the sky, recentre / level. */
  onDblClick = (e: MouseEvent, tap = false) => {
    if (this.spectator) {
      this.spectator.onDblClick(e, tap);
      return;
    }
    if (!this.enabled || this.flyMode) return;
    // (the double tap taken already: not again from the browser's dblclick)
    if (!tap && performance.now() - this.tapDblAt < 600) return;
    // (never reset/recenter the camera when double-clicking on a 3D cockpit screen or while a screen owns capture)
    const [nx, ny] = this.ndcOf(e);
    if (this.isCockpitScreenInteraction?.(nx, ny)) return;
    if (this.piloting && !this.cinematic) return this.setLook(0, 0);
    // (in the telescope: double-click recenters the tracked target without dropping sidereal lock or flying to orbit)
    if (this.s.telescope) {
      this.rig.yawOff = 0;
      this.rig.pitchOff = 0;
      if (this.rig.lastSkyTarget && !this.s.lookAt) {
        const lt = this.rig.lastSkyTarget;
        this.rig.star = [...lt.v] as Vec3;
        this.rig.starName = lt.name;
        this.rig.starKey = lt.key;
        this.rig.starAng = lt.ang;
        this.rig.siderealMount = true;
        this.rig.lookKey = "";
      }
      return;
    }
    const r = this.canvas.getBoundingClientRect();
    const body = this.pickAt(e.clientX - r.left, e.clientY - r.top);
    if (!body) return this.resetView();
    if (this.cinematic === "orbit") this.setCinematic(null);
    // (falling freely: the view locks on it; else the camera goes around it)
    if (this.gravity) this.s.lookAt = true;
    else this.s.rotation = "orbit";
    this.selectTarget(body, { frame: !this.gravity });
  };

  onMove = (e: PointerEvent) => {
    if (this.character.active) {
      if (this.enabled) this.character.pointer(e, "move");
      return;
    }
    // (a spectator out: the pointer is its)
    if (this.spectator) {
      this.spectator.onMove(e);
      return;
    }
    // (a 3D cockpit screen held: forward pointer motion inside the screen without rotating the camera)
    const sh = this.ckScreenHeld;
    if (sh && e.pointerId === sh.id) {
      const [nx, ny] = this.ndcOf(e);
      this.onCockpitScreenPointer?.("move", nx, ny, e.buttons);
      return;
    }
    // (a control held: it follows the pointer)
    const h = this.ckHeld;
    if (h && e.pointerId === h.id) {
      this.cockpit?.input.drag(e.clientX - h.x, e.clientY - h.y);
      h.x = e.clientX;
      h.y = e.clientY;
      this.cockpit?.tip(this.cockpit.input.focus, e.clientX, e.clientY);
      return;
    }
    const p = this.pointers.get(e.pointerId);
    if (!p) {
      // hover: what is under the pointer (throttled; one traced ray)
      if (!this.enabled || this.flyMode || e.pointerType === "touch") return;
      // (in the cabin: a control lit and named; the walls and the screens hide the sky — the glass not)
      const ck = this.cockpit;
      if (ck?.active()) {
        const [nx, ny] = this.ndcOf(e);
        const t = ck.input.move(nx, ny);
        ck.tip(ck.input.focus, e.clientX, e.clientY);
        if (t) {
          this.setHover(null);
          this.canvas.style.cursor = t.kind === "control" || ck.input.overTab ? "pointer" : "";
          return;
        }
      } else if (ck?.input.hover || ck?.input.over) {
        ck.input.hover = null;
        ck.input.over = null;
        ck.tip(null, 0, 0);
      }
      const now = performance.now();
      if (now - this.hoverAt < 70) return;
      this.hoverAt = now;
      const r = this.canvas.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      const body = this.pickAt(x, y);
      this.setHover(body ? { body, x, y } : null);
      return;
    }
    const now = performance.now();
    const dtEv = Math.max(16, now - this.lastMove) / 1000;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    this.lastMove = now;
    this.activity = now;

    if (this.pointers.size === 2) {
      // two fingers: spread or pinched, what the wheel does in this mode (zoom, the distance around a
      // body or the ship, the lens); moved together, the view turns as with a right-drag (in telescope: slews mount)
      const span = this.pinchSpan();
      const mid = this.pinchCentre();
      if (this.pinchDist > 0 && span > 0) this.zoomStep(Math.log(this.pinchDist / span) / 0.0015, false);
      if (mid && this.pinchMid) this.dragBy(mid.x - this.pinchMid.x, mid.y - this.pinchMid.y, dtEv, !this.s.telescope);
      // (no fling after two fingers: their midpoint jitters as they move one event at a time)
      this.vAz = this.vInc = this.vYaw = this.vPitch = 0;
      this.pinchDist = span;
      this.pinchMid = mid;
      return;
    }
    this.dragBy(dx, dy, dtEv, this.dragLook);
  };

  onWheel = (e: WheelEvent) => {
    this.wheelAt = frameNow();
    if (this.character.active) {
      e.preventDefault();
      if (this.enabled) this.character.zoom(e.deltaY);
      return;
    }
    // (a spectator out: the pointer is its — following the ship, the wheel sets its distance to it;
    //  when the telescope is open, ALWAYS forward wheel to the telescope zoom, never move specOff!)
    if (this.spectator) {
      e.preventDefault();
      if (this.spectatorFollow && !this.spectator.s.telescope) {
        const k = Math.exp(Math.max(-1, Math.min(1, e.deltaY * 0.002)));
        for (let i = 0; i < 3; i++) this.specOff[i]! *= k;
      } else this.spectator.onWheel(e);
      return;
    }
    e.preventDefault();
    if (!this.enabled) return;
    // (over a control in the cabin: the wheel turns the knob, moves the lever)
    // (a notch every 50 px of scrolling: a trackpad's stream of small steps would spin it)
    if (e.deltaY && this.cockpit?.active() && this.cockpit.input.hover) {
      this.ckWheel += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      while (Math.abs(this.ckWheel) >= 50) {
        this.cockpit.input.wheel(Math.sign(this.ckWheel));
        this.ckWheel -= 50 * Math.sign(this.ckWheel);
      }
      if (this.cockpit.input.hover) {
        this.cockpit.tip(this.cockpit.input.focus, e.clientX, e.clientY);
        return;
      }
    }
    // (over a captured or hovered 3D cockpit OBC/MCDU screen: route scroll wheel to the screen, never zoom camera)
    if (e.deltaY && this.onCockpitScreenWheel) {
      const [nx, ny] = this.ndcOf(e);
      if (this.onCockpitScreenWheel(nx, ny, 0)) {
        this.screenWheelAcc += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
        while (Math.abs(this.screenWheelAcc) >= 45) {
          this.onCockpitScreenWheel(nx, ny, Math.sign(this.screenWheelAcc));
          this.screenWheelAcc -= 45 * Math.sign(this.screenWheelAcc);
        }
        return;
      }
    }
    // (over a radar — the HUD's scope, the PCD's TSD or FCR —: a step of its range a notch, 50 px; the field untouched)
    if (e.deltaY && this.onRadarWheel) {
      const r = this.canvas.getBoundingClientRect();
      const [nx, ny] = this.ndcOf(e);
      const x = e.clientX - r.left,
        y = e.clientY - r.top;
      if (this.onRadarWheel(x, y, nx, ny, 0)) {
        this.radarWheelAcc += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
        while (Math.abs(this.radarWheelAcc) >= 50) {
          this.onRadarWheel(x, y, nx, ny, Math.sign(this.radarWheelAcc));
          this.radarWheelAcc -= 50 * Math.sign(this.radarWheelAcc);
        }
        return;
      }
    }
    // (macOS trackpad pinch-to-zoom fires wheel events with ctrlKey=true and smaller deltaY)
    const dy = (e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY) * (e.ctrlKey && this.s.telescope ? 4 : 1);
    this.zoomStep(dy, e.altKey);
  };

  /** The field of view the lens eases to (log), or none. */
  fovTarget: number | null = null;
  /** the view before the telescope: its field, whether it was locked on the target */
  teleSaved: { fov: number; lookAt: boolean } | null = null;

  /** our universe: resting on a body's ground (its own coordinates) */
  /** where the ship rests in our universe — on a carrier's deck, its place on it too (controller/motion.ts) */
  ourLanded: Landed | null = null;

  /** where the ship rests in our universe (a saved game keeps it) */
  get ourLandedOn() {
    return this.ourLanded;
  }

  /** The look and the camera's turn as the controller left them (null: not yet). */
  lookSeen: { yaw: number; pitch: number; cam: string } | null = null;

  /** the last attach point on the hull (not an outside view): where a reset brings the camera back */
  hullMount: Mount = "chase";

  /** The sci-fi flight computer's commands: speed [m/s], flight path angle and heading [rad]. */
  sfCmd: { speed: number; gamma: number; heading: number } | null = null;
  /** Effective ground command after translation and the ground sink limit. */
  sfFlown: { speed: number; gamma: number; heading: number } | null = null;
  /** Effective air-relative director direction in the pilot's local frame. */
  sfDirector: Vec3 | null = null;

  /** Where the entry autopilot comes down (null: the nearest site under the track). */
  entrySite: Site | null = null;
  /** The entry autopilot's run: its phase, the deorbit's burn (its time [s of the scene], Δv, done
   *  [m/s]), the guidance and its bank, the angle of attack, the next guidance's update [s]. */
  entryRun: {
    phase: "plan" | "wait" | "burn" | "entry" | "glide";
    site: Site | null;
    tBurn: number;
    dv: number;
    done: number;
    guid: EntryGuidance | null;
    /** the Shuttle's own entry (src/shuttle/entry-law.ts), its guidance in place of `guid`'s — which keeps its forecast, for the map and the hub */
    law?: import("./shuttle/entry-law").ShuttleEntryLaw;
    bank: number;
    /** the bank flown in the entry phase: the guidance's, its phugoid damped (EntryGuidance.flown) */
    bankFlown?: number;
    next: number;
    alpha: number;
    gPrev: number | null;
    short: number;
    handover: number;
    /** the flare's time constant [s], set as it starts */
    flareTau?: number;
    /** the final's steep slope, its angle [rad] frozen as the pull-up nears; the profile's phase, its
     *  aim point and touchdown (along the runway from the threshold [m]), the height it asks */
    gOuter?: LandingFix;
    prof?: { phase: "outer" | "preflare" | "inner" | "flare" | "rollout"; aim: number; td: number; h: number };
    /** the circuit's side of the runway's axis (+1 its right), kept once chosen; its turn begun */
    side?: number;
    turning?: boolean;
    /** the approach's leg: joining the axis from far back, to the final's start, downwind, the turn, the
     *  spiral down (too high), the final */
    leg?: "join" | "toStart" | "downwind" | "turn" | "spiral" | "final" | "missed";
    /** the missed approach flown (computer.ts missedStep): climbing ahead, turning back, out along the
     *  reciprocal, turning in at the hold; how
     *  many so far; the minima passed on this final (the decision made) */
    ga?: { phase: "climb" | "turn" | "up" | "back" };
    gaN?: number;
    dhSeen?: boolean;
    /** the last decision at the minima: off the axis and the profile there [m], gone around */
    dhCheck?: { across: number; dh: number; ga: boolean };
    /** the Shuttle's own terminal guidance (src/shuttle/taem.ts), in the circuit's place */
    taem?: import("./shuttle/taem").TaemRun;
    /** the heading alignment cylinder (too high): its side of the axis (the bank's sign), its radius [m]; absent: none */
    spiral?: { side: number; r: number };
    /** the final's course error integrated [rad s] (approach: the wind's shear taken out) */
    trkInt?: number;
    /** the ground's rise under the craft [m/s], 1 s smoothed, and the height over it last step [m]: the
     *  flare's sink measured from the runway's own slope (approach) */
    gRise?: number;
    aglPrev?: number;
    /** a guidance update in the planner's worker */
    pending?: boolean;
    /** the approach's figures (the runway's): along the axis from the threshold, across it [m], on the final;
     *  `agl` over the ground under the craft, `hp` the height its profile and minima read — over the
     *  threshold, the ground's in the last 500 m */
    app?: {
      along: number;
      across: number;
      final: boolean;
      agl: number;
      hp?: number;
      speed: number;
      gRef?: number;
      gam?: number;
      /** the energy managed (computer.ts approach): the craft's energy height [m] — its height over the ground and its speed
       *  through the air's v²/2g —, what the way left asks of it [m], the way left to the threshold [m], the glide ratio it is
       *  reckoned at, short of energy (the air brake in, the shortest way, the best glide) */
      energy?: { e: number; need: number; toGo: number; ld: number; low: boolean };
    };
    /** short of energy on the approach (computer.ts approach): set under what the way left asks, cleared 1.5 km over it */
    lowEnergy?: boolean;
    /** handed over to the approach over 20 km aside of the runway's axis (computer.ts approach: its air brake by the energy) */
    wide?: boolean;
    /** the approach found short of energy (computer.ts approach: 2.5 km under what the way left asks) — its energy managed from then */
    rescue?: boolean;
    /** short of energy inside the final's start (computer.ts approach): the axis joined towards the threshold, latched until the final */
    inside?: boolean;
    /** on the final, the height over its profile [m] (computer.ts approach: over 150 m the air brake full out, over 200 the slope to 24°) */
    highBy?: number;
    plan?: { heat: number; shield: number; g: number };
    /** the wait for the deorbit burn as first planned [s]; re-aimed since (a long wait's last hour and a half) */
    waited?: number;
    reaimed?: boolean;
    /** a trim out of the orbit's plane before the deorbit (a pass past the lift's reach): its time [s], size
     *  along the orbit's normal [m/s], what is done of it */
    trim?: { t: number; dv: number; done: number; firing: boolean; over?: boolean };
    /** the assistant's (lowthrust.ts entryAssist): the corridor in the height–speed plane (entry.ts
     *  entryCorridor), the path flown [km/s, km], the crossrange against its deadband as it was last seen */
    corr?: { v: number; lo: number; hi: number }[];
    trace?: [number, number][];
    rev?: { t: number; a: number; rate: number };
    inCorr?: boolean;
    /** no runway ahead: the crew told to get ready to bail out (controller/bailout.ts) */
    told?: boolean;
  } | null = null;

  /** The flight computer's burns about one of Gargantua's worlds (its frame): their time [s of the
   *  scene], prograde-normal-radial parts [m/s], what is done of the one firing. */
  fcBurns: { tAbs: number; dv: KV3; label: string; firing: boolean; done: number }[] = [];
  fcNote = "";

  /**
   * The flight computer's candidate: an operation previewed — not in the plan — and the path it would
   * fly, drawn on the maps before it is executed: our side by the n-body predictor (the planner's
   * worker), about the hole on its geodesics, about Gargantua's worlds their two bodies in the world's
   * frame (carried back onto the hole's map). Null: none.
   */
  /** about a world: the free orbit's ground track ahead (unit, on the world's turning axes) */
  localGround: Vec3[] | null = null;

  fcCand: {
    key: string;
    note: string;
    kind: "ours" | "hole" | "local";
    t0: number;
    /** the burns' times [scene time: ours and the hole, M; the worlds, s] */
    nodes: { t: number }[];
    ours?: OurPath | null;
    kerr?: PlanPath | null;
    /** about a world: the path relative to the world's centre (the map puts it where the world is) */
    local?: { pts: Vec3[]; times: number[]; nodeAt: number[]; world: string; rot: Vec3[] } | null;
    arrive?: { body: string; t: number } | null;
    busy: boolean;
  } | null = null;
  candGen = 0;

  /** about a world: the planned burns' path (relative to the world; on its turning axes), redone a few
   *  times a second while there are burns */
  fcLocalPlan: {
    at: number;
    key: string;
    v: { pts: Vec3[]; times: number[]; nodeAt: number[]; world: string; rot: Vec3[] } | null;
  } | null = null;

  kerrInfoCache: { at: number; key: string; o: KerrOrbit; t: number } | null = null;

  /** The air brake asked for (0 … 1). */
  airBrake = 0;
  /** the director's view (mounts.ts "director", cine/brain.ts — controller/cine.ts): its brain, its pose this
   *  frame (ship frame), the lens's field before it took the lens, the wheel's distance factor, its clock [s] */
  readonly cine = new CineBrain();
  cineOut: MountPose | null = null;
  /** the launch's or the docking's camera now on, in the director's view (cine.ts); null: none — another: its picture exposed at once, as a
   *  camera set before it is cut to (game/craft-feed.ts) */
  cineCam: string | null = null;
  cineOn = false;
  /** the director's field this frame (null: off) */
  cineFov: number | null = null;
  /** the hull views' rig (controller/camrig.ts): its follow, its clock [s], the speed's widening; the player's
   *  field kept aside while a view sets the lens */
  readonly camFollow = new Follow();
  camClock = 0;
  camKick = 1;
  lensBase: number | null = null;
  /** the camera's travel to a body or a craft (controller/travel.ts): from where it was, its goal, its time */
  travel: {
    X0: [number, number, number];
    f0: [number, number, number];
    u0: [number, number, number];
    goal: (t: number) => import("./controller/travel").TravelGoal;
    done: () => void;
    t: number;
    T: number;
  } | null = null;
  /** the relativistic voyage to a target (camera/voyager.ts, PLAN-CAMERA-AAA CAM4): its plan, its look, its state */
  voyage: Voyage | null = null;
  /** the cinematic voyage (camera/cinevoyage.ts, ⇧G): its legs — the low passes, the voyage — and its cuts */
  cineVoyage: CineVoyage | null = null;
  /** the wall seconds the view has been stepped (a pause's frames, a frozen film's steps counted as drawn): an
   *  itinerary's holds between its legs (main.ts tour) */
  playedWall = 0;
  /** the lens's spring: its field's rate of change (the logarithm's, a second) — controller/lens.ts easeLens */
  fovRate = 0;
  /** the view about a craft (camera/subjectcam.ts): the head's or the chase's turn [deg], the chase's distance, its
   *  lagging axes, the tower set down */
  subject: {
    yaw: number;
    pitch: number;
    zoom: number;
    q: [number, number, number, number] | null;
    tower: Tower | null;
    /** the tower set by hand — a film's tripod (__bh.film.tripod) —: kept where it stands, never set again ahead of the craft */
    towerFixed?: boolean;
    /** the field before the tower drew the lens in (given back after) */
    fov0: number | null;
    /** the group view's other craft (the target first), its framing's place eased (home frame [M]) and the room it keeps [m] */
    group: string[];
    gX?: [number, number, number] | null;
    /** the last group framed: craft found, their spread and the eye's distance [m] */
    gInfo?: { n: number; spread: number; dist: number } | null;
  } = { yaw: 0, pitch: 0, zoom: 1, q: null, tower: null, fov0: null, group: [] };
  /** a scripted view (SOHO's visit — soho/visit.ts): where the eye is at a scene time, asked each frame; it places the view while it is
   *  set, whatever the target and the views about a craft. Null: it has none now (the views as usual). */
  scriptedEye: ((t: number) => ScriptedEye | null) | null = null;
  /** the hand on a scripted view: a drag [°], the wheel's factor */
  scriptedHand: ((daz: number, del: number, zoom: number) => void) | null = null;
  /** a cut made on purpose (a montage's): told to the camera's sensor */
  onCut: (() => void) | null = null;
  /** whose settings hold the clock (a spectator's: the ship's — its own copy synced from them each frame) */
  timeHost: Settings | null = null;
  /** a teleport's view carried back to where it was, blended away (controller/camrig.ts carryCommit) */
  viewCarry: { dq: [number, number, number, number]; dp: [number, number, number]; t: number; T: number; style: string } | null = null;
  cineZoom = 1;
  cineClock = 0;
  /** the jet's systems (plane mode — game/jet.ts, controller/jet.ts): the autopilot's altitude and heading
   *  holds, the autothrottle, the afterburner; the stick flying through the holds (pitch, roll) */
  jetModes: JetModes = noJetModes();
  /** the afterburner lit 0…1 (a turbofan's light-up — controller/jet.ts) */
  abLevel = 0;
  /** the flight's shake of a plane's views (camshake.ts — controller/camrig.ts shakePose), the gear's contacts last frame */
  camShake = new CamShake();
  /** its turn this frame [rad]: yaw, pitch, roll (0 when not shaken — the jitter probe's, src/jitter/probe.ts) */
  lastShake: [number, number, number] = [0, 0, 0];
  shakeContact = 0;
  /** the F-35B's STOVL mode (controller/stovl.ts) */
  stovl: StovlState = noStovl();
  /** the A320's systems, flown (src/a320/fcs.ts): made with its first frame */
  a320: A320Fcs | null = null;
  /** its flight guidance (src/a320/fmgc — controller/a320ap.ts): made with its first frame; its last inputs and orders;
   *  the ILS it tunes */
  a320Fmgc: import("./a320/fmgc/fmgc").Fmgc | null = null;
  a320FmgcIn: import("./a320/fmgc/fmgc").FmgcIn | null = null;
  /** the managed vertical profile (src/a320/fmgc/vprofile.ts — PLAN-A320-VOL-AAA N3): predictions, T/C, T/D, DECEL, VDEV; its time [s] */
  a320Vprof: import("./a320/fmgc/vprofile").VProfile | null = null;
  a320VprofAt = -1e9;
  a320FmgcOut: import("./a320/fmgc/fmgc").FmgcOut | null = null;
  a320Ils: import("./game/ils").IlsRunway | null = null;
  a320App: import("./controller/a320ap").A320App | null = null;
  /** the A320's systems (src/a320/systems — controller/a320.ts): made with its first frame on its deck's bag, which
   *  stays across flights (main.ts shares it with the deck's controls and displays) */
  a320Sys: import("./a320/systems").A320Systems | null = null;
  /** (PLAN-J6 J6-4) the A320's systems' start state a load gives back — its save's (craftsave `a320`), taken at its next creation on the
   *  ground instead of the player's `a320Start`; null: the setting's */
  a320StartLoad: "cold" | "apu" | "ready" | null = null;
  a320Props: import("./a320/rig").Props = {};
  /** its failures (src/a320/failures.ts — controller/a320.ts), kept across flights (cleared at each), its ADRs and
   *  what they read last; a failure happening told (main.ts: the toast, the log) */
  a320Fail: import("./a320/failures").FailureSet | null = null;
  a320Adr: import("./a320/failures").AdrSet | null = null;
  a320AdrOut: ReturnType<import("./a320/failures").AdrSet["step"]> | null = null;
  a320Failed: ((id: string) => void) | null = null;
  /** its ground services and its pushback (src/a320/services.ts, pushback.ts — controller/a320ground.ts): made with
   *  their first use; the push's frame's origin, the tug's last output; what they say (main.ts: the toast) */
  a320Ground: import("./a320/services").GroundServices | null = null;
  a320Push: import("./a320/pushback").Pushback | null = null;
  a320PushOrigin: { lat: number; lon: number } | null = null;
  a320PushOut: import("./a320/pushback").PushOut | null = null;
  a320Said: ((m: string) => void) | null = null;
  /** its wings' bend under their load (src/a320/flex.ts — controller/a320.ts): the spring, the tip's rise now [m] */
  a320Flex: import("./a320/flex").WingFlex | null = null;
  a320WingTip = 0;
  /** the tip's rise forced (captures, tests: the bend at a load shown at rest), null: the flight's */
  a320WingTipForce: number | null = null;
  /** its ECAM (src/a320/ecam — controller/a320.ts): the E/WD's messages, the master lights, the SD's pages */
  a320Ecam: import("./a320/ecam").Ecam | null = null;
  /** its taxi (controller/a320taxi.ts): the airport's network, the route, the clearance, the guidance */
  a320Taxi: import("./controller/a320taxi").TaxiState | null = null;
  /** what its hydraulics still move (failures.ts surfacesPowered: the gear, the steering, the brakes…); its gear's
   *  gravity extension pulled (the green system lost: the gear falls by its own weight — ui/a320page.ts) */
  a320Pw: import("./a320/failures").Powered | null = null;
  a320Gravity = false;
  /** the A320's reverse lever 0…1 (its thrust reversers: on the ground, the levers at idle) */
  a320Reverse = 0;
  /** the A320's parking brake (its deck's handle — src/a320/deckgame.ts) */
  a320Park = false;
  /** the A320's ground spoilers' arming (src/a320/spoilers.ts); `groundSpoilers` below: whether they are out */
  a320Splr: import("./a320/spoilers").SplrArm = "off";
  /** the Shuttle's payload bay doors asked open (src/shuttle/pose.ts moves them, 63 s) */
  shuttleBay = false;
  /** its speed brake, body flap and drag chute (src/shuttle/flight.ts) — a new flight's, afresh */
  shuttle = new ShuttleFlight();
  /** its engines, its thrusters, its valves, its orbital autopilot (controller/shuttleprop.ts) — a new flight's, afresh */
  shuttleProp = new ShuttleProp();
  /** its systems: its cells, its hydraulics, its cooling, its cabin (controller/orbiter.ts) */
  orbiter = new Orbiter();
  /** its payload bay: its arm, Hubble held, berthed or let go beside it (controller/arm.ts) */
  arm = new ShuttleArm();
  /** the Shuttle flown whole by itself: its plan under way (controller/shuttleauto.ts); null: none */
  shuttleAuto: ShuttleAuto | null = null;
  /** the arm's two cameras' places, moved with it once a frame (stepMount), kept through a new flight: the ship's own place is told from the
   *  view's */
  armCams: { armEnd: MountPose; armElbow: MountPose } | null = null;
  /** the launch pads: their towers and arms, their countdown (controller/launchpad.ts) */
  pads = new Pads();
  /** the others' helicopters' rescues, as they tell them (controller/helinet.ts) */
  roomTasks = new RoomTasks();
  /** the docking to the station filmed (controller/rdvcine.ts): the phase on, since when */
  rdvCine = new RdvCine();
  /** the Shuttle's ascent under way, the pieces of its stack let go (controller/ascent.ts) */
  ascent: import("./controller/ascent").Ascent | null = null;
  loose: import("./controller/ascent").Loose[] = [];
  /** what pushes it, the last frame's (piloting.ts); null: not climbing on its main engines */
  ascentPush: import("./shuttle/stack").Push | null = null;
  readonly jetAthr = new Autothrottle();
  jetCws = { pitch: false, roll: false, thr: Number.NaN };
  /** the throttle's modifiers held (controller/piloting.ts modGate — audit FX-01): since when, and whether a chord
   *  met them (a shortcut: not the throttle until let go) */
  modGates: { up: { since: number; chord: boolean }; down: { since: number; chord: boolean } } | null = null;
  /** the flight clock's time of the last wheel notch on the view [ms] (Alt and the wheel: the lens, not the throttle) */
  wheelAt = Number.NEGATIVE_INFINITY;
  /** the jet's holds a load gives back (controller/craftsave.ts), taken up once the jet flies in the plane's law again —
   *  the placing's first frames would wipe them —, within `frames` frames or let go (null: none) */
  jetResume: { modes: Pick<import("./game/jet").JetModes, "alt" | "hdg" | "spd" | "ab" | "bankMax">; frames: number } | null = null;
  /** a formation flown on another's craft (game/formation.ts — controller/formation.ts), null: none */
  form: FormState | null = null;
  /** the INTERCEPT autopilot on the radar's lock (controller/intercept.ts), null: none */
  icpt: IcptState | null = null;
  /** a break being flown (its heading), a hold (its fix, its racetrack) — the leader's orders (controller/orders.ts) */
  brk: { hdg: number } | null = null;
  holdPat: { fix: { lat: number; lon: number }; R: Racetrack } | null = null;
  /** an order given as the flight's leader: where it goes (the room, our AI wingmen) */
  readonly orderSinks = new Map<string, (o: Order) => void>();
  /** the real traffic about us (traffic/feed.ts — main.ts asks it), null: none */
  traffic: TrafficFeed | null = null;
  /** the real traffic's clock [s since 1970] (none: the wall's — a test's own) */
  trafficClock?: () => number;
  /** the real traffic's own clock [s since 1970]: the frames' time — still while the game is paused (its image
   *  converges), catching the wall clock up after (controller/traffic.ts trafficStep) */
  trafficT?: number;
  /** the traffic's focus (traffic/focus.ts — main.ts sets it each frame): where the sea's own life is made and how far the
   *  aircraft's lights reach — the flown craft, else the view's eye —; null: none set (geoNow then: a test's controller) */
  trafficAt: { lat: number; lon: number; alt: number; airR?: number } | null = null;
  /** the traffic's clock stepped this frame (by the flight's step; else the frame's own — controller/lens.ts) */
  trafficStepped = false;
  /** our AI wingmen (controller/wingmen.ts), null: none flying */
  wing: WingState | null = null;
  /** the room's others' AI wingmen (their host flies them): by his slot, their states and when heard [s] */
  readonly remoteWings = new Map<number, { at: number; name: string; list: RemoteWing[] }>();
  /** a radio call heard (a leader's order, a wingman's answer): said aloud */
  onRadio?: (text: string, role?: import("./game/radio").RadioRole) => void;
  /** an aerobatic figure flown — the program's demonstration or the player's, judged (controller/aerobatics.ts) —,
   *  and one asked, begun at the next frame in the air (the craft just placed) */
  aero: AeroRun | null = null;
  aeroPending: { id: FigureId | "box"; mode: "demo" | "judge" } | null = null;
  /** the load at the pilot's eyes: the grey-out, the black-out, the red-out, G-LOC (game/gstrain.ts) */
  readonly gStrain = new GStrain();
  /** the F-35's radar (game/radar.ts, controller/radar.ts), its clock [s], its sources by name */
  readonly radar = new Radar();
  /** the designation cursor (input/tdc.ts, controller/tdc.ts — constat 29) */
  readonly tdc = new Tdc();
  radarT = 0;
  /** a whole sweep asked (a fight begun) */
  radarSweep = false;
  /** the tactical picture (controller/radar.ts pictureStep — PLAN-RADAR-AAA RD2) */
  picture: import("./radar/picture").Picture | null = null;
  /** the track selected on the pilot's screens (RD9) */
  pictureSelected: string | null = null;
  /** the picture's building time, smoothed [ms] */
  pictureMs = 0;
  /** the tracks' histories and their clock [s] (radar/picture.ts TrailStore — PLAN-RADAR-AAA RD7) */
  trails = new TrailStore();
  /** the TCAS's advisories now (PLAN-RADAR-AAA RD4 — radar/tcas.ts): the most urgent first */
  tcas: TcasAdvisory[] = [];
  /** the tanker a refuelling ended behind: the TCAS kept in TA ONLY until clear of it (radar/tcas.ts aarTaOnly) */
  aarTaHold: AarTaHold | null = null;
  /** the Link 16 heard (PLAN-RADAR-AAA RD12 — net/link16.ts): the things the room's teammates' radars hold, by their
   *  shared key — their IFF, who said it, when [ms]; our slot and whether a match runs (the keys' own reading) */
  readonly l16In = new Map<string, { iff: string; from: number; at: number }>();
  l16Me = -1;
  l16InMatch = false;
  spacePic: import("./controller/spacepic").SpacePic | null = null;
  trailT = 0;
  /** the craft's own trace over the Earth and its track's rate (controller/owntrack.ts — PLAN-RADAR-AAA RD15) */
  ownTrack: { pts: TrackPoint[]; clock: number; lastTrack: number | null; rate: number } = { pts: [], clock: 0, lastTrack: null, rate: 0 };
  /** the selected track last in the picture [the radar's s] */
  pictureSelectedSeen: number | null = null;
  /** a click in the view (CSS px on the canvas): a track picked there (main.ts — PLAN-RADAR-AAA RD9) — true: taken */
  onTrackPick?: (x: number, y: number) => boolean;
  readonly radarSources = new Map<string, RadarSource>();
  /** the sources' things at the radar's last frame (the picture shared: an intercept's target out of the beam) */
  radarObjects: RadarObject[] = [];
  /** a plane's flight plan and its guidance (game/flightplan.ts — controller/fplan.ts) */
  nav: NavState = noNav();
  /** a challenge flown (game/challenges.ts — controller/challenge.ts), null: none */
  chal: ChalState | null = null;
  /** the craft the activity under way is flown in (controller/activity.ts) */
  activityCraft: VesselId | null = null;
  /** a fight flown (game/combat.ts — controller/combat.ts), null: none */
  combat: CombatState | null = null;
  /** the gun's trigger held by another hand (a HOTAS's button, a touch) */
  gunTrigger = false;
  /** a burst asked by TARS (weapons gun): the flight time left to fire [s] — spent by the fight's step */
  gunBurst = 0;
  /** the F-35's pad layout (input/jetpad.ts): its state, its frame's output (null: not flown with it), a zoom's
   *  field to come back to; its actions (the page's) */
  readonly jetPad = new JetPad();
  /** the lens on the target's field now (the view "On the target" — controller/lens.ts) [°]; null: not in it */
  targetFov: number | null = null;
  /** the head locked on the fight's focus (⇧L, the pad's View held — controller/lens.ts), its lens this frame [°] */
  padlock = false;
  padlockFov: number | null = null;
  /** when the craft left the ground last (the replay's touchdowns — controller/replay.ts) [ms] */
  replayAir: number | null = null;
  jetPadOut: JetPadOut | null = null;
  padZoomBase: number | null = null;
  onJetPadAction?: (action: string, arg?: string) => void;
  /** a spacecraft's pad layout (input/spacepad.ts — PLAN-VAISSEAUX X5): its state, its frame's output (null: not
   *  flown with it), its actions and the wheel it drives (the page's) */
  readonly spacePad = new SpacePad();
  spacePadOut: SpacePadOut | null = null;
  /** the drone's pad layout (input/dronepad.ts — PLAN-DRONE-SIM-AAA DS3): its frame's output (null: not flown with it) */
  readonly dronePad = new DronePad();
  dronePadOut: DronePadOut | null = null;
  /** (DS13) the pad's buttons that are the game's own for the drone flown — its view, ⌫, the pause, its map, its camera's tilt, a
   *  photo (main.ts) */
  onDronePadAction?: (action: DronePadGameAction) => void;
  /** the FPV radio plugged in, read through its profile (input/radios.ts — the page's): null without one */
  radioRead?: () => RadioRead | null;
  onSpacePadAction?: (action: string, arg?: string) => void;
  padWheel?: { isOpen(): boolean; aim(v: [number, number] | null): void };
  /** the replay's spacecraft moments (X7): the fleet's links last frame (null: none yet), the engine lit */
  replayLinks: number | null = null;
  replayLit = false;
  /** the spacecraft's mission under way (PLAN-VAISSEAUX X11 — controller/spacemission.ts) */
  spaceMission: import("./controller/spacemission").SpaceMissionRun | null = null;
  /** the spacecraft's challenge under way (PLAN-VAISSEAUX X10 — controller/spacechallenge.ts) */
  spaceChal: import("./controller/spacechallenge").SpaceChalRunPublic | null = null;
  /** the space flight school's lesson under way (PLAN-VAISSEAUX X9 — controller/spacecourse.ts) */
  spaceCourse: import("./game/spacecourse").SpaceRun | null = null;
  /** the touchdowns' count the camera's shake has felt (null: none yet — X7) */
  shakeTouchN: number | null = null;
  /** the last touchdown: its count, its sink and its speed along [m/s], the gear's verdict (controller/motion.ts) */
  lastTouch: { n: number; sink: number; along: number; gear: string } | null = null;

  /** On the ground and rolling (our side): the body under the wheels. */
  rolling: { body: string } | null = null;
  /** the nose wheel's steering [rad] (+: left) — the pilot's yaw on the ground, the rollout's */
  noseSteer = 0;
  /** the weather flown through (wind.ts), and its wind now in the home frame [c] — none: still air */
  readonly weather = new Weather();
  /** the weather over the place flown now (weather.ts), or null (no air under the craft) */
  weatherNow: WeatherState | null = null;
  /** the real weather, when it came in (W7: METAR; PLAN-CIEL C1: Open-Meteo, a draw) — the "real" setting's */
  weatherReal: WeatherState | null = null;
  /** where it comes from (realweather.ts) */
  weatherRealInfo: RealInfo | null = null;
  windHome: [number, number, number] | null = null;
  /** the wind now: its speed [m/s] and where it blows from [° from north] — for the displays */
  windNow: { speed: number; from: number } | null = null;
  /** the ground spoilers deployed at the touchdown, kept out through a bounce (piloting.ts) */
  groundSpoilers = false;
  /** when the wheels last touched [M of time] */
  rollSince = 0;
  /** when the wheels last left the ground [M of time] — back on them soon after: the same touchdown */
  offGround = Number.NEGATIVE_INFINITY;
  /** the gear's last forces (gear.ts): its legs' loads and compressions — none off the ground */
  gearLast: import("./gear").GearOut | null = null;
  /** the landing gear (PLAN-COCKPIT K4b): commanded down; its extension 0…1 (8 s each way — locked at 1);
   *  set from the flight's state at its first frame (down on the ground, up in the air); on the belly */
  gearDown = true;
  gearExt = 1;
  gearInit = false;
  onBelly = false;
  /** the take-off's run on the wheels and its first climb away (lowthrust.ts — the Ranger in the air) */
  takeoffRoll = false;
  /** the Lander's vertical start from its legs (lowthrust.ts): the heading it keeps, level, on its vectored thrust */
  liftOff: [number, number, number] | null = null;
  /** the gear's turn of the craft over the last frame, for the pilot's rates (motion.ts) */
  gearDw: [number, number, number] | null = null;
  /** on its own gear at the frame's start: the craft's whole turn integrated within the flight's
   *  sub-steps (motion.ts), not in one go before them — a frame's rotation at once sinks the stiff legs */
  turnOnGear = false;

  /**
   * On its wheels: the wings level on the ground, the nose between 3° down and 15° up (the tail on the
   * runway) — the pilot's turns in roll, and in pitch past those, stopped. `up`: the ground's normal,
   * camera-local components.
   */
  /** The runway an autopilot's landing rolls out on (its nose wheel steered along it), until stopped. */
  rollSite: Site | null = null;

  /** the A320's air and ground effects (src/a320/effects.ts: its vapour, its vortices, its tyres' smoke, the spray),
   *  the scene's time of their last step */
  a320Fx: import("./a320/effects").A320Fx | null = null;
  a320FxAt: number | null = null;
  /** the traffic airliners' own effects' memories (their tyres' spin-up…), by id — controller/computer.ts, PLAN-AEROPORT-AAA V14 */
  trafficFx = new Map<string, { fx: import("./a320/effects").A320Fx; at: number; drawnAt?: number }>();
  /** the engines' and the wingtips' condensation trails (contrails.ts), kept in the air */
  readonly contrails = new Contrails();
  contrailBuf = new Float32Array(MAX_SEGMENTS * SEG_FLOATS);
  /** this frame's trails' step (the replay's tape keeps it — game/replay.ts) */
  contrailStep: import("./contrails").ContrailStep | null = null;

  /** The flown craft's turn as flown — its axes now against last step's: its angular velocity (home)
   *  per M of the scene's time, eased (what it keeps turning at when left to coast). */
  spin: { ax: [Vec3, Vec3, Vec3]; t: number; w: Vec3 } | null = null;

  /** About the cabin: the camera's place (ship frame [m]; null: the pilot's seat), its velocity. */
  cabinCam: { eye: Vec3 | null; vel: Vec3 } = { eye: null, vel: [0, 0, 0] };

  /** Where the flown craft is docked (its first link): the port it holds and the flown craft's place — the
   *  station's camera's view while docked. */
  dockedView: { c: Vec3; a: Vec3; X: Vec3; sh: [Vec3, Vec3, Vec3]; A: [Vec3, Vec3, Vec3] } | null = null;

  /** The station's port camera over the docking (`__bh.film.stationOver` — a promo film's, Sam, 5 Dec 2026): `h` metres over the
   *  port on the station's zenith side, `ahead` metres out along its axis, straight down at the Earth, the axis across the picture;
   *  null: the port camera along its axis. */
  stationOver: { h: number; ahead: number } | null = null;

  lastContactMsg = 0;

  /** Docked to the station (directly, or through craft docked to it): the station carries the flown
   *  craft; a push of the engine or the thrusters undocks. */
  get docked() {
    return this.s.ship && (fleet.heldByStation() || !!this.netDocked);
  }
  /** True when the active craft is docked to another craft (fleet.links) or to a station. */
  get hasDockLink() {
    return this.docked || fleet.links.some((l) => l.a === fleet.active || l.b === fleet.active);
  }
  /** held to another player's craft (docs/PLAN-RESEAU.md R7, controller/docking.ts); where it held ours last */
  netDocked: NetDocked | null = null;
  netHostLast: { P: Pose; t: number; at: number } | null = null;

  /**
   * The docking autopilot (B, or the end of a rendezvous): what it docks to and its port, what it is
   * doing (for the HUD), the attitude it holds (local), the pilot's warp and the one it set, whether the
   * way to the port's axis is clear (and when that was last looked at).
   */
  dockAuto: {
    target: DockTarget;
    port: number;
    phase: string;
    att: { nose: Vec3; up: Vec3; rate?: Vec3 } | null;
    warp: number;
    set: number;
    corridor: boolean;
    final: boolean;
    blocked: boolean;
    checked: number;
    /** Commanded ring closing rate in the docking telemetry's rotating target frame [m/s]. */
    askedClosing?: number;
    /** the warp's step by the range (10, 5, 2, 1), held within a band (no flicker on a threshold); the warp
     *  now, eased to it, and the scene's time it was set at */
    warpStep?: number;
    warpNow?: number;
    warpT?: number;
    /** the station's waypoints on the approach (docking-guidance.ts DOCK_WAYPOINTS): which are still to hold, the one
     *  held and since when (the scene's time [M]) */
    wp?: { left: number[]; held: number | null; since: number };
    /** the Shuttle's way to the station (shuttle/rendezvous.ts): under it, turned over, round to the axis; the scene's time it was last
     *  stepped at [M]. Null: straight in */
    rdv?: (Rdv & { t: number }) | null;
    /** its thrusters pushing now, or coasting within their band */
    pulse?: boolean;
  } | null = null;

  /** Warp the pilot asked for, while the rails (or a glide) hold it lower (null: none held back). */
  warpWant: number | null = null;
  /** the warp the flight last wrote: the scene's warp changed by anything else (the settings, a
   *  script) is a new wish for the rails */
  warpSet = NaN;
  /** Under the pilot's warp authority (WARP: YOU), their warp while an autopilot's ceiling holds it
   *  lower: kept across the ceilings, given back once none holds it (null: none held). */
  hubWarpWant: number | null = null;
  /** the autopilots' ceilings on the warp, this frame — the lowest (null: none) */
  hubWarpLimit: number | null = null;
  /** the rails' ceiling on the warp, this frame (Infinity: none) */
  railsCap = Infinity;
  /** Why the rails hold the warp back (for the HUD), or "". */
  railsNote = "";

  planGen = 0;

  /** The mission previewed, adopted: into the plan (its in-flight re-aims with it). Why not, or null. */
  pendingMission: { gen: number; note: string; commit: () => void } | null = null;

  /** A rendezvous with the space station under way: its arrival's time; the re-aims each node had. */
  issGoal: { tArrive: number; refined: Map<ManeuverNode, number>; body: Body; point: RendezvousPoint } | null = null;

  lastRefine: { role: string; at: number; result: unknown } | null = null;

  /** A goal burn's estimate: the Δv the path still needs [c], when, at what was given then. */
  goalRem: { node: ManeuverNode; rem: number; at: number; done: number } | null = null;

  /** The pilot's own warp during a manoeuvre, auto warp off (null: not chosen yet). */
  nodeWarpWant: number | null = null;
  nodeWarpSet = NaN;
  /** A manoeuvre's warp, for the HUD: "" none executing; "auto"; "manual" (the pilot's); "held" (the
   *  pilot's held down to what the manoeuvre allows). */
  nodeWarp: "" | "auto" | "manual" | "held" = "";

  /** the planet the ship flies in the frame of (landing.ts), and its state there */
  local: { F: PlanetFrame; L: LocalState; key?: string } | null = null;
  /** a game just loaded: a craft at rest by the ground of one of Gargantua's worlds is put on it (landing.ts seatAtRest), once */
  seatLoaded = false;

  /**
   * The camera without the ship, near the worlds (settings.rotation): around a planet or a moon (drag:
   * about it, wheel: its distance), following one (its motion carried, the view free, the keys move
   * the camera), free (carried by the nearest body — within 40 of its radii — the keys fly), on a
   * tripod (fixed on the nearest body, turning with it, aiming at the target; drag: off it, keys: move
   * the tripod). The camera takes the body's velocity: its view is a co-moving observer's (Miller
   * runs at half the speed of light). Around the hole, the star, the mouth: the classic orbit.
   */
  rig = {
    on: false,
    key: "",
    ref: null as Body | null,
    /** camera − the body's centre [M] (follow, free) */
    off: [0, 0, 0] as Vec3,
    /** tripod: the place on the body's own axes (ours [M]; Gargantua's worlds: their frame's ξ) */
    fixed: null as Vec3 | null,
    /** tripod: its height over the ground [m] (none: 1.7 m — set by the up and down keys) */
    standH: undefined as number | undefined,
    /** tripod: the ground place a scene gave it (body, body-fixed [M]) — held over its first `steps` steps (the scene's
     *  anchors still settling re-fix it), dropped at the first move: from the camera's place it stood where the camera had
     *  drifted to by then (controller/rig.ts) */
    pin: null as { body: string; q: Vec3; steps: number } | null,
    /** tripod: the scenery and the stand it was last cleared against (controller/rig.ts: not read again while both hold) */
    clearOf: null as object | null,
    clearAt: "",
    /** the next placement a cut, not a turn from the aim before (a scene applied, a multiple exposure's frame) */
    cut: false,
    /** a tripod tracking a star or deep-sky object: its direction [unit, home frame] held at the view's centre as the sky turns (a
     *  telescope's mount); turned by the player, free again */
    star: null as Vec3 | null,
    /** metadata for the tracked sidereal target (name, catalog key, angular radius [rad]) */
    starName: "",
    starKey: "",
    starAng: 0,
    /** last sidereal target aimed, preserved after manual pan so "Recenter" can re-acquire it */
    lastSkyTarget: null as { key: string; name: string; v: Vec3; ang: number } | null,
    /** equatorial mount orientation: celestial North up instead of local horizon up */
    northUp: false,
    /** motorized sidereal tracking drive (compensates Earth/planet rotation while telescope is open) */
    siderealMount: true,
    /** the tripod's free view: its forward and up on the body's own axes (as offsets from its foot) */
    look: null as { f: Vec3; u: Vec3 } | null,
    lookKey: "",
    /** around: azimuth, elevation [°], the height above its surface [M] */
    az: 0,
    el: 20,
    alt: 1,
    yawOff: 0,
    pitchOff: 0,
    vel: [0, 0, 0] as Vec3,
    /** around: the keys' push eased (in, out, about), as the free camera's speed is — no start or stop in a frame */
    push: [0, 0, 0] as Vec3,
    dolly: 0,
    /** what the last placement was made from and wrote (the same again: nothing to redo) */
    stamp: "",
    /** where the last placement put the camera (moved since by something else: the rig starts afresh) */
    placed: "",
    /** a new behaviour or target: the view turned from where it looked to its new aim, eased (its
     *  orientation then, the blend's time) — no snap */
    turn: null as { q: [number, number, number, number]; t: number; T: number } | null,
    dt: 0,
  };

  /**
   * A low-thrust transfer (Crew engine): a simple guidance law that converges, not an optimum.
   * Around Gargantua, where its pull beats the engine: tangential spirals (prograde to climb,
   * retrograde to sink), circularizing between them; to meet a body on its circle (a planet, the
   * mouth), a parking circle 10 % off its radius, a drift until the phase is right, a last spiral onto
   * its circle, and the orbit / station-keeping autopilot for the final approach. Far out, where the
   * engine beats the hole (a > 3 M/r²): a spiral out to there, a wait until the body is on the same
   * side, and the straight flight of the orbit / approach autopilot (accelerate, then brake).
   */
  transfer: LowThrust | null = null;

  /** The autopilot's goal: the velocity to reach (local 3-velocity) and a feed-forward acceleration. */
  /** our universe: the free-fall path and the path through the nodes (Newtonian prediction) */
  ourFree: OurPath | null = null;
  ourFreeAt = 0;
  ourFreeKey = "";
  predicting = false;
  /** our universe: the mission the plan flies (its nodes re-aimed in flight), the planner at work */
  ourMission: OurMission | null = null;
  planBusy = false;
  /** what the last live prediction of the plan cost [ms] (it is refreshed less often when dear) */
  planCost = 0;
  /** hand-made nodes' far path (from the planner's worker): for which nodes, when; a request in flight */
  farPlan: { key: string; path: OurPath; at: number } | null = null;
  farBusy = false;
  /** the planner's own path, shown while the first burn is further than the map's prediction reaches */
  ourPlanned: OurPath | null = null;
  /** per node: the last re-aim (scene time), how many, one under way */
  refineState = new WeakMap<ManeuverNode, { at: number; n: number; pending: boolean }>();
  /** Gargantua's side: the corrections on the way to the mouth already aimed (plan.ts nodeBurn) */
  kerrAimed = new WeakSet<ManeuverNode>();
  ourPlan: OurPath | null = null;

  /** the navball's speed: in orbit (around the reference body) or relative to the target */
  speedMode: "orbit" | "target" = "orbit";

  /** (set by the planner of the side the ship is on: a node's burn as a local direction now) */
  nodeDirLocal: ((cam: ReturnType<typeof cameraFrame>, n: ManeuverNode) => Vec3 | null) | null = (cam, n) => {
    const nav = this.ourNav(cam);
    if (nav) {
      const d = nav.toRep(nodeDvHome(nav.X, nav.V, nav.t, n.dv));
      const l = Math.hypot(...d);
      return l > 0 ? lin(d, 1 / l, d, 0) : null;
    }
    if (cam.region !== "hole") return null;
    const d = dvLocal(cam.beta, n.dv);
    const l = Math.hypot(...d);
    return l > 0 ? lin(d, 1 / l, d, 0) : null;
  };

  /** where our universe's hover holds (home frame, relative to the reference body; low over a ground —
   *  ref "ground:<body>" —: body-fixed, and the heading it holds level) */
  ourAnchor: { ref: string; d: Vec3; heading?: Vec3 } | null = null;

  /**
   * Our universe's powered landing (lowthrust.ts landWant, descent.ts), its run: the body, its pad — a
   * site (the entry's handed over, a descent to one on an airless world), else the place under the craft
   * once it is slow (body-fixed [M]) —, the heading it holds level, the guidance's last command.
   */
  landRun: {
    body: string;
    site: Site | null;
    q: Vec3 | null;
    heading: Vec3 | null;
    cmd: DescentCmd | null;
    /** the braking begun low (descent.ts: no coasting again) */
    braking?: boolean;
    /** the landing point redesignated by the pilot (controller/spaceassist.ts, the LPD): where it was first, the
     *  scene's time of the last move [M], moved at all */
    q0?: Vec3 | null;
    lpdT?: number;
    moved?: boolean;
  } | null = null;
  /** the stick's redesignation of the landing point this frame (the LPD): forward, right (−1 … 1) */
  lpdIn: { fwd: number; right: number } | null = null;
  /** a crew's redesignation of the landing point (PLAN-VAISSEAUX K6 · ui/crew-exec.ts sp.lpd), taken at the landing's
   *  next step: a place on the body [°], or a shift over the ground (forward along the track, right) [m] */
  lpdOrder: { lat: number; lon: number } | { fwd: number; right: number } | null = null;
  /** the crew's two clocks taken together at the flight's start (ui/crew-space.ts: the time gone by on the Earth) */
  crewClock0: { t: number; tau: number; lastT: number; lastTau: number } | null = null;
  /** the powered landing's point this frame (home frame [M]), for the HUD's LPD marker */
  lpdPad: Vec3 | null = null;

  /**
   * Our universe's landing and take-off (the body of the sphere of influence, if it has a ground):
   *  - land: the powered descent's guidance (descent.ts) — to a pad, or here —, 0.8 m/s at touchdown;
   *  - take-off: up, turning towards the east (the way the ground turns) as it climbs, to the circular
   *    speed at a low orbit (~200 km on the Earth: above 12 scale heights of air), the speed through
   *    the air held to a drag of 30 % of the thrust (a gravity turn); then circularize.
   * The feed-forward holds the ship against its weight and the drag.
   */
  /**
   * The take-off's goal — the flight computer's LAUNCH and the hub's TAKE OFF fly the same: the orbit's
   * height [km] (null: the lowest safe, above the air), its inclination [°] (null: due east, the ground's
   * turn given for free).
   */
  launchGoal: { altKm: number | null; incDeg: number | null } = { altKm: null, incDeg: null };

  ourOrbitR: { body: string; r: number } | null = null;
  /** active Lagrange Halo orbit hold (controller/lowthrust.ts ourWant): target id, amplitude [m], phase0 [rad], branch */
  ourHalo: { target: string; azM: number; phase0: number; branch: 1 | -1 } | null = null;

  /** what the autopilots measured as they flew (our universe): the approach's, the hold's */
  hubNote: {
    left?: number;
    closing?: number;
    /** the closing rate the approach autopilot asks [m/s]: negative past the stand-off (backing off) */
    asked?: number;
    ttg?: number;
    stand?: number;
    name?: string;
    off?: number;
    drift?: number;
    /** the target's orbit, settled: the height it holds [m] */
    orbitAlt?: number;
  } = {};
  hubCache: { at: number; v: HubInfo | null; key?: string } | null = null;
  /** the take-off's record for its assistant (lowthrust.ts climbAssist): its pad (body-fixed unit), the
   *  path flown [downrange, height km], the peak dynamic pressure [Pa], the optimum path */
  climbRec: {
    id: string;
    pad: Vec3;
    trace: [number, number][];
    /** the trace's spacing [km], doubled as it is thinned */
    step?: number;
    qMax: number;
    profile: { pts: [number, number][]; ts: number[]; turn: number };
    /** begun on a runway (the Ranger's run and first climb): its optimum to be taken from where the climb
     *  proper begins */
    fromRun?: boolean;
  } | null = null;
  /** the burn's trace for its graph: the node it flies (its time), the Δv left against the time from it */
  burnTrace: { key: string; pts: [number, number][] } | null = null;

  /**
   * Our universe's circularization, its run: engaged by the pilot, a burn at the next apsis above the
   * air (the node autopilot flies it: its warp, its finite burn centred), then the trim; after a node
   * (`then: "circularize"`: a capture at its periapsis), the trim where it is. Null: not running.
   */
  ourCirc: {
    /** "await": circular, a Hohmann to the height asked being planned (heightGoal) */
    mode: "node" | "trim" | "await";
    where?: "ap" | "pe";
    altKm?: number;
    dv?: number;
    tNode?: number;
    spent0?: number;
    since?: number;
  } | null = null;

  /** the pilot's warp while our approach sets it (given back on arrival) */
  ourWarp: number | null = null;

  /** a saved game's deorbit, reloaded (game/tools.ts load): taken up as planned by the entry autopilot's
   *  next start, if its burn is still ahead — replanned from the burn's own moment, its pass was gone */
  entryResume: {
    tBurn: number;
    dv: number;
    trim: { t: number; dv: number } | null;
    plan: { heat: number; shield: number; g: number } | null;
  } | null = null;

  /** a mission into orbit, its capture done: the height it asked, for the circularization's last look —
   *  arrived more than a little off it (the aim's miss, a correction flown short), a Hohmann to it */
  heightGoal: { body: string; altKm: number } | null = null;
  /** launched for the station: its orbit round, the rendezvous follows (controller/ascent.ts → lowthrust.ts ourCircWant) */
  toStation = false;
  /** a launch abandoned for one turn: once its orbit is round, home to this runway (controller/aborts.ts) */
  onceHome: Site | null = null;

  runwayCache: { at: number; v: RunwayView | null; key?: string; geo?: RunwayGeo } | null = null;
  /** a hand-flown final's profile, frozen as its pull-up nears (the runway it is for) */
  manualFix: { site: string; fix: LandingFix } | null = null;
  /** the final's trace for its graph: the runway, the path flown [along km, height m] */
  glideTrace: { key: string; pts: [number, number][] } | null = null;

  futureCache: { at: number; key: string; v: FutureView | null } | null = null;
}

// The controller's methods by domain, in src/controller/ (put on its prototype here, once): rotation
// (orbiting, free look, pointer, keys), lens (and the telescope), motion (free flight, gravity: the
// integrators), piloting (the holds, the autopilots, entry and landing), computer (the flight
// computer's operations), fleet, docking, plan (rails, nodes, burns), planet (Gargantua's worlds' frame),
// rig (the mounts, the ship's views), lowthrust (and the views the HUD reads), journey (the wormhole).
installRotation(CameraController);
installLens(CameraController);
installMotion(CameraController);
installRelease(CameraController);
installGuidance(CameraController);
installPiloting(CameraController);
installComputer(CameraController);
installFleet(CameraController);
installDroneFlight(CameraController);
installHeliFlight(CameraController);
installHeliAids(CameraController);
installHeliTask(CameraController);
installHeliNet(CameraController);
installDroneRace(CameraController);
installDroneLesson(CameraController);
installDocking(CameraController);
installPlan(CameraController);
installPlanet(CameraController);
installRig(CameraController);
installLowthrust(CameraController);
installJourney(CameraController);
installTelemetry(CameraController);
installSpectator(CameraController);
installJet(CameraController);
installFormation(CameraController);
installIntercept(CameraController);
installOrders(CameraController);
installWingmen(CameraController);
installAirfleet(CameraController);
installAssign(CameraController);
installSpi(CameraController);
installDamage(CameraController);
installEject(CameraController);
installA320Tanker(CameraController);
installTexaco(CameraController);
installWarAuto(CameraController);
installTraffic(CameraController);
installSeaTraffic(CameraController);
installCarriers(CameraController);
installDeckland(CameraController);
installRunwayTakeoff(CameraController);
installTrap(CameraController);
installQuals(CameraController);
installAerobatics(CameraController);
installRadar(CameraController);
installSpacePic(CameraController);
installTdc(CameraController);
installOwnTrack(CameraController);
installFplan(CameraController);
installChallenge(CameraController);
installCombat(CameraController);
installMission(CameraController);
installIls(CameraController);
installApproach(CameraController);
installAssistLevel(CameraController);
installPilotCmd(CameraController);
installSpaceAssist(CameraController);
installStationKeep(CameraController);
installSpaceGuard(CameraController);
installRing(CameraController);
installRefuel(CameraController);
installHoleEndurance(CameraController);
installCraftPanel(CameraController);
installSystems(CameraController);
installPhaseReports(CameraController);
installSpaceCourse(CameraController);
installSpaceChallenge(CameraController);
installSpaceMission(CameraController);
installGcas(CameraController);
installJetModes(CameraController);
installAar(CameraController);
installCopilot(CameraController);
installCourse(CameraController);
installReplay(CameraController);
installInstructor(CameraController);
installNetcraft(CameraController);
installStovl(CameraController);
installA320(CameraController);
installShuttle(CameraController);
installShuttleProp(CameraController);
installOrbiter(CameraController);
installArm(CameraController);
installStarTrack(CameraController);
installShuttleAuto(CameraController);
installLaunchpad(CameraController);
installAscent(CameraController);
installA320Ap(CameraController);
installA320Assist(CameraController);
installA320Ground(CameraController);
installA320Taxi(CameraController);
installCine(CameraController);
installCamRig(CameraController);
installTravel(CameraController);
installVoyager(CameraController);
installCineVoyage(CameraController);
installSubjectCam(CameraController);

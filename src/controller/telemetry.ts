// The CameraController — telemetry: the one view of the flight every display reads (FlightInfo).
// (Its methods, out of controls.ts: installed on its prototype — `this` the controller.)
import type { CraftPanel } from "../game/craftpanel";
import { ground } from "./gcas";
import { distM } from "../game/mission";
import { avionicsData } from "../f35/cockpit";
import { enuToCam } from "./combat";
import { sensed } from "../radar/picture";
import type { JetModes } from "../game/jet";
import { blToCartesian, cameraFrame } from "../camera";
import { horizon, isco, photonOrbits, type Vec3 } from "../physics";
import { bodyCentre, bodyVelocity, ourTarget } from "../targeting";
import { fromZamo } from "../geodesic";
import { fuelOn, type tank } from "../engine";
import { toU, type Auto, type Director } from "../pilot";
import type { ManeuverNode } from "../maneuver";
import { shipToCamera } from "../mounts";
import { fleet } from "../fleet";
import { isSpacecraft, VESSELS } from "../vessels";
import { sphericalFrame } from "../wormhole";
import { OUR_BODIES, repToHomeVec } from "../system/our-side";
import { groundVelocity } from "../system/our-surface";
import { dockClosingMark, nominalDockClosing } from "../docking-guidance";
import { solarBody } from "../system/solar";
import type { OurPath } from "../system/our-predict";
import { station } from "../system/iss";
import { M_METRES } from "../units";
import { cross, dot as dot3, lin, sub as sub3 } from "../math/vec3";

import type { CameraController, DockInfo, HubInfo } from "../controls";
import type { Hold } from "../pilot";
import type { M3, V3 } from "../mounts";
import type { Settings, Target } from "../settings";
import type { PlanPath } from "../maneuver";
import type { VesselId } from "../vessels";
import { add3 } from "./util";
import { tunnelEntrySide, wormholeMapPose, type WormholeMapPose } from "../system/wormhole-map";
import { mouth, tunnelState } from "../wormhole";
import type { WormholePath } from "../system/wormhole-predict";

/** A direction in camera coordinates (x right, y up, z forward), unit; null when undefined. */
type Dir = Vec3 | null;

/**
 * Everything the flight displays read, for one frame (the HUD, the flight computer, the map, the
 * sound, the renderer's re-entry glow, the game's status and tools). Directions are in camera
 * coordinates; distances in M (the hole's mass) unless said otherwise.
 */
/** A track of the picture in the view (PLAN-RADAR-AAA RD9): on the camera's axes, its figures for the selection's card. */
export interface PicView {
  id: string;
  name: string;
  type: string;
  kind: string;
  iff: string;
  side: string;
  cam: Vec3 | null;
  /** its range [m], its altitude [m over the sea], its bearing [rad from north], its aspect [rad: 0 its tail to us, + its
   *  right side], the closing speed [m/s] */
  dist: number;
  alt: number;
  brg: number;
  aspect: number | null;
  closing: number;
  locked: boolean;
  selected: boolean;
}

export interface FlightInfo {
  // ---- where, and the spacetime there
  region: "hole" | "throat";
  /** Boyer–Lindquist r, θ, φ (the hole's side) */
  r: number;
  theta: number;
  phi: number;
  /** the wormhole's proper distance ℓ, and its normal */
  ell: number;
  n: Vec3;
  /** speed (relative to the ZAMO, or to the body of the sphere of influence on our side; to the
   *  target when the navball is set so) [c], its Lorentz factor, dτ/dt */
  speed: number;
  gamma: number;
  dtau: number;
  /** the geodesic's constants: energy, angular momentum, Carter's Q (NaN off the hole's side) */
  E: number;
  L: number;
  Q: number;
  spin: number;
  /** the radial 3-velocity (> 0 outwards) */
  vr: number;
  /** the hole's radii: the horizon, the ISCO, the prograde photon orbit; inside the ergosphere */
  rH: number;
  isco: number;
  photon: number;
  ergo: boolean;
  // ---- the engine and the pilot
  /** the autopilot's target speed, if any — in the frame the speed tape reads (our side: relative to the
   *  reference body, like `speed`; Gargantua's: to the ZAMO); its remaining |ΔU| */
  wantSpeed: number;
  /** our side: the target speed over the ground (the SRF tape's), and relative to the target (the TGT tape's) */
  wantGround?: number;
  /** our side: target airspeed through the local wind [c] */
  wantAir?: number;
  wantTarget?: number;
  dv: number;
  accel: number;
  throttle: number;
  /** Throttle lever, independent of engine spool-down and RCS acceleration. */
  throttleLever?: number;
  sas: boolean;
  /** a spacecraft's level of assistance (controller/spaceassist.ts), the RCS holding the drift near a craft */
  spaceAssist?: string;
  spaceDrift?: boolean;
  rcsTranslate?: boolean;
  /** another player's craft, followed (controls.ts followsOther): no alarm of ours on it */
  followed?: boolean;
  /** its pilot, or its crew, gone by the seat or the hatch: no warning to anyone on its way down */
  left?: boolean;
  /** the spacecraft's systems: consumables, failures (controller/systems.ts) */
  systems?: import("./systems").SystemsInfo | null;
  /** the flown aircraft's damage by zones (controller/damage.ts, PLAN-GUERRE-AAA W4); null: untouched */
  damage?: ReturnType<import("../controls").CameraController["damageInfo"]>;
  /** the flown craft's docking port's axis, seen from the eye (camera coordinates): the COAS's boresight */
  dockBore?: Vec3 | null;
  /** the spacecraft's own panel (game/craftpanel.ts): the Lander's descent, the Endurance's mothership's */
  craftPanel?: CraftPanel | null;
  /** the Lander's landing radar (radar/landing.ts — PLAN-RADAR-AAA, RD4's leftover): its locks, its figures */
  landRadar?: import("../radar/landing").LandingRadarOut | null;
  /** the Endurance's ring: its turn [rpm], the weight in its modules [g], the turn asked (controller/ring.ts) */
  ring?: { rpm: number; g: number; asked: number | null } | null;
  /** the powered landing's point (the LPD): seen from the eye (camera coordinates), its distance [m], redesignated */
  lpd?: { dir: Vec3 | null; dist: number; moved: boolean } | null;
  /** a spacecraft's protections: what they foresee (controller/spaceguard.ts) */
  spaceGuard?: import("./spaceguard").SpaceGuard | null;
  /** what holds the rails' warp back ("": nothing) */
  railsNote: string;
  rollAlign: boolean;
  hold: Hold;
  auto: Auto;
  /** the autopilots assisted (the pilot flies, their commands the HUD's cue), and the cue this frame */
  assist: boolean;
  director: Director | null;
  /** the body rates */
  omega: V3;
  properTime: number;
  landed: boolean;
  /** the body landed on */
  landedOn: Target | null;
  /** the ship's axes (camera coordinates) */
  S: M3;
  dirs: {
    prograde: Dir;
    retrograde: Dir;
    radialOut: Dir;
    radialIn: Dir;
    normal: Dir;
    antinormal: Dir;
    target: Dir;
    burn: Dir;
    maneuver: Dir;
    /** velocity relative to the target (approach, docking) */
    tgtPrograde: Dir;
    tgtRetrograde: Dir;
    /** the station's nearest docking port, seen from the eye */
    dock: Dir;
    /** near a world (ours, or one of Gargantua's): the local vertical and its north (the horizon,
     *  the pitch ladder, the heading) — at any height in its sphere */
    up: Dir;
    north: Dir;
    /** near the ground: the velocity over it, its horizontal part's direction (the drift) */
    drift: Dir;
  };
  /** the engine and the tank */
  /** (an aircraft's turbofan: `fuel` its tank's share — fraction, empty; `jet` its fuel [kg], full [kg]) */
  engine: {
    kind: Settings["engine"];
    max: number;
    fuel: ReturnType<typeof tank> | null;
    jet?: { kg: number; full: number; bingo?: number } | null;
  };
  /** the helicopter flown (controller/heliflight.ts heliNow): its torque, its rotor, its fuel, what it holds; null: none */
  heli: ReturnType<CameraController["heliNow"]>;
  speedMode: CameraController["speedMode"];
  precision: boolean;
  // ---- the map: position, velocity, nose and view (flat map: the hole's frame, or our home frame)
  /** Dedicated display pose; never fed back into orbital/docking physics. */
  map: WormholeMapPose | null;
  wormholePath: WormholePath | null;
  wormholePredictionError: string | null;
  X: Vec3 | null;
  V: Vec3 | null;
  nose: Vec3 | null;
  look: Vec3 | null;
  /** the free-fall path ahead (the hole's side) */
  path: CameraController["path"];
  /** the camera's mount on the craft, moving between two */
  mount: string;
  moving: boolean;
  // ---- the plan
  /** the orbit's angle to each goal's plane [°] */
  planes: ReturnType<CameraController["planeOffsets"]>;
  /** the flight plan: nodes, the path through them, the executing burn (or a low-thrust transfer) */
  plan: {
    nodes: ManeuverNode[];
    path: PlanPath | null;
    note: string;
    burning: boolean;
    done: number;
    now: number;
    lowThrust: string | null;
  } | null;
  /** our universe: the free-fall path and the path through the nodes */
  ourFree: OurPath | null;
  ourPlan: OurPath | null;
  /** the planner at work (our universe) */
  planBusy: boolean;
  /** a mission's target at its periapsis time (the map marks where it will be) */
  ourArrive: { body: string; t: number } | null;
  /** the flight computer's previewed operation and its path, before it is executed */
  cand: CameraController["fcCand"];
  /** about one of Gargantua's worlds: the ground tracks, free and previewed, on its turning axes */
  localGround: { ahead: Vec3[] | null; cand: Vec3[] | null; plan: Vec3[] | null } | null;
  localPlan: ReturnType<CameraController["localPlanNow"]>;
  /** the hub's card: the autopilot flying, its phase, figures, prediction */
  hub: HubInfo | null;
  // ---- near a world
  /** its frame's figures (landing.ts) */
  surface: ReturnType<CameraController["surfaceInfo"]>;
  air: ReturnType<CameraController["airInfo"]>;
  /** the straight flight path's seconds to the ground (our worlds, low; Infinity else — game/gpws.ts) */
  terrainAhead: number;
  /** the Space Shuttle's climb under way (controller/ascent.ts) */
  launch: ReturnType<CameraController["ascentNow"]>;
  /** the jet's systems (plane mode, in the air — game/jet.ts): the altitude over the sea [m], the throttle,
   *  the modes engaged */
  jet: { alt: number; throttle: number; modes: JetModes; lit: { ap: boolean; athr: boolean; nav: boolean } } | null;
  /** a plane's flight plan (controller/fplan.ts): the active waypoint's name, its bearing [° true], its distance [m], NAV engaged */
  nav: { name: string; brg: number; dist: number; on: boolean } | null;
  /** a mission's cue (controller/mission.ts missionCue — P2): its objective's name, its bearing [° true], its
   *  distance [m], its height over ours [m] (the Earth's curve counted) */
  msn: { name: string; brg: number; dist: number; dz: number } | null;
  /** an ILS approach (controller/ils.ts — P4): the runway, the needles [dots], the distance [km], its phase */
  ils: ReturnType<CameraController["ilsInfo"]>;
  /** the flight director (controller/ils.ts flightDirector — PLAN-APPROCHES AP7b): the path's angle and the bank asked, their
   *  gaps [rad]; null: none */
  fd: ReturnType<CameraController["flightDirector"]>;
  /** the beginner's ring (controller/assistlevel.ts — A1): the heading and the flight path it asks [rad] */
  aimRing: { hdg: number; gamma: number } | null;
  /** the protections (controller/gcas.ts — A2): the fly-up flying, the ground near (the recovery within twice its
   *  margin), an escape from another aircraft */
  gcas: { flyUp: boolean; near: boolean; escape: string | null } | null;
  /** the relief about us for the radar's scope (the F-35 over the Earth): where we are, our heading [rad] and height
   *  [m over the sea], the ground's height at a place [m] (controller/gcas.ts's cache) */
  relief: { lat: number; lon: number; hdg: number; alt: number; at: (lat: number, lon: number) => number } | null;
  /** the approach engaged or chosen, drawn on the scope (PLAN-APPROCHES AP5: controller/approach.ts approachMapData) */
  appr: import("../world/approach-draw").MapApproach | null;
  /** the F-35's avionics' status (f35/cockpit.ts avionicsData), null: not the F-35 */
  avionics: ReturnType<typeof avionicsData> | null;
  /** a challenge flown: its banner, its next gates (controller/challenge.ts) */
  chal: ReturnType<CameraController["challengeHud"]>;
  /** the F-35's radar: its picture and its lock (controller/radar.ts) */
  radar: (ReturnType<CameraController["radarHud"]> & { lock?: { cam?: Vec3 | null; collCam?: Vec3 | null } | null }) | null;
  /** the tactical picture's tracks the sensors hold, on the camera's axes — what a click in the view selects; the one
   *  selected with its BRAA (PLAN-RADAR-AAA RD9) */
  pic: PicView[] | null;
  /** a spacecraft's sensors' tracks (PLAN-RADAR-AAA RD4 — controller/spacepic.ts) */
  spacePic: import("../radar/space").SpaceTrack[] | null;
  /** the designation cursor on the HUD's scope (input/tdc.ts) */
  tdc: { x: number; y: number } | null;
  /** the TCAS's most urgent advisory (PLAN-RADAR-AAA RD4 — ui/hud/symbology.ts drawTcas) */
  tcas: import("../ui/hud/symbology").SymInfo["tcas"];
  /** the pilot's eyes and body (game/gstrain.ts) */
  body: { grey: number; black: number; red: number; strain: number; gloc: boolean; felt: number };
  /** an aerobatic figure flown: its banner, its cue, its entry, its guide, its result (controller/aerobatics.ts) */
  aero: ReturnType<CameraController["aeroHud"]>;
  /** a fight flown: its targets, missiles, lead, zone, warnings (controller/combat.ts) */
  combat: ReturnType<CameraController["combatHud"]>;
  /** the air refuelling's cues (controller/aar.ts) */
  aar: ReturnType<CameraController["aarHud"]>;
  /** the F-35B's STOVL mode (controller/stovl.ts): on, converted 0…1, the nozzle's swivel 0…1, the hover law
   *  flying, the vertical speed it holds [m/s], too heavy to hover */
  stovl: { on: boolean; conv: number; swivel: number; hover: boolean; vz: number; heavy: boolean } | null;
  /** the gear (down, its extension 0…1), the flaps (0, 0.5, 1), the air brake (0…1): the Approach HUD's */
  gear: { down: boolean; ext: number; flaps: number; brake: number };
  entry: ReturnType<CameraController["entryInfo"]>;
  // ---- the target
  /** the selected target: distance (centre to centre, flat map) and range rate (> 0: receding) */
  target: Target;
  targetDist: number;
  targetRate: number;
  /** our universe's target: its place [M, home frame] (the crew's map draws a station, a craft — ui/crew-space.ts) */
  targetPos?: Vec3 | null;
  /** our universe: the body of the sphere of influence, the altitude above it [M], the radial speed,
   *  the closest approach to the target on straight lines (distance over its surface, in) */
  ref: string | null;
  ourAlt: number;
  ourVr: number;
  ourCa: { d: number; t: number } | null;
  // ---- docking and the fleet
  /** the docking aid (the station near), or null */
  dock: DockInfo | null;
  dockClosingMark?: "warn" | "bad" | null;
  /** the docking's guide for the HUD: lateral offset and drift [m, m/s], the port's axis, gates
   *  along it (camera coordinates) */
  dockGuide: { lat: Vec3; latRate: Vec3; axis: Vec3; gates: { d: Vec3; r: number; k: number }[] } | null;
  /** the docking autopilot's phase ("": off) */
  dockPhase: string;
  /** what the flown craft is docked to (its own links) */
  links: { title: string; port: string; fuel?: number | null }[];
  /** the flown craft's propellant, its tank's share (null: not counted) */
  ownFuel?: number | null;
  /** the craft flown, and those docked to it; the assembly's mass [kg] */
  vessel: VesselId;
  assembly: VesselId[];
  mass: number;
}

declare module "../controls" {
  interface CameraController {
    flightInfo: typeof flightInfo;
  }
}

/** Everything the flight displays show, for this frame. */
function flightInfo(this: CameraController): FlightInfo {
  const s = this.s;
  const cam = cameraFrame(s);
  const a = s.spin;
  const S = this.shipMatrix();
  const C = (v: Vec3 | null): Vec3 | null => v && [dot3(v, cam.right), dot3(v, cam.up), dot3(v, cam.fwd)];
  const speed = Math.hypot(...cam.beta);
  const pro = speed > 1e-6 ? lin(cam.beta, 1 / speed, cam.beta, 0) : null;
  const R = this.radialOut(cam);
  const hz = this.horizonAxes(cam);
  let normal: Vec3 | null = null;
  if (R && pro) {
    const n = cross(R, pro);
    const l = Math.hypot(...n);
    if (l > 1e-6) normal = lin(n, 1 / l, n, 0);
  }
  const info: FlightInfo = {
    region: cam.region,
    r: cam.r,
    theta: cam.theta,
    phi: cam.phi,
    ell: cam.ell,
    n: cam.n,
    speed,
    gamma: cam.gamma,
    dtau: cam.region === "hole" ? cam.zamo.alpha / cam.gamma : 1 / cam.gamma,
    E: NaN,
    L: NaN,
    /** Carter constant, the spin (for the effective potential), radial 3-velocity (> 0 outwards) */
    Q: NaN,
    spin: a,
    vr: cam.region === "hole" ? cam.beta[0] : NaN,
    /** the autopilot's target speed (relative to the ZAMO), if any */
    wantSpeed: this.lastWant && this.pilot.auto !== "none" ? Math.hypot(...this.lastWant.beta) : NaN,
    rH: horizon(a),
    isco: isco(a),
    photon: photonOrbits(a).pro,
    ergo: cam.region === "hole" && cam.r < 1 + Math.sqrt(Math.max(0, 1 - a * a * Math.cos(cam.theta) ** 2)),
    accel: this.pilot.accel,
    throttleLever: this.pilot.throttle,
    // (the entry autopilot's own throttle — its burns, a missed approach's climb —: what fired)
    throttle:
      this.pilot.auto !== "none" && this.pilot.burn
        ? this.pilot.accel / Math.max(this.thrustMax(), 1e-12)
        : this.pilot.auto === "entry"
          ? this.pilot.fired.throttle
          : this.pilot.throttle,
    // (the SAS flown: the level's when it imposes one)
    sas: this.spaceRate ? this.spaceRate.law === "damped" : this.pilot.sas,
    spaceAssist: isSpacecraft(fleet.active) ? this.assistLevel() : undefined,
    spaceDrift: this.spaceDrift,
    rcsTranslate: this.rcsMode === "translate" && isSpacecraft(fleet.active),
    spaceGuard: this.spaceGuard ?? null,
    ring: this.ringInfo(),
    craftPanel: null,
    systems: this.systemsInfo(),
    followed: this.followsOther,
    left: !!this.ejection,
    damage: this.damageInfo(),
    /** what holds the rails' warp back ("" : nothing) */
    railsNote: this.railsNote,
    rollAlign: this.pilot.rollAlign,
    hold: this.pilot.hold,
    auto: this.pilot.auto,
    assist: this.pilot.assist,
    director: this.pilot.director,
    omega: this.pilot.omega,
    properTime: this.properTime,
    // (the drone flown — PLAN-DRONE-SIM-AAA —: landed while its frame touches the ground, its own contact — drone/flight.ts —, the
    // controller's `landed` left to the craft it flies: set down on a runway from a landed jet, it had read as a lift-off)
    // (only the drone flown: one left parked on the ground — DS2f — says nothing of the craft flown)
    landed: this.landed || (this.flownDrone() && !!this.droneRun?.flight.onGround) || !!this.flownHeli()?.onGround,
    /** the body landed on */
    landedOn:
      this.landed || (this.flownDrone() && this.droneRun?.flight.onGround) || this.flownHeli()?.onGround
        ? (this.nearestBody(blToCartesian(cam.r, cam.theta, cam.phi), this.nowTime()) ?? null)
        : null,
    // directions in camera coordinates, and the ship's axes
    S,
    dirs: {
      prograde: C(pro),
      retrograde: C(pro && lin(pro, -1, pro, 0)),
      radialOut: C(R),
      radialIn: C(R && lin(R, -1, R, 0)),
      normal: C(normal),
      antinormal: C(normal && lin(normal, -1, normal, 0)),
      // (the F-35 flown: no planet to aim at — its targets are its radar's)
      target: isSpacecraft(fleet.active) ? C(this.targetDir(cam)) : null,
      burn: C(this.pilot.burn),
      maneuver: C(this.maneuverDir(cam)),
      // velocity relative to the target (approach, docking)
      tgtPrograde: null,
      tgtRetrograde: null,
      /** the station's nearest docking port, seen from the eye */
      dock: null,
      /** near a world (ours, or one of Gargantua's): the local vertical and its north (the horizon,
       *  the pitch ladder, the heading) — at any height in its sphere */
      up: C(hz?.up ?? null),
      north: C(hz?.north ?? null),
      /** near the ground: the velocity over it, its horizontal part's direction (the drift) */
      drift: this.driftDir(cam, C),
    },
    // flat-map position, velocity and nose (black hole's frame), for the map
    map: null,
    wormholePath: this.wormholePath,
    wormholePredictionError: this.wormholePredictionError,
    X: null,
    V: null,
    nose: null,
    path: this.path,
    /** the camera's view direction (flat map), the autopilot's remaining velocity change |ΔU| */
    look: null,
    dv: this.lastWant && this.pilot.auto !== "none" ? Math.hypot(...sub3(toU(this.lastWant.beta), toU(cam.beta))) : NaN,
    mount: s.shipMount,
    moving: this.mountAnim !== null,
    /** the flight plan: nodes, the path through them, the executing burn */
    /** the orbit's angle to each goal's plane [°] */
    planes: this.planeOffsets(),
    plan: this.plan.nodes.length
      ? {
          nodes: this.plan.nodes,
          path: this.refreshPlan(),
          note: this.plan.note,
          burning: this.nodeBurning,
          done: this.nodeDone,
          now: this.nowTime(),
          lowThrust: null,
        }
      : this.transfer
        ? {
            nodes: [],
            path: null,
            note: this.transfer.note ?? "",
            burning: this.pilot.auto === "transfer" && this.pilot.accel > 0,
            done: 0,
            now: this.nowTime(),
            lowThrust: this.transfer.stage,
          }
        : null,
    /** near a planet: its frame's figures (landing.ts) */
    surface: this.surfaceInfo(),
    air: this.airInfo(),
    terrainAhead: this.local || this.ejection ? Infinity : this.terrainAheadNow(),
    launch: this.ascentNow(),
    gear: { down: this.gearDown, ext: this.gearExt, flaps: this.airFlight.cfg.flaps ?? 0, brake: this.airBrake },
    jet: (() => {
      // (in the air, however it is flown: the Atmosphere HUD's figures — its modes engage in plane mode only)
      const f = this.jetFigures();
      if (!f) return null;
      const m = this.jetModes;
      // (its lamps: the A320's flight management's — the F-35's modes stay empty in it, its AP and A/THR dark in the top bar, 29 Dec 2026)
      const F = fleet.active === "a320" ? this.a320Fmgc : null;
      const lit = F
        ? { ap: F.ap1 || F.ap2, athr: F.athr, nav: F.lat === "NAV" }
        : { ap: m.alt !== null || m.hdg !== null, athr: m.spd !== null, nav: this.nav.on.l || this.nav.on.v };
      return { alt: f.h, throttle: this.pilot.engineNow, modes: { ...m, lnav: this.nav.on.l, vnav: this.nav.on.v }, lit };
    })(),
    chal: this.challengeHud(C),
    // (the F-35's radar: its picture, its lock — the lock on the camera's axes for its designation box)
    radar: (() => {
      const R = this.radarHud();
      if (!R?.lock) return R;
      const M = enuToCam(this, C);
      const k = R.lock.icpt.coll;
      return {
        ...R,
        lock: { ...R.lock, cam: M ? M(R.lock.r) : null, collCam: M && k ? M([k[0]! * 5000, k[1]! * 5000, k[2]! * 5000]) : null },
      };
    })(),
    // (a spacecraft's sensors — RD4 —: its tracks on its LVLH axes)
    spacePic: this.spacePic?.tracks ?? null,
    // (the designation cursor on the HUD's scope — constat 29)
    tdc: this.tdc.on && this.tdc.screen?.kind === "scope" ? { x: this.tdc.x, y: this.tdc.y } : null,
    // (the TCAS's most urgent advisory — RD4 —: every craft in the air; the intruder's place on the camera's axes)
    tcas: (() => {
      const a = this.tcas.find((x) => x.level === "TA" || x.level === "RA");
      const T = a ? this.picture?.byId.get(a.id) : undefined;
      if (!a || !T) return null;
      const M = enuToCam(this, C);
      return {
        level: a.level as "TA" | "RA",
        sense: a.sense,
        name: T.name,
        dist: Math.hypot(...T.rt),
        dh: T.rt[2],
        tau: a.tau,
        cam: M ? M(T.rt) : null,
      };
    })(),
    // (the picture's tracks in the view: clicked to select — PLAN-RADAR-AAA RD9 —, the selected one's figures)
    pic: (() => {
      const P = this.picture;
      if (!P || !this.airFlight.inAir) return null;
      const M = enuToCam(this, C);
      if (!M) return null;
      const out: PicView[] = [];
      const ov = P.fix;
      for (const T of P.tracks) {
        if (!sensed(T) || T.kind === "flare" || T.kind === "chaff") continue;
        const d = Math.hypot(...T.r);
        if (d > 120_000 && T.id !== this.pictureSelected) continue;
        const sel = T.id === this.pictureSelected;
        // (its bearing, its aspect — the angle off its tail to us —, the closing speed)
        const brg = (Math.atan2(T.r[0], T.r[1]) + 2 * Math.PI) % (2 * Math.PI);
        const sp = Math.hypot(T.v[0], T.v[1]);
        const aspect = sp > 3 ? Math.atan2(-T.r[0] * T.v[1] + T.r[1] * T.v[0], -(T.r[0] * T.v[0] + T.r[1] * T.v[1])) : null;
        const own = this.radarFix(true)?.own.v ?? [0, 0, 0];
        const closing = -((T.v[0] - own[0]) * T.r[0] + (T.v[1] - own[1]) * T.r[1] + (T.v[2] - own[2]) * T.r[2]) / Math.max(d, 1);
        out.push({
          id: T.id,
          name: T.name,
          type: T.type,
          kind: T.kind,
          iff: T.iff,
          side: T.side,
          cam: M(T.r),
          dist: d,
          alt: ov.alt + T.r[2],
          brg,
          aspect,
          closing,
          locked: T.locked,
          selected: sel,
        });
        if (out.length >= 64 && !sel) break;
      }
      return out;
    })(),
    // (the pilot's eyes and body: the grey-out, the black-out, the red-out, the straining, G-LOC)
    body: (() => {
      const B = this.gStrain;
      return { grey: B.grey, black: B.black, red: B.red, strain: B.strain, gloc: B.gloc, felt: B.felt };
    })(),
    aero: this.aeroHud(),
    avionics: fleet.active === "f35" ? avionicsData(this, s) : null,
    combat: this.combatHud(C),
    aar: this.aarHud(C),
    nav: (() => {
      const N = this.nav,
        o = N.last.l;
      const w = o ? N.route.wps[o.active] : undefined;
      return w && o ? { name: w.name, brg: (o.brg * 180) / Math.PI, dist: o.dist, on: N.on.l } : null;
    })(),
    msn: (() => {
      // (a helicopter's exercise, the same: where its step leads — controller/helitask.ts)
      const m = this.mission ? this.missionCue() : this.heliTaskCue();
      const g = m ? this.geoNow() : null;
      if (!m || !g) return null;
      const D = Math.PI / 180;
      const y = Math.sin((m.lon - g.lon) * D) * Math.cos(m.lat * D);
      const x = Math.cos(g.lat * D) * Math.sin(m.lat * D) - Math.sin(g.lat * D) * Math.cos(m.lat * D) * Math.cos((m.lon - g.lon) * D);
      const dist = distM(g, m);
      return { name: m.name, brg: (Math.atan2(y, x) / D + 360) % 360, dist, dz: m.alt - g.alt - (dist * dist) / (2 * 6_371_008.8) };
    })(),
    // (the A320's approach too — its FMGC's: PLAN-APPROCHES AP6, the crew saw none)
    ils: this.ilsRun || this.a320App ? this.ilsInfo() : null,
    fd: this.ilsRun || fleet.active === "a320" ? this.flightDirector() : null,
    aimRing: this.aimRing ? { ...this.aimRing } : null,
    relief: (() => {
      // (under a radar's scope in the air: the F-35's, the Ranger's nose radar's)
      if (!this.airRadar()) return null;
      const g = this.geoNow();
      const hd = (this.attitudeNow() as { heading?: number }).heading;
      return g ? { lat: g.lat, lon: g.lon, hdg: hd !== undefined && Number.isFinite(hd) ? hd : g.track, alt: g.alt, at: ground } : null;
    })(),
    appr: this.airRadar() && this.s.approachPathOnMap ? this.approachMapData() : null,
    gcas: this.gcas
      ? { flyUp: this.gcas.flyUp, near: this.gcas.clear < 2 * this.gcas.margin, escape: this.gcas.escape?.name ?? null }
      : null,
    entry: this.entryInfo(),
    stovl:
      fleet.active === "f35" && (this.stovl.on || this.stovl.conv > 0)
        ? {
            on: this.stovl.on,
            conv: this.stovl.conv,
            swivel: this.stovl.swivel,
            hover: this.stovl.hover,
            vz: this.stovl.vz,
            heavy: this.stovl.heavy,
          }
        : null,
    heli: this.heliNow(),
    /** the engine and the tank */
    engine: (() => {
      const V = VESSELS[fleet.active];
      if (!V.turbofan) return { kind: s.engine, max: this.thrustMax(), fuel: fuelOn(s) ? this.tankNow() : null, jet: null };
      const full = V.fuelKg ?? 0;
      const kg = fleet.fuel[fleet.active] ?? full;
      const fraction = full > 0 ? kg / full : 0;
      return {
        kind: s.engine,
        max: this.thrustMax(),
        fuel: { budget: 0, left: 0, dvLeft: 0, fraction, empty: kg <= 0 },
        // (the bingo: the flight plan's — the fuel home with its reserve —, else a fifth of full)
        jet: { kg, full, bingo: this.routeBingo() ?? 0.2 * full },
      };
    })(),
    /** the selected target: distance (centre to centre, flat map) and range rate (> 0: receding) */
    target: s.target,
    targetDist: NaN,
    targetRate: NaN,
    /** our universe: the body of the sphere of influence, the altitude above it [M] and the radial speed */
    ref: null,
    ourAlt: NaN,
    ourVr: NaN,
    ourCa: null,
    /** the docking aid (the station near), or null */
    dock: null,
    /** the docking's guide for the HUD: lateral offset and drift [m, m/s], the port's axis, gates
     *  along it (camera coordinates) */
    dockGuide: null,
    /** what the flown craft is docked to (its own links) */
    links: [],
    /** the craft flown, and those docked to it; the assembly's mass [kg] */
    vessel: fleet.active,
    assembly: fleet.flownAssembly(),
    mass: fleet.massProps().mass,
    /** the docking autopilot's phase ("": off) */
    dockPhase: this.pilot.auto === "dock" ? (this.dockAuto?.phase ?? "") : "",
    speedMode: this.speedMode,
    precision: this.pilot.precision,
    /** our universe: the free-fall path and the path through the nodes */
    ourFree: this.ourFree,
    ourPlan: this.plan.nodes.length ? this.ourPlan : null,
    /** the planner at work (our universe) */
    planBusy: this.planBusy,
    /** a mission's target at its periapsis time (the map marks where it will be) */
    ourArrive:
      this.ourMission && this.plan.nodes.length
        ? { body: this.ourMission.goal.target, t: this.ourMission.tArrive }
        : this.issGoal && this.plan.nodes.length
          ? { body: this.issGoal.body, t: this.issGoal.tArrive }
          : null,
    // (the flight computer's previewed operation and its path, before it is executed)
    cand: this.fcCand,
    // (about one of Gargantua's worlds: the ground tracks, free and previewed, on its turning axes)
    localGround: this.local
      ? { ahead: this.localGround, cand: this.fcCand?.local?.rot ?? null, plan: this.localPlanNow()?.rot ?? null }
      : null,
    localPlan: this.localPlanNow(),
    /** the hub's card: the autopilot flying, its phase, figures, prediction */
    hub: this.hubInfo(),
  };
  if (cam.region === "hole") {
    const st = fromZamo(cam.r, cam.theta, cam.phi, cam.beta, a, this.nowTime());
    info.E = st.E;
    info.L = st.L;
    const ct = Math.cos(st.th),
      s2 = Math.max(Math.sin(st.th) ** 2, 1e-12);
    info.Q = st.uth * st.uth + ct * ct * (a * a * (1 - st.E * st.E) + (st.L * st.L) / s2);
    const X = blToCartesian(cam.r, cam.theta, cam.phi);
    const f = sphericalFrame(X);
    const W = (v: Vec3) => add3(f.er, f.et, f.ep, v);
    info.X = X;
    info.V = W(cam.beta);
    const b = { right: cam.right, up: cam.up, fwd: cam.fwd };
    info.nose = W(this.shipAxesLocal(b)[2]);
    info.look = W(cam.fwd);
    const t = this.nowTime();
    const Ct: Vec3 = s.target === "hole" ? [0, 0, 0] : bodyCentre(s, s.target, t);
    const Vt: Vec3 = s.target === "hole" ? [0, 0, 0] : bodyVelocity(s, s.target, t);
    const d = sub3(X, Ct);
    info.targetDist = Math.hypot(...d);
    info.targetRate = dot3(sub3(info.V, Vt), d) / Math.max(info.targetDist, 1e-9);
    const rel = sub3(info.V, Vt);
    const rl = Math.hypot(...rel);
    if (s.target !== "hole" && rl > 1e-5) {
      const loc: Vec3 = [dot3(rel, f.er) / rl, dot3(rel, f.et) / rl, dot3(rel, f.ep) / rl];
      info.dirs.tgtPrograde = C(loc);
      info.dirs.tgtRetrograde = C(lin(loc, -1, loc, 0));
    }
  }
  // our universe: orbital directions and speed relative to the body of the sphere of influence we
  // are in; the target in the home frame
  const nav = this.ourNav(cam);
  if (nav) {
    const rel = sub3(nav.V, nav.refVel);
    const rl = Math.hypot(...rel);
    info.speed = rl;
    info.ref = nav.ref;
    const pr = rl > 1e-12 ? nav.toRep(rel) : null;
    const p = pr && lin(pr, 1 / Math.hypot(...pr), pr, 0);
    const R = nav.radial;
    let nrm: Vec3 | null = null;
    if (p) {
      const n = cross(R, p);
      const l = Math.hypot(...n);
      if (l > 1e-6) nrm = lin(n, 1 / l, n, 0);
    }
    Object.assign(info.dirs, {
      prograde: C(p),
      retrograde: C(p && lin(p, -1, p, 0)),
      radialOut: C(R),
      radialIn: C(lin(R, -1, R, 0)),
      normal: C(nrm),
      antinormal: C(nrm && lin(nrm, -1, nrm, 0)),
    });
    info.X = nav.X;
    info.V = nav.V;
    const T = ourTarget(s, s.target, nav.t);
    info.targetPos = T.pos;
    // (the autopilot's wanted velocity — absolute, home frame — in the tape's own frames: relative to the
    // reference body, over the ground, to the target. Its absolute size, the heliocentric ~30 km/s, once set
    // the tape's bug next to a 7.8 km/s orbital speed)
    if (this.lastWant && this.pilot.auto !== "none") {
      const want = repToHomeVec(mouth(s, nav.t).w, cam.ell, cam.n, this.lastWant.beta);
      info.wantSpeed = Math.hypot(...sub3(want, nav.refVel));
      const b = solarBody(nav.ref);
      if (b && nav.ref !== "sun") {
        const ground = sub3(want, groundVelocity(nav.ref, nav.X, nav.t));
        info.wantGround = Math.hypot(...ground);
        info.wantAir = Math.hypot(...(this.windHome ? sub3(ground, this.windHome) : ground));
      }
      info.wantTarget = Math.hypot(...sub3(want, T.vel));
    }
    const d = sub3(nav.X, T.pos);
    info.targetDist = Math.hypot(...d);
    const vr = sub3(nav.V, T.vel);
    info.targetRate = dot3(vr, d) / Math.max(info.targetDist, 1e-12);
    const vl = Math.hypot(...vr);
    // closest approach on straight lines (relative motion)
    const tc = vl > 1e-15 ? -dot3(d, vr) / (vl * vl) : 0;
    info.ourCa = tc > 0 ? { d: Math.hypot(...lin(d, 1, vr, tc)) - T.radius, t: tc } : { d: info.targetDist - T.radius, t: 0 };
    if (vl > 1e-12) {
      const loc = nav.toRep(vr);
      const u = lin(loc, 1 / Math.hypot(...loc), loc, 0);
      info.dirs.tgtPrograde = C(u);
      info.dirs.tgtRetrograde = C(lin(u, -1, u, 0));
    }
    // above the reference body's surface
    const rb = OUR_BODIES.find((b) => b.id === nav.ref)?.radius ?? 0;
    info.ourAlt = Math.hypot(...sub3(nav.X, nav.refPos)) - rb;
    info.ourVr = dot3(rel, sub3(nav.X, nav.refPos)) / Math.max(Math.hypot(...sub3(nav.X, nav.refPos)), 1e-12);
  }
  // the station near: its port where it is seen from the eye, the velocity relative to it (the
  // docking's prograde and retrograde)
  // (the flown craft's dockings: to what, by which port — the docking panel's UNDOCK)
  info.ownFuel = this.propellantOf(fleet.active)?.share ?? null;
  info.links = fleet.links
    .filter((l) => l.a === fleet.active || l.b === fleet.active)
    .map((l) => {
      const other = l.a === fleet.active ? l.b : l.a;
      const k = l.a === fleet.active ? l.pb : l.pa;
      return {
        fuel: other === "iss" ? null : (this.propellantOf(other)?.share ?? null),
        title: other === "iss" ? "ISS" : VESSELS[other].name,
        port: other === "iss" ? (station.ports[k]?.name ?? "") : (VESSELS[other].ports[k]?.name ?? ""),
      };
    });
  // the spacecraft's own panel (X4): the Lander's descent over an airless world (or low), the Endurance's mothership's
  info.landRadar = this.landingRadarNow(info);
  info.craftPanel = this.craftPanelNow(info);
  // the powered landing's point, as the eye sees it (the HUD's LPD)
  if (nav && this.pilot.auto === "land" && this.lpdPad) {
    const eye = shipToCamera(this.shipPose(), s.shipLookYaw, s.shipLookPitch).t;
    const v = lin(sub3(this.lpdPad, nav.X), M_METRES, this.lpdPad, 0);
    const pc = C(nav.toRep(v));
    const q: Vec3 | null = pc ? [pc[0] + eye[0], pc[1] + eye[1], pc[2] + eye[2]] : null;
    const ql = q ? Math.hypot(...q) : 0;
    info.lpd = { dir: q && ql > 1e-6 ? [q[0] / ql, q[1] / ql, q[2] / ql] : null, dist: Math.hypot(...v), moved: !!this.landRun?.moved };
  } else if (this.pilot.auto !== "land") this.lpdPad = null;
  // the COAS's boresight: the flown craft's own docking port's axis on the camera's axes (the docking's within 60 m)
  {
    const own =
      this.holeDock && cam.region === "hole"
        ? { v: fleet.active, k: this.holeDock.ownPort, r: this.holeDock.range }
        : this.dockInfo && this.dockInfo.own === fleet.active
          ? { v: fleet.active, k: this.dockInfo.ownPort, r: this.dockInfo.range }
          : null;
    const S = info.S as unknown as number[][];
    const a = own && own.r < 60 ? VESSELS[own.v].ports[own.k]?.axis : null;
    info.dockBore = a ? ([0, 1, 2].map((r) => S[r]![0]! * a[0] + S[r]![1]! * a[1] + S[r]![2]! * a[2]) as Vec3) : null;
  }
  // (Gargantua's side: the Endurance's docking — controller/holeendurance.ts —, its panel's figures, its port's mark)
  const hd = cam.region === "hole" ? this.holeDock : null;
  if (hd) {
    info.dock = { ...hd, docked: false } as unknown as DockInfo;
    const eye = shipToCamera(this.shipPose(), s.shipLookYaw, s.shipLookPitch).t;
    const q: Vec3 = [hd.at[0] + eye[0], hd.at[1] + eye[1], hd.at[2] + eye[2]];
    const ql = Math.hypot(...q);
    if (ql > 1e-6) info.dirs.dock = [q[0] / ql, q[1] / ql, q[2] / ql];
  }
  const di = this.dockInfo;
  if (di && nav) {
    info.dock = di;
    const D = this.pilot.auto === "dock" && this.dockAuto?.target === di.target && this.dockAuto?.port === di.port ? this.dockAuto : null;
    info.dockClosingMark =
      D && (!D.corridor || !Number.isFinite(D.askedClosing))
        ? null
        : dockClosingMark(di.closing, D?.askedClosing ?? nominalDockClosing(di.along, di.own));
    const vl = Math.hypot(...di.vrel);
    if (vl > 1e-4) {
      const u = nav.toRep(lin(di.vrel, 1 / vl, di.vrel, 0));
      const ul = Math.hypot(...u);
      info.dirs.tgtPrograde = C(lin(u, 1 / ul, u, 0));
      info.dirs.tgtRetrograde = C(lin(u, -1 / ul, u, 0));
    }
    const eye = shipToCamera(this.shipPose(), s.shipLookYaw, s.shipLookPitch).t;
    const pc = C(nav.toRep(lin(sub3(di.c, nav.X), M_METRES, di.c, 0)))!;
    const q: Vec3 = [pc[0] + eye[0], pc[1] + eye[1], pc[2] + eye[2]];
    const ql = Math.hypot(...q);
    if (ql > 1e-6) info.dirs.dock = [q[0] / ql, q[1] / ql, q[2] / ql];
    // the docking's guide (the HUD's H5): the offset across the port's axis and its drift (camera
    // coordinates, m and m/s), the axis, and gates along it — 5 to 100 m out — as the eye sees them
    const toCam = (v: Vec3) => {
      const l = Math.hypot(...v);
      if (l < 1e-12) return [0, 0, 0] as Vec3;
      const u = C(nav.toRep(lin(v, 1 / l, v, 0)))!;
      return lin(u, l, u, 0);
    };
    const rel = sub3(di.ring, di.c);
    const lat = lin(rel, M_METRES, di.a, -dot3(rel, di.a) * M_METRES);
    const latRate = lin(di.vrel, 1, di.a, -dot3(di.vrel, di.a));
    const axis = toCam(di.a);
    info.dockGuide = {
      lat: toCam(lat),
      latRate: toCam(latRate),
      axis,
      gates: [5, 10, 20, 50, 100].map((k) => {
        const g: Vec3 = [pc[0] + eye[0] + axis[0] * k, pc[1] + eye[1] + axis[1] * k, pc[2] + eye[2] + axis[2] * k];
        const gl = Math.hypot(...g);
        return { d: [g[0] / gl, g[1] / gl, g[2] / gl] as Vec3, r: gl, k };
      }),
    };
  }
  // the navball relative to the target: its speed, its prograde
  if (this.speedMode === "target") {
    const vt = this.targetVelLocal(cam);
    if (vt) {
      const rel = sub3(cam.beta, vt);
      info.speed = Math.hypot(...rel);
      info.dirs.prograde = info.dirs.tgtPrograde;
      info.dirs.retrograde = info.dirs.tgtRetrograde;
    }
  }
  if (s.wormhole) {
    const ts = tunnelState(mouth(s, this.nowTime()).w, cam.ell);
    if (cam.region === "hole") this.tunnelEntry = "gargantua";
    else if (ts.universe) this.tunnelEntry = ts.universe;
    else this.tunnelEntry ??= tunnelEntrySide(cam.ell, dot3(cam.beta, cam.n));
    info.map = wormholeMapPose(s, cam, this.nowTime(), this.shipAxesLocal(cam)[2], this.tunnelEntry!);
  } else this.tunnelEntry = null;
  return info;
}

export function installTelemetry(C: { prototype: CameraController }) {
  Object.assign(C.prototype, { flightInfo });
}

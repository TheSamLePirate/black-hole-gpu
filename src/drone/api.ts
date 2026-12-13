// The piloted drone's one handle (PLAN-DRONE-SIM-AAA DS2f, §4.7): what `__bh.drone` and TARS's `drone` tool both are — the
// same actions as the player's keys (U arm, F mode, ⇧X relaunch — main.ts), the same state as its OSD. Never its sticks: the
// pilot flies it (DS-S9). Not the GIS's replayed drone (`__bh.gis.track`, gis/track-playback.ts): this one is flown.
import type { CameraController } from "../controls";
import { t, tf } from "../i18n";
import { type RadioChannel, radioChannels, readRadio } from "../input/radio";
import type { RadioControls } from "../input/radios";
import type { Collider } from "./colliders";
import { ARMING_DISABLED_NAMES } from "./fc/arming";

import { readDiff, writeDiff } from "./bf-diff";
import { deleteProfile, exportProfiles, importProfiles, type ProfileStore, readProfiles, saveProfile } from "./profiles";
import { TUNING_DEFAULTS, tuningFrom } from "./tuning";
import { droneCraftPending, GIMBAL_MAX_DEG, GIMBAL_MIN_DEG, homeDistance, homeWay } from "../controller/droneflight";
import { hasBaro, hasGps } from "./airframe";
import { type DroneLessonState, droneLessons } from "../controller/dronelesson";
import { type DroneRaceState, raceCourses } from "../controller/dronerace";
import { PHOTO_MODES, type PhotoMode } from "./photo";
import type { Anchor } from "./flight";

/** The drone's flight modes, as Betaflight names its boxes (Horizon takes over Angle; neither: Acro). */
export const DRONE_MODES = ["angle", "horizon", "acro"] as const;
export type DroneMode = (typeof DRONE_MODES)[number];

/** The flown drone's state: what its OSD shows and more, in SI units (metres, m/s, V, mAh, s, degrees). */
export interface DroneApiState {
  /** the drone is the craft flown */
  flown: boolean;
  airframe: { id: string; family: string; massKg: number; cells: number; loopHz: number };
  armed: boolean;
  /** the mode its switches ask (Betaflight's boxes) and the mode its controller flies (turtle: the crash flip) */
  mode: DroneMode;
  flying: DroneMode | "turtle";
  /** why it will not arm, by Betaflight's names (BOOTGRACE, THROTTLE, ANGLE…) — empty when it may */
  armingDisabled: string[];
  onGround: boolean;
  /** geodetic WGS84: latitude, longitude [°], height over the ellipsoid [m] */
  lat: number;
  lon: number;
  h: number;
  /** its height over the ground under it [m] (null: the ground not known) and over its take-off [m] */
  agl: number | null;
  heightOverHomeM: number;
  /** speed across the ground [m/s], climb rate [m/s] (local up) */
  groundMs: number;
  climbMs: number;
  /** attitude off the local horizon: roll (right wing down positive), pitch (nose up positive), heading from north [°] */
  rollDeg: number;
  pitchDeg: number;
  headingDeg: number;
  /** the throttle stick 0…1 */
  throttle: number;
  /** the four motors' speeds [rpm] */
  motorsRpm: number[];
  battery: { voltage: number; cellV: number; usedMah: number; capacityMah: number };
  /** the time armed [s] (the OSD's timer) */
  armedS: number;
  /** (DS4) each prop's health — 1 whole, under 1 chipped, 0 broken off — in Betaflight's motor order */
  props: number[];
  /** (DS4) its strikes since set down: how many, the last (its material, its speed into it [m/s], the prop that took it — −1 the
   *  body —, what it did), the props chipped and broken by them; the shapes round it this frame (trees, buildings, decks) */
  hits: {
    count: number;
    chipped: number;
    broken: number;
    /** strikes by material: concrete, wood, foliage, ground */
    byMat: Record<string, number>;
    /** strikes on a shape's underside (a bridge's intrados, a ceiling) */
    ceiling: number;
    last: { mat: string; speed: number; prop: number; result: string } | null;
  };
  colliders: number;
  /** (DS6) its settings as flown: the rates' kind and each axis's rate at full stick [°/s] (roll, pitch, yaw), the controller's
   *  loop [kHz], its all-up mass [g]; `tuningPending` — an airframe, loop or filter setting set since it was made, taken at its
   *  next relaunch (⇧X) */
  tuning: { ratesType: string; maxRateDps: [number, number, number]; loopKhz: number; massG: number };
  tuningPending: boolean;
  /** (DS13) its ALT HOLD (Betaflight's): a barometer on its board (none on the tiny whoop), its switch on, the mode flown (the switch
   *  on, armed, the throttle raised since), the height held [m over the ellipsoid] and the climb asked [m/s] — null: a photo drone */
  altHold: { baro: boolean; switch: boolean; flying: boolean; targetH: number | null; climbMs: number } | null;
  /** (DS7) a photo drone's: its mode (slow, normal, sport, ATTI), its gimbal's tilt [°], whether it holds its place and its height
   *  now, its distance from its take-off [m] — null: an FPV */
  photo: {
    mode: PhotoMode;
    gimbalDeg: number;
    holdingPlace: boolean;
    holdingHeight: boolean;
    /** (13 Dec 2026) the yaw stick centred, the turn stopped: its heading held */
    holdingHeading: boolean;
    homeM: number;
  } | null;
  /** (DS8) the way home its OSD shows — a drone with a GPS (the long range, the photo drones) —: its distance across the ground
   *  [m] and where it lies from the nose [°, clockwise, 0 ahead] — null: no GPS (the 5″, the whoops) */
  home: { distM: number; relDeg: number } | null;
  /** (DS10) the race flown — its course, status, lap, the lap's clock, the best, the gate to pass, the demonstration, the ghost's
   *  place, the laps flown — null: no race */
  race: DroneRaceState | null;
  /** (DS10b) the lesson flown — its id, title, step (1…) of its steps, what it asks now, done, its marks and their parts — null: none */
  lesson: DroneLessonState | null;
}

/** The handle: its state, the drone flown here, its arm switch, its mode, its relaunch. Each action says what it did. */
export interface DroneApi {
  state(): DroneApiState | null;
  /** fly the drone: set down on the Earth's ground before the camera (null: done; else why not) */
  fly(): string | null;
  /** the arm switch on or off (Betaflight then arms, or says why not); flipped when not given */
  arm(on?: boolean): string;
  /** the flight mode set; the next of Angle → Horizon → Acro when not given (DS7: a photo drone's — slow, normal, sport, ATTI) */
  mode(m?: DroneMode | PhotoMode): string;
  /** (DS7) a photo drone's gimbal tilted to `deg` (−90 straight down … +60 up) */
  gimbal(deg: number): string;
  /** set down again where it was set down: disarmed, a fresh pack, the timer at 0 */
  relaunch(): string;
  /** the FPV radio plugged in (null: none): its name, calibrated or as it comes, each function's channel read now in µs */
  radio(): DroneRadioState | null;
  /** (DS4) its turtle's switch on or off (flipped when not given): on, then armed upside down, the sticks lever it over (key G) */
  turtle(on?: boolean): string;
  /** (DS13) its ALT HOLD switch on or off (flipped when not given): on, armed, the throttle raised, its height held — the throttle
   *  stick climbs or descends about its middle (key T, the pad's RB); an FPV drone with a barometer */
  altHold(on?: boolean): string;
  /** (DS4) the world's solids within `reach` [m] of it (trees, buildings, bridge decks — what it collides with), the nearest first */
  solids(reach?: number): DroneSolid[];
  /** (DS6) the player's drone profiles' names (their settings kept in the browser) */
  profiles(): string[];
  /** (DS6) a profile: the settings now kept under a name (save), a profile's taken into the settings (load), forgotten (delete) */
  profile(op: "save" | "load" | "delete", name: string): string;
  /** (DS6) a Betaflight CLI `diff` (or `diff all`) taken into the settings: its rates, PIDs, filters, loop — the rest Betaflight's
   *  defaults, the airframe and camera kept; what it took, did not know, clamped and could not read */
  importDiff(text: string): { said: string; taken: string[]; unknown: string[]; clamped: string[]; rejected: string[] };
  /** (DS6) the settings as a Betaflight diff */
  exportDiff(): string;
  /** (DS6) the profiles as a JSON file's text, and a JSON file's profiles kept */
  exportProfiles(): string;
  importProfiles(text: string): { said: string; imported: string[]; problems: string[] };
  /** (DS6) every drone setting back to its default (Betaflight's, the 5″'s) */
  resetTuning(): string;
  /** (DS10) the race courses: id, title, place, laps, gates, par, the best lap on the local board, the board, the ghost's lap */
  races(): ReturnType<typeof raceCourses>;
  /** (DS10) a race begun on a course (the drone set down behind its start gate), or left (null) */
  race(id: string | null): string;
  /** (DS10) the race's demonstration on or off (flipped when not given): the course flown through the sticks, a stick touched or ⌫
   *  hands it back */
  demo(on?: boolean): string;
  /** (DS10b) the lessons: id, title, brief, mode, steps, graded (a challenge marked on its touch), the best marks kept */
  lessons(): ReturnType<typeof droneLessons>;
  /** (DS10b) a lesson begun where the drone is (set down there, disarmed, a fresh pack; its gates or pad round it), or left (null) */
  lesson(id: string | null): string;
}

/** A solid near the drone (DS4): its kind, its material, its centre's offset from the drone [m: east, north], its bottom and top
 *  over the drone's local ground plane's origin [m], its horizontal size [m], its distance to the drone's centre [m, edge-to-centre
 *  of its box]. */
export interface DroneSolid {
  kind: string;
  mat: string;
  east: number;
  north: number;
  bottom: number;
  top: number;
  width: number;
  depth: number;
  dist: number;
}

/** An FPV radio as the game reads it (input/radio.ts): its profile's channels, read now. */
export interface DroneRadioState {
  name: string;
  model: string;
  /** calibrated by the player (the controllers' screen), else its preset (AETR, AUX1 arm, AUX2 mode, AUX3 turtle) */
  calibrated: boolean;
  channels: RadioChannel[];
  /** what it commands now: the sticks (−1…1, the throttle 0…1) and the switches it owns */
  read: { roll: number; pitch: number; yaw: number; throttle: number; switches: Record<string, boolean | undefined> };
}

/** The browser's storage when there is one, else one in memory (a test, a worker) — the profiles' (drone/profiles.ts). */
function browserStore(): ProfileStore {
  try {
    if (typeof localStorage !== "undefined") return localStorage;
  } catch {}
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
}

/**
 * The handle over the controller (`taken`: the page told the craft changed — its panels, its URL — main.ts). The actions are the
 * controller's own (`switchVessel`, `droneSystem`, `droneSetMode`), the ones the craft's choice and the keys call: no second path.
 */
export function droneApi(
  c: CameraController,
  taken: () => void = () => {},
  radios?: RadioControls,
  world?: (anchor: Anchor, p: ArrayLike<number>, reach: number) => readonly Collider[],
  store: ProfileStore = browserStore(),
): DroneApi {
  const flown = () => c.flownDrone();
  const NOT_FLOWN = () => t("No drone flown");
  return {
    profiles() {
      return [...readProfiles(store).keys()];
    },
    profile(op, name) {
      if (op === "save") {
        const n = saveProfile(store, name, tuningFrom(c.s));
        return n ? tf("Drone profile « {0} » kept", n) : t("A profile needs a name");
      }
      if (op === "delete")
        return deleteProfile(store, name)
          ? tf("Drone profile « {0} » forgotten", name.trim())
          : tf("No drone profile « {0} »", name.trim());
      const p = readProfiles(store).get(name.replace(/\s+/g, " ").trim());
      if (!p) return tf("No drone profile « {0} »", name.trim());
      Object.assign(c.s, p);
      return tf("Drone profile « {0} » taken", name.trim());
    },
    importDiff(text) {
      const r = readDiff(text, tuningFrom(c.s));
      if (!r.taken.length && !r.unknown.length)
        return { said: t("Not a Betaflight diff: nothing taken"), taken: [], unknown: r.unknown, clamped: r.clamped, rejected: r.rejected };
      Object.assign(c.s, r.tuning);
      return {
        said: tf(
          "Betaflight diff taken: {0} settings; {1} not modelled, {2} clamped, {3} lines not read",
          String(r.taken.length),
          String(r.unknown.length),
          String(r.clamped.length),
          String(r.rejected.length),
        ),
        taken: r.taken,
        unknown: r.unknown,
        clamped: r.clamped,
        rejected: r.rejected,
      };
    },
    exportDiff() {
      return writeDiff(tuningFrom(c.s));
    },
    exportProfiles() {
      return exportProfiles(store);
    },
    importProfiles(text) {
      const r = importProfiles(store, text);
      return { said: tf("{0} drone profiles kept", String(r.imported.length)), ...r };
    },
    resetTuning() {
      Object.assign(c.s, TUNING_DEFAULTS);
      return t("Drone settings back to their defaults");
    },
    races() {
      return raceCourses();
    },
    race(id) {
      if (id === null) return c.droneRaceStop();
      if (!flown()) return NOT_FLOWN();
      return c.droneRaceStart(id);
    },
    demo(on) {
      if (!flown()) return NOT_FLOWN();
      return c.droneRaceDemo(on);
    },
    lessons() {
      return droneLessons();
    },
    lesson(id) {
      if (id === null) return c.droneLessonStop();
      if (!flown()) return NOT_FLOWN();
      return c.droneLessonStart(id);
    },
    state() {
      const R = c.droneRun;
      if (!R) return null;
      const F = R.flight;
      const A = F.fc.arming;
      const B = F.state.battery;
      const [f, l, u] = R.view.axes;
      const g = F.geodetic();
      const v = F.state.v;
      const d = 180 / Math.PI;
      const sw = R.radio.switches;
      const mode: DroneMode = sw.angle ? "angle" : sw.horizon ? "horizon" : "acro";
      return {
        flown: flown(),
        airframe: {
          id: F.af.id,
          family: F.af.family,
          massKg: F.af.mass,
          cells: F.af.battery.cells,
          loopHz: Math.round(1 / F.dt),
        },
        armed: A.armed,
        mode,
        flying: A.crashFlip ? "turtle" : A.angleMode ? "angle" : A.horizonMode ? "horizon" : "acro",
        armingDisabled: A.reasons().map((r) => ARMING_DISABLED_NAMES[r]),
        onGround: F.onGround,
        // (geodetic() in radians)
        lat: g.lat * d,
        lon: g.lon * d,
        h: g.h,
        agl: F.heightOverGround(),
        heightOverHomeM: g.h - R.homeH,
        groundMs: Math.hypot(v[0]!, v[1]!),
        climbMs: v[2]!,
        rollDeg: Math.atan2(l[2], u[2]) * d,
        pitchDeg: Math.asin(Math.max(-1, Math.min(1, f[2]))) * d,
        headingDeg: (((Math.atan2(f[0], f[1]) * d) % 360) + 360) % 360,
        throttle: (R.radio.throttle + 1) / 2,
        motorsRpm: Array.from(F.state.rotor, (w) => (w * 60) / (2 * Math.PI)),
        battery: {
          voltage: B.voltage,
          cellV: B.voltage / F.af.battery.cells,
          usedMah: B.usedMah,
          capacityMah: F.af.battery.capacityAh * 1000,
        },
        armedS: R.armedS,
        props: [...F.state.propHealth],
        hits: { ...F.hits, byMat: { ...F.hits.byMat }, last: F.hits.last ? { ...F.hits.last } : null },
        colliders: F.colliders.length,
        tuning: {
          // (what its controller flies — its RC processor's rate profile and full-stick rates —, not its configuration's record)
          ratesType: F.fc.rc.flownRates.type,
          maxRateDps: [F.fc.rc.maxRcRate[0]!, F.fc.rc.maxRcRate[1]!, F.fc.rc.maxRcRate[2]!],
          loopKhz: 1000 / F.fc.config.looptimeUs,
          massG: Math.round(F.af.mass * 1000),
        },
        tuningPending: droneCraftPending(R, c.s),
        altHold: F.nav
          ? null
          : {
              baro: hasBaro(F.af),
              switch: sw.altHold,
              flying: A.altHoldMode,
              // (its barometer's height: the anchor's plus the local up — drone/flight.ts —, over the ellipsoid)
              targetH: A.altHoldMode ? F.fc.altHold.targetCm / 100 : null,
              climbMs: A.altHoldMode ? F.fc.altHold.targetVelCmS / 100 : 0,
            },
        photo: F.nav
          ? {
              mode: F.nav.mode,
              gimbalDeg: R.gimbalDeg ?? 0,
              holdingPlace: F.nav.hold !== null,
              holdingHeight: F.nav.holdH !== null,
              holdingHeading: F.nav.holdPsi !== null,
              homeM: homeDistance(R),
            }
          : null,
        home: hasGps(F.af) ? homeWay(R) : null,
        race: c.droneRaceState(),
        lesson: c.droneLessonState(),
      };
    },
    gimbal(deg) {
      const R = c.droneRun;
      if (!flown() || !R) return NOT_FLOWN();
      if (!R.flight.nav) return t("Not on an FPV drone: its camera's tilt is a setting (droneCamTilt)");
      if (!Number.isFinite(deg)) return t("A gimbal tilt in degrees, −90 (down) to 60 (up)");
      R.gimbalDeg = Math.max(GIMBAL_MIN_DEG, Math.min(GIMBAL_MAX_DEG, deg));
      return tf("Gimbal at {0}°", Math.round(R.gimbalDeg));
    },
    fly() {
      if (!c.piloting) return t("Fly a craft first: the drone is taken from the pilot's seat");
      if (c.flownDrone()) return null;
      // (the craft's own choice — settings.vessel set by it, the drone set down before the camera, or why not)
      const why = c.switchVessel("drone");
      if (!why) taken();
      return why;
    },
    arm(on) {
      if (!flown()) return NOT_FLOWN();
      // (set: its switch put there — already there, said as it stands; flipped: the key's own action)
      if (on === undefined) return c.droneSystem("arm");
      c.droneArm(on);
      return c.droneArmSay();
    },
    mode(m) {
      if (!flown()) return NOT_FLOWN();
      if (!m) return c.droneSystem("mode");
      return (PHOTO_MODES as readonly string[]).includes(m) ? c.dronePhotoMode(m as PhotoMode) : c.droneSetMode(m as DroneMode);
    },
    relaunch() {
      if (!flown()) return NOT_FLOWN();
      return c.droneSystem("relaunch");
    },
    turtle(on?: boolean) {
      const R = c.droneRun;
      if (!flown() || !R) return NOT_FLOWN();
      if (on !== undefined && R.radio.switches.crashflip === on) return on ? t("Turtle on") : t("Turtle off");
      return c.droneSystem("turtle");
    },
    altHold(on?: boolean) {
      const R = c.droneRun;
      if (!flown() || !R) return NOT_FLOWN();
      if (R.flight.nav) return t("A photo drone holds its height itself: no ALT HOLD switch");
      if (on !== undefined && R.radio.switches.altHold === on) return on ? t("ALT HOLD on") : t("ALT HOLD off");
      return c.droneSystem("althold");
    },
    solids(reach = 30) {
      const R = c.droneRun;
      if (!flown() || !R || !world) return [];
      const F = R.flight;
      const p = F.state.p;
      return world(F.anchor, p, reach)
        .map((k) => {
          const b = k.box;
          const dx = Math.max(b[0] - p[0]!, 0, p[0]! - b[3]),
            dy = Math.max(b[1] - p[1]!, 0, p[1]! - b[4]),
            dz = Math.max(b[2] - p[2]!, 0, p[2]! - b[5]);
          return {
            kind: k.kind === "prism" ? (b[2] - F.ground.h > 2 ? "deck" : "building") : k.kind === "cyl" ? "trunk" : "crown",
            mat: k.mat,
            east: (b[0] + b[3]) / 2 - p[0]!,
            north: (b[1] + b[4]) / 2 - p[1]!,
            bottom: b[2],
            top: b[5],
            width: b[3] - b[0],
            depth: b[4] - b[1],
            dist: Math.hypot(dx, dy, dz),
          };
        })
        .sort((a, b) => a.dist - b.dist);
    },
    radio() {
      const f = radios?.find();
      if (!f) return null;
      // (its reading through its profile, even while its screen holds it from the drone — RadioControls.suspended)
      const r = readRadio(f.d, f.p);
      return {
        name: f.d.name,
        model: f.d.model,
        calibrated: f.p.calibrated,
        channels: radioChannels(f.d, f.p),
        read: { roll: r.roll, pitch: r.pitch, yaw: r.yaw, throttle: r.throttle, switches: { ...r.switches } },
      };
    },
  };
}

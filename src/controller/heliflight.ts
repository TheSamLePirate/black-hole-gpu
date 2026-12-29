// The CameraController — the helicopters (docs/PLAN-NAVETTE-HELICOPTERES.md, H1–H2): their flight (heli/flight.ts — the rotor, its control
// system, the ground under the skids, in fixed steps on the WGS84 Earth) stepped each frame by the player's sticks, the camera set on it, as
// the drone's (controller/droneflight.ts). On the Earth only, over its known ground.
// (Its methods, out of controls.ts: installed on its prototype — `this` the controller.)
import { cameraFrame } from "../camera";
import { timeRate } from "../clock";
import { fleet } from "../fleet";
import { AIR_WARP } from "../flightair";
import { frameNow } from "../frameclock";
import type { GamepadInput } from "../gamepad";
import { AFCS_MODES, type AfcsMode, ASKED, levelPitch, noUpper, vertical } from "../heli/afcs";
import { HeliFlight, type HeliLoss, standing } from "../heli/flight";
import { hang, HOIST, HOOK, lean, type LoadKind, LOADS } from "../heli/line";
import { GO, GO_TOPS, type Go, goStep, newGo, type StripPlan } from "../heli/nav";
import { seaTide } from "../sea/tide";
import { geoidN } from "../system/geoid";
import { unitsFor } from "../ui/unitsys";
import {
  avionics,
  type FailId,
  FAILURES,
  freshSystems,
  hasFailure,
  hasSwitch,
  helpOf,
  type HeliSystems,
  LEAK,
  LIT_N1,
  LIVE_V,
  mayCrank,
  mayRun,
  nextPlace,
  placeOf,
  sayOf,
  pressBottle,
  pressFire,
  setFailure,
  setSwitch,
  stepSystems,
  SUPPLY,
  type SwitchId,
} from "../heli/systems";
import { nameOf } from "../heli/deck";
import { oatOf } from "../heli/du/data";
import { heliPose, type HeliPose, restHeli } from "../heli/pose";
import type { HeliId } from "../heli/machine";
import { MACHINES } from "../heli/machines";
import { type HeliVoice, heliVoice } from "../audio/heli-voice";
import { t, tf } from "../i18n";
import type { Vec3 } from "../math/vec3";
import type { MountPose } from "../mounts";
import { fromBodyFixed, groundHere, groundVelocity, inPlatform, platformUnder, reliefKnown, toBodyFixed } from "../system/our-surface";
import { sceneryContact } from "../system/scenery-contact";
import type { Collider } from "../drone/colliders";
import { worldColliders } from "../drone/world-colliders";
import { CARRIER, type CarrierId, carrierPose, fromDeck } from "../game/carrier";
import { VL_SPOT } from "../game/deckland";
import { CLEAR, clearSpot, type HeliWorld, type Struck, topNear } from "../heli/world";
import { bodyAxes, daysOf, M_METRES, solarBody } from "../system/solar";
import { cartToGeodetic, geodeticToCart, WGS84_A, WGS84_F } from "../system/ellipsoid";
import { C_MPS } from "../units";
import { isHeli, VESSELS } from "../vessels";
import { weatherHere } from "../weather";
import type { CameraController } from "../controls";
import type { Anchor, Placement } from "../drone/flight";
import { deckOf, secOf, shipPose } from "./carriers";
import { type HeliWing, WING_LOST, type WingNow, wingAt, wingGuide, wingSet } from "./heliform";
import { type HeliTour, helpOn, shielding, shieldOn, stripOn, tourOn, tourSay } from "./heliaids";
import { heliTaskStep } from "./helitask";
import { DRONE_WORLD, droneAround, droneHeading, type DroneViewState, earthGround, easeHeading, placementAhead } from "./droneflight";
import { clamp } from "./util";

declare module "../controls" {
  interface CameraController {
    /** the helicopter flown (null: none — chosen, it is set on the ground before the camera) */
    heliRun?: HeliRun | null;
    heliStart: typeof heliStart;
    heliStep: typeof heliStep;
    heliLeave: typeof heliLeave;
    heliSet: typeof heliSet;
    heliAir: typeof heliAir;
    heliTake: typeof heliTake;
    heliMode: typeof heliMode;
    heliSystem: typeof heliSystem;
    heliSwitch: typeof heliSwitch;
    heliFire: typeof heliFire;
    heliFail: typeof heliFail;
    heliLine: typeof heliLine;
    heliAp: typeof heliAp;
    heliApOff: typeof heliApOff;
    heliApSay: typeof heliApSay;
    heliGo: typeof heliGo;
    heliGoOff: typeof heliGoOff;
    heliShip: typeof heliShip;
    heliNow: typeof heliNow;
    heliSound: typeof heliSound;
    heliPoseNow: typeof heliPoseNow;
    /** the view and the scene brought back to it, with the time held too */
    heliShow: typeof heliShow;
    flownHeli: typeof flownHeli;
    /** the last reason it could not be set down (said once) */
    heliWhy?: string | null;
  }
}

export interface HeliRun {
  flight: HeliFlight;
  /** its systems: its switches, its current, its fuel's tanks, its engines' gas (heli/systems.ts) */
  sys: HeliSystems;
  /** the chase's heading, eased, and the axes posed last */
  view: DroneViewState;
  home: Placement;
  /** the doors 0 … 1 as they are, as asked: front, sliding, rear — left, right */
  doors: number[];
  asked: number[];
  /** said: how it was lost */
  said: HeliLoss | null;
  /** the images' time against the flight's: 0 while held */
  running: number;
  /** where it flies itself: the places left, its way there now (heli/nav.ts); null: nowhere */
  go: { to: HeliPlace[]; at: Go } | null;
  /** the place it goes round (controller/heliaids.ts); null: none */
  tour: HeliTour | null;
  /** what stands about it while it looks for a strip: squares of tops in one of its frames (heliaids.ts standsAbout), its way down to it, how
   *  many were tried */
  stands: { from: Anchor | null; at: Map<number, Float32Array>; plan: StripPlan | null; tried: number };
  /** its help as the setting had it last (heliaids.ts helpOn) */
  assist?: AfcsMode;
  /** what it set down or dropped, lying where it is [rad, m over the ellipsoid]; the hoist's cable cut */
  lying: HeliLoad[];
  cut: boolean;
  /** its searchlight lit */
  search: boolean;
  /** the ship it was set on (⇧X sets it there again) */
  ship: CarrierId | null;
  /** what stands about it farther than its rotor, for its autopilot: read again now and then */
  about: { list: Collider[]; at: Vec3; in: number; far: { list: Collider[]; in: number; anchor: Anchor | null } };
  /** its floats swelling; its twigs, its water said */
  swelling: boolean;
  told: { twigs: boolean };
}
export interface HeliLoad {
  kind: LoadKind;
  lat: number;
  lon: number;
  h: number;
  heading: number;
}
/** the loads left lying kept at the most; how near the hook must come to one to take it again [m] */
const LYING = 6;
const REACH = 6;
/** a place it flies to [rad]; land there */
export interface HeliPlace {
  lat: number;
  lon: number;
  name: string;
  land?: boolean;
  /** how high it hovers over it [m] */
  hover?: number;
  /** a ship at sea: the place its deck's spot, wherever it now is */
  ship?: CarrierId;
  /** another craft: the place off its wing, wherever it now is (controller/heliform.ts) */
  wing?: HeliWing;
  /** its ground looked at for something in the way: from afar, once over it */
  seen?: number;
}
/** what its autopilot is asked: a heading [°], an airspeed [m/s], a height over the sea [m], a climb [m/s], a height over the ground [m];
 *  null: that one let go */
export interface HeliAsk {
  hdg?: number | null;
  ias?: number | null;
  alt?: number | null;
  vs?: number | null;
  crht?: number | null;
}
/** how far before the camera it is set down [m]: out of its own rotor's reach */
const AHEAD = 16;
/** left farther than this from the camera, it is set down anew [m] */
const KEEP = 20_000;
const LOST: Record<HeliLoss, string> = {
  ground: "Struck {0} too hard",
  rotor: "The main rotor struck {0}",
  tail: "The tail struck {0}",
  hull: "The hull struck {0}",
};
const STRUCK: Record<Struck, string> = {
  ground: "the ground",
  tree: "a tree",
  structure: "a structure",
  ship: "the ship",
  water: "the water",
};
/** how it was lost, in words */
export const heliLoss = (F: HeliFlight) =>
  F.lost === null
    ? null
    : F.struck === "water" && F.lost !== "ground" && F.lost !== "rotor"
      ? t("It went under: its floats were not out")
      : tf(LOST[F.lost], t(STRUCK[F.struck]));
/** its floats full in so long [s]; out under this airspeed only [m/s]; the sea is no higher than this over its level [m] */
const FLOAT = { fill: 1.2, most: 41, near: 1.2 } as const;
const SEA_M = 0.3;
/** set down over the water, it hovers this high instead [m] */
const OVER_SEA = 15;
/** What is there besides the ground: the drone's solids, the ships' decks and the pads now, the water. */
const worldOf = (c: CameraController): HeliWorld => {
  const units = (q: Vec3): Vec3 => [q[0] / M_METRES, q[1] / M_METRES, q[2] / M_METRES];
  return {
    solids: (a, p, reach, above) => worldColliders(a, p, reach, DRONE_WORLD, above),
    deck: (q) => platformUnder("earth", units(q), c.nowTime()),
    hull: (q) => inPlatform("earth", q, c.nowTime()),
    here: (lat, lon) => groundHere("earth", lat * DEG, lon * DEG),
    wet(lat, lon) {
      const h = earthGround(lat, lon);
      if (h === null) return false;
      // (the scenery's own water, else the sea's level where nothing is known of the ground — a polder is no sea)
      const S = sceneryContact();
      return S ? S.water(geodeticToCart(WGS84_A, WGS84_F, lat, lon, h)) : h - geoidN(lat, lon) - seaTide() <= SEA_M;
    },
  };
};
/** how long it waits on the ground for the fine relief and the buildings where it was just put [s] */
const GROUND_WAIT = 25;
const NONE: Collider[] = [];
const ROUND = Array.from({ length: 8 }, (_, k) => [9 * Math.cos((k * Math.PI) / 4), 9 * Math.sin((k * Math.PI) / 4)] as const);
/** what stands within reach of its way, read again as it goes [m, s] */
const ABOUT = { near: 150, every: 0.5, under: 50, far: 1.5 };
function aboutNow(R: HeliRun, sec: number): Collider[] {
  const F = R.flight,
    A = R.about;
  const p = F.position();
  A.in -= sec;
  if (A.in > 0 && Math.hypot(p[0] - A.at[0], p[1] - A.at[1], p[2] - A.at[2]) < 40) return A.list;
  // (near, all of them; far, what comes up to it)
  const s = F.state.p;
  const W = F.world.solids;
  // (its frame moved: the far ones read again with it)
  if (A.far.in <= 0 || A.far.anchor !== F.anchor)
    A.far = { list: W?.(F.anchor, s, GO_TOPS, s[2]! - ABOUT.under) ?? [], in: ABOUT.far, anchor: F.anchor };
  A.far.in -= ABOUT.every;
  A.list = W ? [...W(F.anchor, s, ABOUT.near), ...A.far.list] : [];
  A.at = p;
  A.in = ABOUT.every;
  return A.list;
}
/** a controller's lever about its middle: no climb asked */
const LEVER_DEAD = 0.16;
const DEG = 180 / Math.PI;
const wrapPi = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
/** the sea's height over the ellipsoid where it is [m] */
const geoidHere = (F: HeliFlight) => geoidN(F.anchor.lat, F.anchor.lon);
/** a door's travel [s] */
const DOOR_S = 1.6;
export const HELI_MODES: Record<AfcsMode, { name: string; says: string }> = {
  gtc: { name: "Hands-on hover", says: "the stick asks a speed over the ground, let go it is kept; the lever a climb" },
  att: { name: "Attitude held", says: "the stick asks a bank and a pitch; the lever is the blades' pitch" },
  sas: { name: "Damped", says: "the stick asks a turn rate; the lever is the blades' pitch" },
  off: { name: "Bare", says: "the sticks are the blades' pitch: nothing helps you" },
};

/** the helicopter chosen (heli/machines.ts); none flown: the H145 */
const heliKind = () => MACHINES[isHeli(fleet.active) ? fleet.active : ("h145" satisfies HeliId)];
function flownHeli(this: CameraController): HeliFlight | null {
  // (another player's view followed — controls.ts puppet —: his craft is seen, ours not flown)
  return !this.puppet && this.heliRun && this.heliRun.flight.K.id === fleet.active ? this.heliRun.flight : null;
}
const homeOf = (tt: number) => {
  const A = bodyAxes(solarBody("earth")!, tt);
  return (v: readonly number[]) => [0, 1, 2].map((i) => v[0]! * A[0]![i]! + v[1]! * A[1]![i]! + v[2]! * A[2]![i]!) as Vec3;
};
const viewOf = (F: HeliFlight): DroneViewState => {
  const axes = F.localAxes();
  return { h: droneHeading(axes[0], axes[2], [0, 0, 0]) ?? [0, 1], axes };
};

/** The helicopter taken: on the ground before the camera, or where it was left. What to say if it cannot be. */
function heliStart(this: CameraController): string | null {
  const nav = this.ourNav(cameraFrame(this.s));
  if (!nav || nav.ref !== "earth") return t("The helicopter flies on the Earth only");
  if (!reliefKnown("earth")) return t("The helicopter waits for the ground to load");
  const q = toBodyFixed("earth", nav.X, nav.t);
  const qm: Vec3 = [q[0] * M_METRES, q[1] * M_METRES, q[2] * M_METRES];
  // (from the other helicopter, whole: this one in its place, in the air as it was)
  const other = this.heliRun?.flight;
  if (other && !other.lost && other.K !== heliKind() && Math.hypot(...sub3(other.position(), qm)) < KEEP) {
    const g = other.geodetic(),
      S = other.sensed(),
      up = !other.onGround;
    this.heliSet({ lat: g.lat, lon: g.lon, heading: S.heading }, up);
    if (up) this.heliAir({ lat: g.lat * DEG, lon: g.lon * DEG, h: g.h, hdg: S.heading * DEG, speed: Math.max(S.ahead, 0) });
    return taken(this, nav.t);
  }
  const p = other && other.K === heliKind() ? other.position() : null;
  if (!p || this.heliRun!.flight.lost || Math.hypot(p[0] - qm[0], p[1] - qm[1], p[2] - qm[2]) > KEEP) {
    const f = this.camAxesHome()?.[2] ?? [0, 0, 1];
    const A = bodyAxes(solarBody("earth")!, nav.t);
    const fe = [0, 1, 2].map((k) => f[0]! * A[k]![0]! + f[1]! * A[k]![1]! + f[2]! * A[k]![2]!) as Vec3;
    this.heliSet(placementAhead(qm, fe, AHEAD));
  }
  return taken(this, nav.t);
}
/** (it is the flown craft now: the seat, the view in it) */
function taken(c: CameraController, tt: number): null {
  c.pilot.throttle = 0;
  c.pilot.omega = [0, 0, 0];
  c.ourLanded = null;
  c.landed = false;
  poseAt(c, tt);
  return null;
}
const sub3 = (a: ArrayLike<number>, b: ArrayLike<number>): Vec3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];

/** On the ground at a place, its rotor turning, its doors shut. (`aloft`: put in the air next — no ground waited for.) */
function heliSet(this: CameraController, place: Placement, aloft = false) {
  const R = this.heliRun;
  const was = !!R?.flight.lost;
  if (R) R.flight.place(place);
  // (another helicopter than the last: its own flight)
  const K = heliKind();
  const flight = R && R.flight.K === K ? R.flight : new HeliFlight(place, earthGround, worldOf(this), K);
  const sys = freshSystems(K.engines === 1);
  fit(sys, flight.state.fuel);
  this.heliRun = {
    flight,
    sys,
    view: viewOf(flight),
    // (taken over in the air: set down again where the one before took off — not on whatever lies under it)
    home: aloft ? (R?.home ?? place) : place,
    doors: [0, 0, 0, 0, 0, 0],
    asked: [0, 0, 0, 0, 0, 0],
    said: null,
    running: 0,
    go: null,
    tour: null,
    stands: { from: null, at: new Map(), plan: null, tried: 0 },
    assist: R && R.flight === flight ? R.assist : undefined,
    lying: R?.lying ?? [],
    cut: false,
    search: R?.search ?? false,
    ship: aloft ? (R?.ship ?? null) : null,
    about: { list: [], at: [0, 0, 0], in: 0, far: { list: [], in: 0, anchor: null } },
    swelling: false,
    told: { twigs: false },
  };
  fleet.fuel[flight.K.id] = flight.state.fuel;
  this.airFlight.failure = null;
  this.pilot.throttle = 0;
  if (was) this.onCraftBack?.();
  if (aloft) return;
  flight.awaitGround(GROUND_WAIT);
  if (flight.wait > 0) this.onPilotMessage?.(t("The helicopter waits for the ground to load"));
  if (!(flight.wait > 0)) overSea(this);
}
/** (over the water, no deck there: in a hover over it — asked once its ground is in: a coarse shore reads as sea) */
function overSea(c: CameraController) {
  const F = c.heliRun!.flight;
  if (!F.wet || F.under) return;
  const { lat, lon, heading } = c.heliRun!.home;
  c.heliAir({ lat: lat * DEG, lon: lon * DEG, h: (earthGround(lat, lon) ?? 0) + OVER_SEA, hdg: heading * DEG, speed: 0 });
}
/** The view brought to it at once: with the time held no frame would. */
function heliShow(this: CameraController) {
  poseAt(this, this.nowTime());
}
/** In the air at a place [°], `h` over the ellipsoid [m], its heading [°], its speed ahead [m/s]: what to say if it cannot fly so. */
function heliAir(this: CameraController, at: { lat: number; lon: number; h: number; hdg?: number; speed?: number }): string | null {
  const D = Math.PI / 180;
  const place = { lat: at.lat * D, lon: at.lon * D, heading: (at.hdg ?? 0) * D };
  if (!this.heliRun) this.heliSet(place);
  const F = this.heliRun!.flight;
  const was = !!F.lost;
  if (!F.placeAir({ ...place, h: at.h }, at.speed ?? 0)) return t("The helicopter cannot fly so: too high, or too fast");
  if (was) this.onCraftBack?.();
  this.heliRun!.view = viewOf(F);
  this.heliRun!.said = null;
  this.heliRun!.go = this.heliRun!.tour = null;
  this.heliRun!.swelling = this.heliRun!.told.twigs = false;
  this.heliRun!.about.in = this.heliRun!.about.far.in = 0;
  // (balanced on both its engines: their switches with them)
  const S = this.heliRun!.sys;
  S.emer = [false, false];
  S.cranking = [false, false];
  setSwitch(S, "engine1", 2);
  setSwitch(S, "engine2", 2);
  fit(S, F.state.fuel);
  this.airFlight.failure = null;
  this.pilot.throttle = F.blades.collective;
  poseAt(this, this.nowTime());
  return null;
}

/** Placed by the game's tools (game/tools.ts placeAt) at a pose of the home frame — its place [M], its nose, its velocity [c] —: on its
 *  skids when that is on the ground, else flying there. */
function heliTake(this: CameraController, p: { X: Vec3; fwd: Vec3; vel: Vec3; landed?: unknown }) {
  const tt = this.nowTime();
  // (its ground is its own: not the generic craft's)
  this.ourLanded = null;
  this.rolling = null;
  this.landed = false;
  const q = toBodyFixed("earth", p.X, tt);
  const g = cartToGeodetic(WGS84_A, WGS84_F, [q[0] * M_METRES, q[1] * M_METRES, q[2] * M_METRES]);
  const A = bodyAxes(solarBody("earth")!, tt);
  const f = [0, 1, 2].map((k) => p.fwd[0] * A[k]![0]! + p.fwd[1] * A[k]![1]! + p.fwd[2] * A[k]![2]!) as Vec3;
  const sl = Math.sin(g.lat),
    cl = Math.cos(g.lat),
    so = Math.sin(g.lon),
    co = Math.cos(g.lon);
  const heading = Math.atan2(-so * f[0] + co * f[1], -sl * co * f[0] - sl * so * f[1] + cl * f[2]);
  const Vg = groundVelocity("earth", p.X, tt);
  const speed = Math.hypot(p.vel[0] - Vg[0]!, p.vel[1] - Vg[1]!, p.vel[2] - Vg[2]!) * C_MPS;
  const ground = earthGround(g.lat, g.lon);
  if (p.landed || ground === null || (g.h - ground < 3 && speed < 3)) this.heliSet({ lat: g.lat, lon: g.lon, heading });
  else {
    const D = 180 / Math.PI;
    const why = this.heliAir({ lat: g.lat * D, lon: g.lon * D, h: g.h, hdg: heading * D, speed });
    if (why) {
      this.onPilotMessage?.(why);
      this.heliSet({ lat: g.lat, lon: g.lon, heading });
    }
  }
  poseAt(this, tt);
}

/** Left for another craft: set down where it is, at rest. */
function heliLeave(this: CameraController) {
  const F = this.heliRun?.flight;
  if (!F) return;
  const g = F.geodetic();
  const [f] = F.localAxes();
  this.heliRun!.go = this.heliRun!.tour = null;
  if (this.heliTask) this.heliTaskStop();
  F.place({ lat: g.lat, lon: g.lon, heading: Math.atan2(f[0], f[1]) });
}

/** Its autopilot: what is asked held, each on its own axis (« att » and the hands-on hover only: the hover taken from the others); the
 *  heading, the speed and the height it has when nothing is said, or all let go if something was held. What to say. */
function heliAp(this: CameraController, ask?: HeliAsk): string {
  const F = this.flownHeli();
  if (!F) return t("No helicopter flown");
  const A = F.afcs;
  const S = F.sensed();
  if (!ask) {
    if (this.heliApOff()) return t("Autopilot off");
    if (S.onGround) return t("The autopilot holds it in flight only");
    ask = { hdg: S.heading * DEG, alt: F.height() - geoidHere(F), ...(S.air > 15 ? { ias: S.air } : {}) };
  } else if (S.onGround && Object.values(ask).some((x) => x !== null)) return t("The autopilot holds it in flight only");
  const bad = Object.values(ask).some((x) => x !== null && x !== undefined && !Number.isFinite(x));
  if (bad) return t("The autopilot: a number is needed");
  if (A.mode === "off" || A.mode === "sas") {
    const why = this.heliMode("gtc");
    if (this.heliRun!.sys.failed.autopilot) return why;
  }
  const U = A.up;
  if (Object.values(ask).some((x) => x !== null && x !== undefined)) this.heliGoOff();
  if (ask.hdg !== undefined) U.hdg = ask.hdg === null ? null : wrapPi(ask.hdg / DEG);
  if (ask.ias !== undefined) U.ias = ask.ias === null ? null : clamp(ask.ias, 0, F.K.limits.vne * 0.95);
  // (one at a time on the lever)
  const lever = (["alt", "vs", "crht"] as const).filter((k) => ask[k] !== undefined);
  if (lever.length) {
    U.alt = U.vs = U.crht = null;
    const k = lever.find((x) => ask[x] !== null);
    if (k === "alt") U.alt = clamp(ask.alt!, -400, F.K.limits.ceiling) + geoidHere(F) - F.anchor.h;
    else if (k === "vs") U.vs = clamp(ask.vs!, -ASKED.sink, ASKED.climb);
    else if (k === "crht") U.crht = clamp(ask.crht!, 3, 600);
  }
  return this.heliApSay();
}
/** Everything it holds and flies by itself let go, but its way of helping; whether something was. */
function heliApOff(this: CameraController): boolean {
  const F = this.flownHeli();
  if (!F) return false;
  const was = this.heliGoOff() || Object.values(F.afcs.up).some((x) => x !== null);
  F.afcs.up = noUpper();
  return was;
}
/** Its flight to a place let go; whether there was one. */
function heliGoOff(this: CameraController): boolean {
  const R = this.heliRun;
  if (!R || (!R.go && !R.tour)) return false;
  R.go = R.tour = null;
  const A = R.flight.afcs;
  A.guide = null;
  R.flight.follow = null;
  // (from where it is: the speed it has, its place not the one of before)
  const S = R.flight.sensed();
  Object.assign(A, { ahead: S.ahead, right: 0, place: null, height: null, course: null, heading: null });
  return true;
}
/** What it holds, in words. */
function heliApSay(this: CameraController): string {
  const F = this.flownHeli();
  if (!F) return t("No helicopter flown");
  const U = F.afcs.up;
  const V = unitsFor(this.s);
  const { go, tour } = this.heliRun!;
  if (tour) return tourSay(this, tour);
  if (go?.to[0]?.wing) return tf("In formation on {0}", go.to[0].name);
  if (go) return tf(go.to[0]!.land ? "Flying to {0}, to land there" : "Flying to {0}", go.to[0]!.name);
  const say = [
    U.hdg !== null && tf("heading {0}°", Math.round((U.hdg * DEG + 360) % 360)),
    U.ias !== null && V.fSpd(U.ias),
    U.alt !== null && V.fAlt(U.alt + F.anchor.h - geoidHere(F)),
    U.vs !== null && `${U.vs >= 0 ? "+" : "−"}${V.fVs(Math.abs(U.vs))}`,
    U.crht !== null && tf("radio height {0}", V.fAlt(U.crht)),
  ].filter(Boolean);
  return say.length ? tf("Autopilot: {0}", say.join(", ")) : t("Autopilot off");
}
/** It flies itself to places, one after the other [°]; none: where it is (`land`: down there; else up to a hover). What to say. */
function heliGo(this: CameraController, places: HeliPlace[] | null, land = false): string {
  const R = this.heliRun;
  const F = this.flownHeli();
  if (!R || !F) return t("No helicopter flown");
  if (F.lost) return t("⇧X sets it down again where it took off.");
  const S = F.sensed();
  if (F.wait > 0) return t("The helicopter waits for the ground to load");
  if (!F.state.engines.some(Boolean)) return t("Its engines are off");
  let to = places;
  if (!to) {
    if (land && S.onGround) return t("Already on the ground");
    // (over the sea with a ship about: on it)
    if (land && F.wet && !F.under && this.carriers?.length) return this.heliShip();
    // (over where it can stop)
    const g = F.geodetic();
    const D = Math.hypot(S.ahead, S.right);
    const stop = (D * D) / (2 * GO.slow) / 6_371_000;
    const way = Math.atan2(F.state.v[0]!, F.state.v[1]!);
    to = [
      {
        lat: g.lat + stop * Math.cos(way),
        lon: g.lon + (stop * Math.sin(way)) / Math.cos(g.lat),
        name: t("here"),
        land,
      },
    ];
  }
  if (!to.length || to.some((p) => !Number.isFinite(p.lat) || !Number.isFinite(p.lon) || Math.abs(p.lat) > Math.PI / 2))
    return t("The autopilot: a place is needed");
  if (R.sys.failed.autopilot) return t("Its autopilot computers have failed: damped at the best");
  if (F.afcs.mode !== "gtc") this.heliMode("gtc");
  F.afcs.up = noUpper();
  R.tour = null;
  R.go = {
    to: [...to],
    at: newGo({ land: !!to[0]!.land, hover: to[0]!.hover ?? 12, through: to.length > 1, heading: places ? null : S.heading }),
  };
  return places ? this.heliApSay() : land ? t("Landing here") : t("Taking off to a hover");
}
/** What its flight to a place asks this step (heli/nav.ts); there, the next one; the last: its hover, or the ground. */
function goOn(c: CameraController, R: HeliRun, sec: number) {
  const F = R.flight;
  const go = R.go;
  if (!go) return;
  const p = go.to[0]!;
  const ref = F.ref;
  let wing: WingNow | null = null;
  if (p.wing) {
    const L = p.wing.lead();
    wing = L && wingAt(F, p.wing, L);
    const far = wing && Math.hypot(wing.east, wing.north) > WING_LOST;
    if (!wing || far) {
      c.heliGoOff();
      c.onPilotMessage?.(tf(far ? "Formation off — {0} left it behind" : "Formation off — {0} lost", p.name));
      return;
    }
    const G = F.geodeticAt([wing.east, wing.north, 0]);
    Object.assign(p, { lat: G.lat, lon: G.lon });
    wingSet(F, go.at, wing, F.floorAt(wing.east, wing.north), go.at.phase !== "climb" || F.sensed().radar > 8, sec, !p.wing.begun);
    p.wing.begun = true;
  } else if (p.ship) {
    const deck = shipSpot(c, p.ship);
    if (!deck) {
      c.heliGoOff();
      c.onPilotMessage?.(t("The ship is not at sea any more: the hover held"));
      return;
    }
    Object.assign(p, { lat: deck.lat, lon: deck.lon });
    go.at.heading = deck.heading;
    // (its speeds told from the ship: it comes to a stop over its deck, not over the sea)
    F.follow = F.localOf(deck.v);
    F.follow[2] = 0;
  } else if (ref[0] || ref[1]) {
    // (a place on a deck it goes with)
    p.lat += (ref[1]! * sec) / 6_371_000;
    p.lon += (ref[0]! * sec) / (6_371_000 * Math.cos(p.lat));
  }
  let [east, north] = F.offsetTo(p.lat, p.lon);
  const S = F.sensed();
  let d = Math.hypot(east, north);
  const list = aboutNow(R, sec);
  const s = F.state.p;
  // (down there: looked at from afar, and again once over it — a tree, a slope, water: the nearest clear place)
  const look = d < 14 ? 2 : d < 120 ? 1 : 0;
  if (p.land && !p.ship && look > (p.seen ?? 0) && go.at.phase !== "climb") {
    p.seen = look;
    const wet = F.world.wet;
    const spot = clearSpot(list, s[0]! + east, s[1]! + north, (x, y) => {
      const h = F.floorAt(x - s[0]!, y - s[1]!, Number.POSITIVE_INFINITY, list);
      if (h === null || !wet) return h;
      const g = F.groundAt(x - s[0]!, y - s[1]!);
      const G = F.geodeticAt([x - s[0]!, y - s[1]!, 0]);
      return g !== null && h - g < 0.5 && wet(G.lat, G.lon) ? null : h;
    });
    if (!spot) {
      p.land = go.at.land = false;
      c.onPilotMessage?.(t("No clear place to land there: over it, the hover held"));
    } else {
      const off = Math.hypot(spot[0] - s[0]! - east, spot[1] - s[1]! - north);
      if (off > 0.5) {
        const G = F.geodeticAt([spot[0] - s[0]!, spot[1] - s[1]!, 0]);
        Object.assign(p, { lat: G.lat, lon: G.lon });
        [east, north] = [spot[0] - s[0]!, spot[1] - s[1]!];
        d = Math.hypot(east, north);
        if (go.at.phase === "over" || go.at.phase === "down") go.at.phase = "slow";
        c.onPilotMessage?.(tf("Something stands there: landing {0} beside it", unitsFor(c.s).fAlt(off)));
      }
    }
  }
  const at = (x: number) => (d > 1 ? F.floorAt((east / d) * x, (north / d) * x, Number.POSITIVE_INFINITY, NONE) : F.floorAt(0, 0));
  const tops = (x: number) => {
    const [e, n] = d > 1 ? [(east / d) * x, (north / d) * x] : [0, 0];
    let top = topNear(list, s[0]! + e, s[1]! + n, CLEAR.r);
    // (a ship's island: read about it, its tail and its rotor's width)
    if (p.ship && Math.abs(d - x) < 400)
      for (const [de, dn] of ROUND) top = Math.max(top, F.floorAt(e + de, n + dn, Number.POSITIVE_INFINITY, NONE) ?? top);
    return top;
  };
  const guide = goStep(
    go.at,
    {
      ...{
        east,
        north,
        there: F.floorAt(east, north, Number.POSITIVE_INFINITY, list),
        height: S.height + F.K.skids[0]![2],
        radar: S.radar,
      },
      ...{ ve: F.state.v[0]! - ref[0]!, vn: F.state.v[1]! - ref[1]!, heading: S.heading, onGround: S.onGround },
      ...{ ahead: at, tops },
    },
    sec,
  );
  F.afcs.guide = wing ? wingGuide(F, guide, wing) : guide;
  if (wing) return;
  // (on the way: turned to the next one before it)
  if (go.to.length > 1 && d < GO.turn) {
    go.to.shift();
    const q = go.to[0]!;
    go.at = newGo({ land: !!q.land, hover: q.hover ?? 12, through: go.to.length > 1, phase: "cruise", v: go.at.v });
    c.onPilotMessage?.(c.heliApSay());
  } else if (go.at.phase === "done") {
    c.heliGoOff();
    c.onPilotMessage?.(go.at.land ? tf("Landed at {0}", p.name) : tf("Over {0}: the hover held", p.name));
  }
}

/** A carrier's spot for it, where it now is [rad], its heading, its velocity (fixed to the Earth); null: none at sea, its deck not read. */
function shipSpot(c: CameraController, kind: CarrierId) {
  const sp = (c.carriers ?? []).find((x) => x.kind === kind);
  if (!sp || !deckOf(kind)) return null;
  const P = carrierPose(sp, secOf(c.nowTime()), c.seaHs ?? 1);
  const [x, z] = VL_SPOT[kind];
  const g = cartToGeodetic(WGS84_A, WGS84_F, fromDeck(P, [x, CARRIER[kind].deck, z]) as Vec3);
  return { lat: g.lat, lon: g.lon, heading: sp.heading, v: P.v as Vec3 };
}
/** It flies itself onto a ship at sea — the one asked, else the nearest. What to say. */
function heliShip(this: CameraController, kind?: CarrierId): string {
  const F = this.flownHeli();
  if (!F) return t("No helicopter flown");
  const list = (this.carriers ?? []).filter((x) => !kind || x.kind === kind);
  const far = (k: CarrierId) => {
    const s = shipSpot(this, k);
    return s ? Math.hypot(...F.offsetTo(s.lat, s.lon)) : Number.POSITIVE_INFINITY;
  };
  const near = list.map((x) => ({ k: x.kind, d: far(x.kind) })).sort((a, b) => a.d - b.d)[0];
  if (!near) return t("No carrier at sea: send one first");
  if (!Number.isFinite(near.d)) return t("Its deck is still loading");
  const s = shipSpot(this, near.k)!;
  return this.heliGo([{ lat: s.lat, lon: s.lon, name: CARRIER[near.k].name, land: true, ship: near.k }]);
}

/** Its control system's way of helping: the one asked, or the next. What to say. */
function heliMode(this: CameraController, to?: AfcsMode): string {
  const F = this.flownHeli();
  if (!F) return t("No helicopter flown");
  const A = F.afcs;
  let next = to ?? AFCS_MODES[(AFCS_MODES.indexOf(A.mode) + AFCS_MODES.length - 1) % AFCS_MODES.length]!;
  if (this.heliRun!.sys.failed.autopilot && (next === "gtc" || next === "att")) {
    if (to) return t("Its autopilot computers have failed: damped at the best");
    next = "sas";
  }
  if (next !== A.mode) {
    // (bare or damped, nothing is held for the pilot)
    if (next === "off" || next === "sas") this.heliApOff();
    // (no jump: the lever where the blades are, the attitude it has the one it holds)
    const S = F.sensed();
    this.pilot.throttle = F.blades.collective;
    Object.assign(A, {
      mode: next,
      lever: F.blades.collective,
      trimPitch: S.pitch,
      ahead: S.ahead,
      right: S.right,
      place: null,
      height: null,
    });
    // (the trim it had learnt, not the dive nor the turn it is taken over in: a nose 27° down kept for its level flight, 27 Dec 2026)
    Object.assign(A, { iPitch: clamp(S.pitch - levelPitch(S.air), -0.08, 0.08), iBank: clamp(S.bank, -0.08, 0.08) });
  }
  return `${t(HELI_MODES[next].name)} — ${t(HELI_MODES[next].says)}`;
}

/** What breaks, or is mended (`on` false): what to say. */
function heliFail(this: CameraController, id: FailId, on = true): string {
  const R = this.heliRun;
  if (!R || !this.flownHeli()) return t("No helicopter flown");
  if (!hasFailure(R.sys, id)) return tf("No such failure: {0}", String(id));
  setFailure(R.sys, id, on);
  return on ? tf("Failure: {0}", t(FAILURES[id])) : tf("Mended: {0}", t(FAILURES[id]));
}

export type LineAction = "hook" | "drop" | "out" | "in" | "stop" | "cut";
/** What hangs under it: the belly hook's load taken or let go, the hoist's cable paid out, reeled in, stopped, cut. What to say. */
function heliLine(this: CameraController, what: LineAction, kind?: LoadKind): string {
  const R = this.heliRun;
  const F = this.flownHeli();
  if (!R || !F) return t("No helicopter flown");
  if (F.lost) return t("⇧X sets it down again where it took off.");
  const S = R.sys;
  const L = F.line;
  const V = unitsFor(this.s);
  const sling = L ? L.at !== HOIST.at : false;
  if (what !== "hook" && what !== "drop" && !F.K.hoist) return t("No hoist on this helicopter");
  if (what === "hook") {
    if (L) return sling ? t("A load hangs from the hook already") : t("The hoist's cable is out: the hook waits");
    const S0 = F.sensed();
    if (S0.radar > HOOK.line + 6 || Math.hypot(S0.ahead, S0.right) > 2) return t("The hook: a hover under 15 m, still");
    // (one lying under it taken up again; else a crate)
    const [near, k] = nearest(F, R.lying);
    const load = near ? near.kind : (kind ?? "crate");
    if (!(load in LOADS) || load === "hook" || load === "rescuer" || load === "survivor") return t("Nothing for the hook");
    const over = F.mass + LOADS[load].mass - F.K.limits.slung;
    if (over > 0) return tf("Too heavy by {0} kg", Math.ceil(over));
    if (near) R.lying.splice(k, 1);
    setSwitch(S, "hook", 1);
    F.line = hang(load, F.K.hook.at, HOOK.line, F.R, F.state.v);
    // (on the ground under it until the line is taut)
    F.line.r[2] = Math.max(F.line.r[2], LOADS[load].foot - (S0.radar - F.K.skids[0]![2]));
    return tf("On the hook: {0} kg, a line of {1}", LOADS[load].mass, V.fAlt(HOOK.line));
  }
  if (what === "drop") {
    if (!L || !sling) return t("Nothing on the hook");
    if (S.sw.hook === 0) return t("The hook is not armed: its switch first");
    L.free = true;
    return t("The load let go");
  }
  if (what === "cut") {
    if (!L || sling) return t("The hoist's cable is not out");
    L.free = true;
    R.cut = true;
    setSwitch(S, "cableCutter", 1);
    return t("The hoist's cable cut");
  }
  if (sling) return t("A load hangs from the hook already");
  if (what === "stop") {
    if (!L) return t("The hoist's cable is not out");
    L.asked = L.length;
    return tf("The hoist stopped: {0} of cable", V.fAlt(L.length));
  }
  if (!mayCrank(S, 0)) return t("The hoist: no current");
  if (R.cut) return t("The hoist's cable was cut");
  if (what === "in") {
    if (!L) return t("The hoist's cable is not out");
    L.asked = HOIST.stowed;
    return t("The hoist reels in");
  }
  if (Math.abs(F.sensed().air) > 31) return t("The hoist: under 110 km/h only");
  if (!L && F.sensed().radar < 4) return t("The hoist: in a hover, over 4 m");
  if (R.asked[3]! < 0.5) R.asked[3] = 1;
  if (!L) F.line = hang(kind === "hook" ? "hook" : "rescuer", HOIST.at, HOIST.stowed, F.R, F.state.v);
  F.line!.asked = HOIST.cable;
  return L ? t("The hoist pays out") : t("The rescuer goes down on the hoist");
}
/** the load lying nearest the hook's reach, its rank */
function nearest(F: HeliFlight, lying: HeliLoad[]): [HeliLoad | null, number] {
  let best: HeliLoad | null = null,
    at = -1,
    d = REACH;
  lying.forEach((x, k) => {
    const m = Math.hypot(...F.offsetTo(x.lat, x.lon));
    if (m < d && x.kind !== "rescuer" && x.kind !== "survivor") (best = x), (at = k), (d = m);
  });
  return [best, at];
}
/** What hangs, a frame on: let go and come to rest, it lies there; the hoist home, whoever was on it is aboard. */
function lineOn(c: CameraController, R: HeliRun) {
  const F = R.flight;
  const L = F.line;
  if (!L) return;
  if (L.free && (L.r[2] < -400 || (L.down && Math.hypot(...L.v) < 0.1))) {
    F.line = null;
    if (!L.down) return;
    const g = F.geodeticAt(L.r);
    R.lying.push({ kind: L.kind, lat: g.lat, lon: g.lon, h: g.h - LOADS[L.kind].foot, heading: F.sensed().heading });
    if (R.lying.length > LYING) R.lying.shift();
  } else if (!L.free && L.at === HOIST.at && L.asked <= HOIST.stowed && L.length <= HOIST.stowed + 0.02) {
    F.line = null;
    c.onPilotMessage?.(t("The hoist is home, the rescuer aboard"));
  } else if (!L.free && L.at !== HOIST.at && L.pull > F.K.hook.most * 9.81 * 3.5) {
    // (its line's own limit: a snatch, not a weight)
    L.free = true;
    c.onPilotMessage?.(t("The sling broke"));
  }
}

export type HeliAction =
  | "mode"
  | "ap"
  | "takeoff"
  | "land"
  | "plan"
  | "doors"
  | "engine1"
  | "engine2"
  | "relaunch"
  | "hook"
  | "hoist"
  | "search"
  | "floats"
  | "ship"
  | "recover"
  | "home"
  | "field"
  | "tour"
  | "guard";
/** Its switches, from the keys, the wheel, `__bh` and TARS: what to say. */
function heliSystem(this: CameraController, what: HeliAction): string {
  const R = this.heliRun;
  const F = this.flownHeli();
  if (!R || !F) return t("No helicopter flown");
  if (what === "mode") return this.heliHelp();
  if (what === "recover") return this.heliRecover();
  if (what === "home") return this.heliHome();
  if (what === "field") return this.heliField();
  if (what === "tour") return this.heliTour();
  if (what === "guard") return this.heliGuard();
  if (what === "ap") return this.heliAp();
  // (one key each: a load taken, then let go; the cable out, stopped on its way, reeled in)
  if (what === "hook") return this.heliLine(F.line && F.line.at !== HOIST.at && !F.line.free ? "drop" : "hook");
  if (what === "search") {
    if (!R.search && !mayCrank(R.sys, 0)) return t("The searchlight: no current");
    R.search = !R.search;
    return R.search ? t("Searchlight on: it looks where you look, or at what hangs") : t("Searchlight off");
  }
  if (what === "hoist") {
    const L = F.line;
    if (!L || L.at !== HOIST.at) return this.heliLine("out");
    const moving = Math.abs(L.asked - L.length) > 0.05 && !L.down;
    return this.heliLine(moving ? "stop" : L.down || L.length > HOIST.stowed + 0.1 ? "in" : "out");
  }
  if (what === "ship") return this.heliShip();
  if (what === "floats") {
    if (F.floats > 0 || R.swelling) return t("Its floats are out: ⇧X, set down again, folds them");
    if (R.sys.sw.floats === 0) return t("The floats are not armed: their switch first");
    if (Math.hypot(F.state.v[0]!, F.state.v[1]!) > FLOAT.most) return t("The floats: under 150 km/h only");
    R.swelling = true;
    return t("Emergency floats out");
  }
  if (what === "takeoff" || what === "land") return this.heliGo(null, what === "land");
  if (what === "plan") {
    // (the flight plan's points, from the one flown to; its last: landed at)
    const N = this.nav;
    const W = N.route.wps.slice(Math.max(N.lnav?.active ?? 0, N.route.wps.length > 1 ? 1 : 0));
    if (!W.length) return t("No flight plan: a place chosen on the map, or a plan first");
    return this.heliGo(W.map((w, k) => ({ lat: w.lat / DEG, lon: w.lon / DEG, name: w.name, land: k === W.length - 1 })));
  }
  if (what === "relaunch") {
    F.state.fuel = Math.max(F.state.fuel, F.K.fuel);
    // (an exercise: from its beginning)
    if (this.heliTask) return this.heliTaskStart(this.heliTask.task.id);
    // (off a ship: on it again, where it now is)
    const ship = R.ship;
    if (ship && shipSpot(this, ship)) {
      this.carrierLand(ship);
      return t("The helicopter set down again on the ship");
    }
    this.heliSet(R.home);
    this.heliShow();
    return F.onGround ? t("The helicopter set down again where it took off") : t("Water there: the helicopter hovers over it");
  }
  if (what === "doors") {
    const open = R.asked[2]! > 0.5;
    // (sliding doors: open in flight up to 60 kt, as the hoist flies)
    if (!open && Math.hypot(F.state.v[0]!, F.state.v[1]!) > 31) return t("The sliding doors: under 110 km/h only");
    R.asked[2] = R.asked[3] = open ? 0 : 1;
    return open ? t("Sliding doors closing") : t("Sliding doors opening");
  }
  const k = what === "engine1" ? 0 : 1;
  const S = R.sys;
  if (k && S.one) return tf("No such engine: {0}", "2");
  const said = this.heliSwitch(what, F.state.engines[k] || S.cranking[k] ? 0 : 2);
  if (S.sw[what] > 0 && !S.cranking[k]) return said;
  return tf(S.cranking[k] ? "Engine {0} starting" : "Engine {0} shut down", k + 1);
}
/** the supply tanks filled from what is aboard */
function fit(S: HeliSystems, fuel: number) {
  if (S.one) return void (S.supply = [Math.min(fuel, SUPPLY[0]), 0]);
  const share = Math.min(fuel / (SUPPLY[0] + SUPPLY[1]), 1);
  S.supply = [SUPPLY[0] * share, SUPPLY[1] * share];
}
/** A switch of its cockpit (heli/systems.ts SWITCHES) to a place, or to the next: what it now is. */
function heliSwitch(this: CameraController, id: SwitchId, v?: number): string {
  const R = this.heliRun;
  const F = this.flownHeli();
  if (!R || !F) return t("No helicopter flown");
  const S = R.sys;
  if (!hasSwitch(S, id)) return tf("No such switch: {0}", String(id));
  setSwitch(S, id, v ?? nextPlace(S, id));
  const says = `${nameOf(sayOf(S, id)[0])}: ${placeOf(S, id)}`;
  if (id === "engine1" || id === "engine2") {
    const k = id === "engine1" ? 0 : 1;
    // (lit again only from its switch, on its starter: a dry tank, a cut line, no current, it stays out)
    if (S.sw[id] === 0) F.state.engines[k] = S.cranking[k] = false;
    else if (!F.state.engines[k] && !S.cranking[k]) {
      if (F.lost || !mayRun(S, k)) return `${says} · ${tf("Engine {0} will not start", k + 1)}`;
      if (!mayCrank(S, k)) return `${says} · ${tf("Engine {0}: no current for its starter", k + 1)}`;
      S.cranking[k] = true;
    }
  }
  if (id === "position") this.s.navLights = S.sw.position > 0;
  if (id === "strobe") this.s.strobeLights = S.sw.strobe > 0;
  return says;
}
/** An engine's emergency switch pressed (its fuel, its air cut; again: open), or a bottle sent into it. What to say. */
function heliFire(this: CameraController, k: 0 | 1, bottle = false): string {
  const R = this.heliRun;
  if (!R || !this.flownHeli()) return t("No helicopter flown");
  if (k !== 0 && (k !== 1 || R.sys.one)) return tf("No such engine: {0}", String(k + 1));
  if (bottle)
    return pressBottle(R.sys, k)
      ? tf("Fire bottle into engine {0}: {1} left", k + 1, R.sys.bottles)
      : t(R.sys.bottles ? "Its emergency switch first" : "No fire bottle left");
  return tf(pressFire(R.sys, k) ? "Engine {0}: fuel and air cut" : "Engine {0}: fuel and air open", k + 1);
}
/** Its systems stepped with its flight: its engines by their switches and their fuel, its control system by its current. */
function systemsOn(c: CameraController, R: HeliRun, sec: number, drank: number) {
  const F = R.flight,
    S = R.sys,
    s = F.state;
  if (S.failed.fuelLeak) s.fuel = Math.max(s.fuel - LEAK * sec, 0);
  F.fanDriven = S.failed.tail ? 0 : 1;
  F.helped = helpOf(S);
  if (S.failed.autopilot && (F.afcs.mode === "gtc" || F.afcs.mode === "att")) {
    c.heliMode("sas");
    c.onPilotMessage?.(t("Its autopilot computers have failed: damped at the best"));
  }
  // (nothing turns the rotor: its way let go, the rest is the pilot's)
  if ((R.go || R.tour) && !F.driven && !(F.onGround && s.engines.some(Boolean))) {
    c.heliGoOff();
    c.onPilotMessage?.(F.K.engines > 1 ? t("Autopilot off — both engines out") : t("Autopilot off — engine out"));
  }
  lineOn(c, R);
  // (armed, its floats go off by themselves as it meets the water)
  if (F.wet && S.sw.floats > 0 && !R.swelling && F.sensed().radar < FLOAT.near && F.state.v[2]! < 0.2 && !F.lost) {
    R.swelling = true;
    c.onPilotMessage?.(t("Emergency floats out"));
  }
  if (R.swelling) F.floats = Math.min(F.floats + sec / FLOAT.fill, 1);
  if (F.twigs > 0.15 && !R.told.twigs) {
    R.told.twigs = true;
    c.onPilotMessage?.(t("The rotor cuts into the leaves: out of there"));
  }
  if (R.search && !mayCrank(S, 0)) R.search = false;
  // (H8: its rotor's brake: with the engine out, under four tenths of its speed — it would burn over that)
  const X = s.heli.rotor;
  if (S.sw.rotorBrake && !s.engines.some(Boolean) && X.omega < 0.44 * F.K.main.omega) X.omega = Math.max(X.omega - 1.6 * sec, 0);
  for (const k of [0, 1] as const) {
    if (S.cranking[k] && S.n1[k] >= LIT_N1 && mayRun(S, k)) {
      S.cranking[k] = false;
      s.engines[k] = !F.lost;
      c.onPilotMessage?.(tf("Engine {0} running", k + 1));
    }
    if (s.engines[k] && !mayRun(S, k)) {
      s.engines[k] = false;
      c.onPilotMessage?.(tf("Engine {0} shut down", k + 1));
    }
    s.idle[k] = S.sw[k ? "engine2" : "engine1"] === 1 || (k === 0 && S.sw.training > 0 && s.engines[1] && !F.onGround);
  }
  // (its lights, set elsewhere too)
  S.sw.position = c.s.navLights ? 1 : 0;
  S.sw.strobe = c.s.strobeLights ? 1 : 0;
  stepSystems(S, {
    ...{ dt: sec, fuel: s.fuel, drank, engines: s.engines, torque: F.out?.torque ?? [0, 0], nr: F.out?.nr ?? 1 },
    ...{ onGround: F.onGround, oat: oatOf(F.height()) },
  });
  if (F.afcs.mode !== "off" && !avionics(S, 0) && !avionics(S, 1)) {
    c.heliMode("off");
    c.onPilotMessage?.(t("No current: its control system lets go"));
  }
}

/** The camera onto it at time `tt`: its ship frame's origin, on its axes. */
function poseAt(c: CameraController, tt: number) {
  const R = c.heliRun;
  if (!R) return;
  const F = R.flight;
  const [f, l, u] = F.axes();
  const com = VESSELS.h145.com;
  const p = F.position();
  // (its place is its centre of gravity's: the origin under it)
  const o = [0, 1, 2].map((k) => (p[k]! - l[k]! * com[0] - u[k]! * com[1] - f[k]! * com[2]) / M_METRES) as Vec3;
  R.view.axes = F.localAxes();
  const home = homeOf(tt);
  const X = fromBodyFixed("earth", o, tt);
  const v = home(F.velocity());
  const Vg = groundVelocity("earth", X, tt);
  shipPose(c, X, home(f), home(u), [0, 1, 2].map((i) => Vg[i]! + v[i]! / C_MPS) as Vec3);
  c.sync();
}

/** A frame of it flown. */
function heliStep(this: CameraController, dt: number, pad: ReturnType<GamepadInput["poll"]>) {
  const s = this.s;
  if (!this.heliRun) {
    const why = this.heliStart();
    if (why) {
      if (this.heliWhy !== why) this.onPilotMessage?.(why);
      this.heliWhy = why;
      return;
    }
    this.heliWhy = null;
  }
  const R = this.heliRun!;
  const F = R.flight;
  const Msec = 4.925490947e-6 * s.massSolar;
  if (s.timeSpeed * Msec > AIR_WARP) {
    s.timeSpeed = this.warpSet = AIR_WARP / Msec;
    if (!this.airWarpSaid) this.onPilotMessage?.(tf("In the air: the time warp held at ×{0}", AIR_WARP));
    this.airWarpSaid = true;
  }
  const simDt = s.animate ? timeRate(s) * dt : 0;
  const sec = simDt * Msec;
  R.running = dt > 0 ? sec / dt : 0;
  // (the ships' decks, the pads: this frame's)
  this.carrierStep?.();
  const inp = this.pilotInput(pad);
  if (Object.values(inp).some((x) => x !== 0)) this.activity = performance.now();
  // (the lever its control system's own: the hands-on hover's, its autopilot's in « att » — taken back, it is where the blades are)
  const gtc = F.afcs.mode === "gtc" || !!R.go || !!F.afcs.fall || vertical(F.afcs);
  // (the lever: the keys move it — with the hands-on hover they ask a climb, let go the height is held)
  if (s.animate) this.pilot.throttle = gtc ? F.blades.collective : clamp(this.pilot.throttle + inp.throttle * 0.45 * dt, 0, 1);
  windOf(this, F, sec);
  // (a controller's own lever — a HOTAS's —: with the hands-on hover its middle holds the height, over it climbs, under it comes down)
  const own = gtc && this.leverWas !== null ? this.leverWas * 2 - 1 : 0;
  const lever = Math.abs(own) > LEVER_DEAD ? (own - Math.sign(own) * LEVER_DEAD) / (1 - LEVER_DEAD) : 0;
  helpOn(this, R);
  goOn(this, R, sec);
  tourOn(R);
  shieldOn(this, R, () => aboutNow(R, sec));
  stripOn(R);
  const guided = !!(R.go || R.tour);
  const fuel = F.state.fuel;
  const waited = F.wait > 0;
  F.advance(sec, {
    ...{ roll: clamp(inp.roll, -1, 1), pitch: clamp(inp.pitch, -1, 1), yaw: clamp(inp.yaw, -1, 1) },
    ...{ lever: this.pilot.throttle, climb: gtc ? clamp(inp.throttle + lever, -1, 1) : 0 },
  });
  if (waited && !(F.wait > 0)) overSea(this);
  // (before its systems: an engine an exercise cuts stops in this frame)
  heliTaskStep(this, R, sec);
  if (sec > 0) systemsOn(this, R, sec, Math.max(fuel - F.state.fuel, 0));
  // (the hand on a stick: the controls back)
  if (guided && (R.go || R.tour) && !F.afcs.guide && sec > 0) {
    this.heliGoOff();
    this.onPilotMessage?.(t("Autopilot off — the stick"));
  }
  fleet.fuel[F.K.id] = F.state.fuel;
  R.doors = R.doors.map((d, k) => d + clamp(R.asked[k]! - d, -sec / DOOR_S, sec / DOOR_S));
  if (F.lost) this.heliApOff();
  if (F.lost && R.said !== F.lost) {
    R.said = F.lost;
    const why = heliLoss(F)!;
    if (this.damageOn) {
      this.airFlight.failure = why;
      this.onCraftLost?.(why);
    } else {
      // (no damage: set upright where it is)
      this.onPilotMessage?.(why);
      const g = F.geodetic();
      const [f] = F.localAxes();
      F.place({ lat: g.lat, lon: g.lon, heading: Math.atan2(f[0], f[1]) });
      R.said = null;
    }
  }
  const [fl, , ul] = F.localAxes();
  easeHeading(R.view, droneHeading(fl, ul, [0, 0, 0]), sec);
  const t1 = this.nowTime() + simDt;
  this.properTime += simDt;
  this.shipTime = t1;
  poseAt(this, t1);
}

/** The game's weather at it (as the drone's): the mean wind at its height, the turbulence, the gusts, into its air. */
function windOf(c: CameraController, F: HeliFlight, sec: number) {
  const s = c.s;
  c.windHome = null;
  if (!(s.wind > 0 || s.weather !== "fair")) {
    F.wind.fill(0);
    c.windNow = null;
    c.weatherNow = null;
    return;
  }
  const D = 180 / Math.PI;
  const g = F.geodetic();
  const days = daysOf(c.nowTime());
  const wx = (c.weatherNow = weatherHere(s, { body: "earth", lat: g.lat * D, lon: g.lon * D }, days, c.weatherReal, frameNow() / 1000));
  const v = F.state.v;
  const V = Math.hypot(v[0]! - F.wind[0]!, v[1]! - F.wind[1]!, v[2]! - F.wind[2]!);
  const w = c.weather.step(wx.wind, Math.max(F.overGround() ?? 0, 0), g.lat * D, g.lon * D, days, V, sec);
  F.wind.set(w);
  c.windNow = { speed: Math.hypot(w[0], w[1]), from: (Math.atan2(-w[0], -w[1]) * D + 360) % 360 };
}

/** Its chase, on the world's horizon: behind its nose's heading, eased. */
export function heliChase(R: HeliRun, k: number): MountPose {
  const [f, l, u] = R.view.axes;
  const on = (w: Vec3): Vec3 => [
    w[0] * l[0] + w[1] * l[1] + w[2] * l[2],
    w[0] * u[0] + w[1] * u[1] + w[2] * u[2],
    w[0] * f[0] + w[1] * f[1] + w[2] * f[2],
  ];
  const [x, y] = R.view.h;
  const mast = on([0, 0, 1.6]);
  const at = (back: number, up: number): Vec3 => {
    const q = on([-x * back, -y * back, up]);
    return [q[0] + mast[0], q[1] + mast[1], q[2] + mast[2]];
  };
  return { eye: at(19 * k, 4.2 * k), aim: at(-9, 0.4), up: on([0, 0, 1]) };
}

/** About it, on the world's horizon too: it banks and pitches, the world does not. */
export function heliAround(R: HeliRun, o: { yaw: number; pitch: number; dist: number }): MountPose {
  const c = VESSELS[R.flight.K.id].centre;
  const P = droneAround(R.view, o);
  return { eye: [P.eye[0] + c[0], P.eye[1] + c[1], P.eye[2] + c[2]], aim: [...c], up: P.up };
}

/** What draws it now (heli/pose.ts). */
function heliPoseNow(this: CameraController): HeliPose {
  const R = this.heliRun;
  if (!R) return restHeli(heliKind());
  const F = R.flight,
    s = F.state,
    X = s.heli.rotor;
  const share = X.omega / F.K.main.omega;
  return heliPose(
    {
      ...{
        turn: s.turn,
        fan: s.fan,
        omega: X.omega,
        fanOmega: share * F.K.fan.omega,
        b0: X.b0,
        bx: X.bx,
        by: X.by * F.K.turn,
        ...F.pitch(),
      },
      ...{ pedal: -F.blades.pedal, doors: R.doors, landing: this.s.landingLights ? 1 : 0 },
    },
    Math.min(R.running, 1),
    F.K,
  );
}

/** Its sound this frame (audio/heli-voice.ts); null: none flown. */
function heliSound(this: CameraController): HeliVoice | null {
  const F = this.flownHeli();
  const o = F?.out;
  if (!F || !o || F.lost) return null;
  const S = F.sensed();
  return heliVoice({
    ...{ omega: F.state.heli.rotor.omega, blades: F.K.main.blades, fanOmega: o.nr * F.K.fan.omega, fanBlades: F.K.fan.blades },
    ...{ load: o.thrust / (F.mass * 9.81), pedal: F.blades.pedal, air: Math.hypot(S.air, S.slip), climb: S.climb, ring: o.ring },
    power: F.state.engines.slice(0, F.K.engines).map((on, k) => (on ? o.torque[k]! / F.K.limits.takeoff : null)),
  });
}

/** The speed never to pass, with the engines that carry it [m/s]. */
const vneOf = (F: HeliFlight): number => {
  const L = F.K.limits;
  const on = F.state.engines.slice(0, F.K.engines);
  return !F.driven ? L.vneOff : on.every(Boolean) ? L.vne : L.vneOei;
};

/** What it says of itself (`__bh.heli`, TARS, the tests). */
function heliNow(this: CameraController) {
  const F = this.flownHeli();
  if (!F) return null;
  const S = F.sensed(),
    o = F.out,
    D = 180 / Math.PI;
  const g = F.geodetic();
  return {
    ...{ lat: g.lat * D, lon: g.lon * D, h: g.h, agl: (F.overGround() ?? Number.NaN) - standing(F.K) },
    ...{ heading: (S.heading * D + 360) % 360, pitch: S.pitch * D, bank: S.bank * D, waits: F.wait > 0 },
    ...{ ahead: S.ahead, right: S.right, climb: S.climb, air: S.air },
    machine: F.K.id,
    ...{ mode: F.afcs.mode, holds: { place: !!F.afcs.place, height: F.afcs.height !== null, heading: F.afcs.heading !== null } },
    ...{ radar: S.radar, over: S.torque },
    ...{ blades: { ...F.blades }, nr: o?.nr ?? 1, torque: o ? [...o.torque] : [0, 0], ring: o?.ring ?? 0, stall: o?.stall ?? 0 },
    ...{
      engines: F.state.engines.slice(0, F.K.engines),
      driven: F.driven,
      // (its speed as its dial says it, the most it may fly now [m/s])
      ...{ ias: Math.max(S.air * Math.sqrt(F.air(g.h).rho / 1.225), 0), vne: vneOf(F) },
      fuel: F.state.fuel,
      mass: F.mass,
      onGround: F.onGround,
      lost: F.lost,
      struck: F.lost ? F.struck : null,
      touch: F.touch,
      wet: F.wet,
      floats: F.floats,
      armed: this.heliRun!.sys.sw.floats > 0,
      on: F.onGround ? (F.floored ? (F.under?.what ?? "roof") : F.wet ? "water" : "ground") : null,
    },
    doors: [...(this.heliRun?.doors ?? [])],
    ap: apNow(F),
    go: goNow(this.heliRun!),
    tour: tourNow(this.heliRun!),
    to: placesNow(this.heliRun!),
    // (its protections: on, acting now; its autorotation flown by itself — heli/afcs.ts)
    ...{ guard: this.s.heliProtect !== false, shield: shielding(this.heliRun!), fall: F.afcs.fall },
    search: this.heliRun!.search,
    task: this.heliTaskState(),
    trouble: troubleNow(this.heliRun!.sys),
    line: lineNow(F),
    lying: this.heliRun!.lying.map((x) => ({ ...x, lat: x.lat * D, lon: x.lon * D, heading: x.heading * D })),
  };
}
/** what its alerts say of its systems (ui/hud/alerts.ts): each engine afire, its hydraulics' help, its gearbox's oil, its current, its tail's drive */
const troubleNow = (S: HeliSystems) => ({
  fire: [...S.fire] as [boolean, boolean],
  heavy: helpOf(S) < 0.5,
  oil: S.mgb.p < 1,
  generators: S.volts.gen.filter((v) => v > LIVE_V).length,
  tail: S.failed.tail,
});
/** what hangs: its place from the craft's centre of gravity [m: east, north, up], its cable [m], its pull [N], the lean of it [°] */
const lineNow = (F: HeliFlight) => {
  const L = F.line;
  if (!L) return null;
  return {
    ...{ from: L.at !== HOIST.at ? ("hook" as const) : ("hoist" as const), kind: L.kind, length: L.length, asked: L.asked },
    ...{ r: [...L.r] as Vec3, pull: L.pull, lean: lean(L, F.R), down: L.down, free: L.free },
  };
};
const apNow = (F: HeliFlight) => {
  const U = F.afcs.up;
  if (Object.values(U).every((x) => x === null)) return null;
  return {
    hdg: U.hdg === null ? null : (U.hdg * DEG + 360) % 360,
    ...{ ias: U.ias, vs: U.vs, crht: U.crht },
    alt: U.alt === null ? null : U.alt + F.anchor.h - geoidHere(F),
  };
};
/** where it flies itself, for its map [°]: the places left, or the one it goes round; null: nowhere */
const placesNow = (R: HeliRun) => {
  const p = R.go?.to ?? (R.tour ? [R.tour] : null);
  return p?.map((x, k) => ({ lat: x.lat * DEG, lon: x.lon * DEG, name: x.name, active: k === 0 })) ?? null;
};
const tourNow = (R: HeliRun) =>
  R.tour && { name: R.tour.name, r: R.tour.at.r, facing: R.tour.at.facing, dist: Math.hypot(...R.flight.offsetTo(R.tour.lat, R.tour.lon)) };
const goNow = (R: HeliRun) => {
  if (!R.go) return null;
  const p = R.go.to[0]!;
  return { name: p.name, land: !!p.land, phase: R.go.at.phase, dist: Math.hypot(...R.flight.offsetTo(p.lat, p.lon)), left: R.go.to.length };
};

/** Puts these methods on the controller's prototype (controls.ts, once). */
export function installHeliFlight(C: { prototype: CameraController }) {
  Object.assign(C.prototype, {
    ...{
      heliStart,
      heliStep,
      heliLeave,
      heliSet,
      heliAir,
      heliTake,
      heliMode,
      heliSystem,
      heliSwitch,
      heliFire,
      heliFail,
      heliLine,
      heliNow,
      heliSound,
      heliAp,
      heliApOff,
      heliApSay,
      heliGo,
      heliGoOff,
      heliPoseNow,
      heliShow,
      heliShip,
      flownHeli,
    },
  });
}

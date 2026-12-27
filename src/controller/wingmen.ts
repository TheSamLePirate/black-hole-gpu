// The CameraController — the AI wingmen (docs/PLAN-AVIATION-AAA.md, F3): one to three F-35s flying with the
// flown one (game/aijet.ts: the real aircraft's forces and its law's way of flying), each its place in the flight
// (Two, Three, Four) in the formation chosen; the leader's orders carried out — the formation, the spacing, the
// break, the hold stacked by place, home, cover (the combat spread high), attack the leader's lock, engage the
// hostiles (in a fight: pursued, their AIM-120 and AIM-9X fired, the aggressors going after them too: hit, lost);
// their radio — the orders acknowledged, the contacts called, Fox, Splash, hit, down —; drawn, on the radar by
// the datalink, sent to the room (the host flies them).
// (Its methods, out of controls.ts: installed on its prototype — `this` the controller.)
import { texacoCmd, texacoSteady } from "./texaco";
import { bfmState, bfmStep, bfmToCmd } from "../game/bfm";
import { jdamFall } from "../game/attack";
import { isGround, type Target } from "../game/combat";
import { damagePack } from "../game/damage";
import { runwaySitesNear } from "../world/fieldsite";
import { AI_PROFILES, AiJet, type AiCmd, type Ground, headingOf } from "../game/aijet";
import { type FleetOrder, GUN_SLOT, ICPT_SLOT, orderCmd, type OrderState, ROCK } from "../game/fleetorders";
import { geoidDeg } from "../system/geoid";
import { airlinerInstance, type TrafficCraft, type TrafficInstance } from "./traffic";
import type { AirlinerId } from "../ship";
import { bankAccel, type FormCraft, type FormSlot, formationBank } from "../game/formation";
import { type CrossTurn, crossTurnNew, crossTurnStep, easeSlot, landingSlot, TAKEOFF, TAKEOFF_SLOTS } from "../game/formflow";
import { formSlotFor } from "./formation";
import type { FormationId, Spacing } from "../game/formations";
import { type IcptPhase, interceptStep } from "../game/intercept";
import { altHoldGamma, hdgHoldBank, wrapPi } from "../game/jet";
import { BREAK_BANK, type Order } from "../game/orders";
import { holdRadius, type Racetrack, racetrackHeading } from "../game/racetrack";
import { enu } from "../game/challenges";
import { gcCourse, gcDest, gcDist } from "../game/flightplan";
import { SITES } from "../game/sites";
import type { RadarObject } from "../game/radar";
import { restPose, type F35Pose } from "../f35/model";
import { JetPoser } from "../f35/pose";
import { tr } from "../i18n";
import { cartToGeodetic, geodeticNormal, geodeticToCart, WGS84_A, WGS84_F } from "../system/ellipsoid";
import { fallStep, startFall, type WreckFall } from "../game/wreckfall";
import { bodyFixedOf, groundRelief } from "../system/our-surface";
import { solarBody } from "../system/solar";
import { earthView } from "./netcraft";
import { unitsFor } from "../ui/unitsys";
import { fleet } from "../fleet";
import type { Vec3 } from "../math/vec3";
import type { CameraController } from "../controls";

declare module "../controls" {
  interface CameraController {
    wingStep: typeof wingStep;
    wingShips: typeof wingShips;
    wingOrder: typeof wingOrder;
    wingCount: typeof wingCount;
    wingHurt: typeof wingHurt;
    /** one of our wingmen's wreck crashed (where: the Earth's coordinates [m]; broken up in the air): the room told
     *  (ui/netmatch.ts) */
    onWingCrash?: (k: number, p: number[], broke: boolean) => void;
  }
}

type V3 = [number, number, number];
const D = Math.PI / 180;
const R_MEAN = 6_371_008.8;
const NAMES: Record<number, { fr: string; en: string }> = {
  2: { fr: "Deux", en: "Two" },
  3: { fr: "Trois", en: "Three" },
  4: { fr: "Quatre", en: "Four" },
  5: { fr: "Cinq", en: "Five" },
  6: { fr: "Six", en: "Six" },
  7: { fr: "Sept", en: "Seven" },
  8: { fr: "Huit", en: "Eight" },
};
/** the air fleet's members at most (the leader, three F-35 wingmen, the others added — PLAN-GUERRE-AAA W1) */
export const FLEET_MAX = 8;
/** the wingspans the formation's places are made for: the F-35's [m]; the others' places scaled by theirs */
const SPAN: Record<"f35" | "a320", number> = { f35: 10.7, a320: 35.8 };

export type WingMode =
  | "form"
  | "free"
  | "break"
  | "hold"
  | "rtb"
  | "cover"
  | "attack"
  | "engage"
  | "ground"
  | "approach"
  | "rollout"
  /** flying its own order (PLAN-GUERRE-AAA W2 — game/fleetorders.ts: orbit, goto, route, follow, land) */
  | "order"
  /** on the A320 tanker's hose (W8 — controller/a320tanker.ts): to its slots on the formation's law, the contact flown there */
  | "refuel"
  /** TEXACO, the tanker (W8 — controller/texaco.ts): its racetrack flown, the fight's stand-in placed from it */
  | "tanker";

/** An AI wingman: its place (2…4), its craft, what it does, its state for each mode, its health and stores. */
export interface Wingman {
  k: number;
  jet: AiJet;
  /** added to the air fleet (W1: an A320, an F-35 left by the pilot for another) — not one of the setting's wingmen,
   *  kept whatever their count; its callsign (an airliner's) */
  extra?: boolean;
  cs?: string;
  /** what it shows (its gear moving, flaps, brakes, thrust, surfaces, lights — memberVis): drawn here, sent to the room,
   *  recorded — Sam, 1 Dec 2026: « chaque donnée des avions doit être transmise … pour qu'ils soient bien affichés » */
  vis?: MemberVis;
  /** its role (W2): a wingman in the leader's formation (the leader's orders its), or on its own (`auto`: its order alone);
   *  its order and its progress; its own runway when it lands at a field (its approach's touchdown — the leader's else) */
  role?: "wing" | "auto";
  /** a real flight taken over (W3 — controller/airfleet.ts fleetTakeTraffic): its type, its mesh and length (drawn as it was, its
   *  livery by its callsign and registration), flown on the A320's aerodynamics scaled to its mass (Sam, 1 Dec 2026) */
  airliner?: { type: string; mesh: AirlinerId; len: number; span: number; reg: string; hex: string } | null;
  order?: FleetOrder | null;
  ord?: OrderState;
  td?: { p: number[]; hdg: number } | null;
  /** an engine destroyed (W3: its thrust halved — W4 makes the damage its zones') */
  engineOut?: boolean;
  /** its fight's brain (game/bfm.ts, W6): the manoeuvre it flies, those it flew */
  bfm?: import("../game/bfm").BfmState;
  /** its damage by zones (game/damage.ts, W4): its AI flown with its effects; passed on with it at a take-over */
  dmg?: import("../game/damage").DamageState;
  mode: WingMode;
  phase: IcptPhase;
  mem: { iA: number; iU: number };
  /** the free flight's (after a break) heading and height held, the break's heading, the hold's racetrack */
  hdg: number;
  alt: number;
  brk: number | null;
  hold: { fix: { lat: number; lon: number }; R: Racetrack } | null;
  /** (3 Dec 2026) its hold the one over the ship its leader lands on (no formation landing on a deck): back in formation once he
   *  is off it again */
  deckHold?: boolean;
  home: { lat: number; lon: number; name: string } | null;
  /** attack: the fight's target id it goes after; its missiles left, its next shot's time, those it fired */
  target: number | null;
  /** (W13e) its GBU-32s left (a ground target assigned: its bomb run), when it last released one [s of the fight] */
  bombs?: number;
  relAt?: number;
  /** (W14e) its time over its target [s of the fight's clock] (the team's TOT, its slot), none: as soon as it can */
  tot?: number;
  aim120: number;
  aim9x: number;
  nextShot: number;
  fired: { id: number; target: number; at: number }[];
  hp: number;
  alive: boolean;
  /** shot down: its wreck out of control to the ground (game/wreckfall.ts — a player's craft's fall), until it ends */
  wreck?: WreckFall | null;
  /** its slot's distance [m] (in formation, in cover), its last commands */
  dist: number;
  cmd: AiCmd | null;
  /** the slot flown now (moving to the formation's — game/formflow.ts), its tactical turn's state */
  now: FormSlot | null;
  turn: CrossTurn;
}

/** The lights' bits (MemberVis.lights). */
export const LIGHT = { NAV: 1, BEACON: 2, STROBE: 4, LANDING: 8, TAXI: 16 } as const;

/**
 * What a member shows, as a player's craft sends it (net/proto.ts Visual's figures) and its lights: the throttle 0…1, the afterburner
 * (1 dry … 2.5), the gear out 0…1 (moving over its time), the flaps 0…1, the air brake / spoilers 0…1, the commands −1…1 (pitch: nose
 * up, roll: right, yaw: nose right), the angle of attack [°], the lights' bits (LIGHT).
 */
export interface MemberVis {
  throttle: number;
  boost: number;
  gear: number;
  flaps: number;
  brake: number;
  pitch: number;
  roll: number;
  yaw: number;
  alpha: number;
  lights: number;
}

/** the gear's travel [s]: the F-35's, the A320's */
const GEAR_TIME = { f35: 6, a320: 10 } as const;

/**
 * A member's configuration as a crew sets it, then what it shows (a frame `dt` [s]): the gear down on the ground, on its approach, and
 * in formation with its leader's (the flight's signal) — moved over its time —; the flaps by its speed (its approach's), the spoilers braking on
 * the ground; the commands from what the AI asks against what it flies; the lights (navigation and beacon always, the strobes in the
 * air, the landing lights under 3 000 m or the gear down, the taxi light rolling).
 */
function memberVis(w: Wingman, dt: number, leaderGear: boolean): MemberVis {
  const J = w.jet;
  const P = J.prof;
  const ground = !!J.gnd;
  // (in formation the gear goes down with the leader's — the flight's signal —; on its own approach and on the ground, its own)
  J.gearDown = ground || w.mode === "approach" || w.mode === "rollout" || w.mode === "ground" || (leaderGear && w.mode === "form");
  // (the flaps by speed, its approach's: CONF 1 under 1.9 × its approach speed, CONF 2 under 1.5, FULL under 1.25 — early enough that a
  // clean airliner on its glide can still slow down: set by the speed it had to lose first, it touched down at 136 m/s, 1 Dec 2026)
  const V = J.V;
  J.flap = ground && V < 5 ? 0 : V < P.approach * 1.25 ? 1 : V < P.approach * 1.5 ? 0.5 : V < P.approach * 1.9 ? 0.25 : 0;
  const prev = w.vis;
  const target = J.gearDown ? 1 : 0;
  const step = dt / GEAR_TIME[P.id];
  const gear = prev
    ? Math.min(Math.max(prev.gear + Math.sign(target - prev.gear) * step, Math.min(prev.gear, target)), Math.max(prev.gear, target))
    : target;
  const c = w.cmd;
  const clamp1 = (x: number) => Math.max(-1, Math.min(1, x));
  const lights =
    LIGHT.NAV |
    LIGHT.BEACON |
    (ground ? 0 : LIGHT.STROBE) |
    (J.gearDown || (!ground && J.h < 3000) ? LIGHT.LANDING : 0) |
    (ground && V > 2 ? LIGHT.TAXI : 0);
  return {
    throttle: J.throttle,
    boost: 1 + J.ab * 1.5,
    gear,
    flaps: J.flap,
    brake: ground && c?.brake ? 1 : 0,
    pitch: clamp1((J.n - 1) * 0.4),
    roll: c ? clamp1((c.bank - J.phi) * 1.5) : 0,
    yaw: 0,
    alpha: (J.alpha * 180) / Math.PI,
    lights,
  };
}

/** Another's AI wingman as the room sends it (10 times a second): its place, its velocity, its nose and top. */
export interface RemoteWing {
  k: number;
  p: number[];
  v: number[];
  f: number[];
  u: number[];
  /** shot down, falling to its crash */
  x?: 1;
  /** its type when not an F-35 (an A320 of the air fleet — PLAN-GUERRE-AAA W1; « ejc » a pilot ejected — W5: `s` his phase 0 seat, 2
   *  canopy, 3 landed, and his water), its callsign (an airliner's) */
  t?: "a320" | "ejc";
  cs?: string;
  /** what it shows, packed (visPack): throttle, boost, gear, flaps, brake, pitch, roll, yaw, alpha, lights */
  s?: number[];
  /** its damage, packed (game/damage.ts damagePack — W4): its zones, its engines' fire — its smoke and flames drawn here */
  d?: number[];
  /** (W10) on its own (`a`: role « auto », else a wingman), a taken-over airliner's real type (« B738 »…), the tanker (`tk`: TEXACO) */
  r?: "a";
  ty?: string;
  j?: "tk";
}

/** A member's visual state packed for the room (2 decimals; the lights' bits) and read back (untrusted: bounded). */
export const visPack = (v: MemberVis): number[] =>
  [v.throttle, v.boost, v.gear, v.flaps, v.brake, v.pitch, v.roll, v.yaw, v.alpha].map((x) => Math.round(x * 100) / 100).concat(v.lights);
export function visRead(s: unknown): MemberVis | null {
  if (!Array.isArray(s) || s.length !== 10 || !s.every((x) => Number.isFinite(x))) return null;
  const c = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
  const n = s as number[];
  return {
    throttle: c(n[0]!, 0, 1),
    boost: c(n[1]!, 1, 2.5),
    gear: c(n[2]!, 0, 1),
    flaps: c(n[3]!, 0, 1),
    brake: c(n[4]!, 0, 1),
    pitch: c(n[5]!, -1, 1),
    roll: c(n[6]!, -1, 1),
    yaw: c(n[7]!, -1, 1),
    alpha: c(n[8]!, -30, 60),
    lights: c(Math.round(n[9]!), 0, 31),
  };
}

/** A wingman's wreck still falling (shot down, not yet crashed). */
export const fallingW = (w: Wingman) => !w.alive && !!w.wreck && !w.wreck.end;
/** A wingman as drawn and sent: its place, velocity, nose and top — alive, its craft's; falling, its wreck's. */
export function poseOf(w: Wingman): { p: number[]; v: number[]; fwd: number[]; up: number[] } {
  if (w.wreck && !w.alive) return { p: w.wreck.p, v: w.wreck.v, fwd: w.wreck.fwd, up: w.wreck.up };
  const A = w.jet.axes();
  return { p: w.jet.p, v: w.jet.v, fwd: A.fwd, up: A.up };
}

/** Our wingmen as sent to the room. */
export function wingsOut(c: CameraController): RemoteWing[] {
  const r = (x: number, k = 10) => Math.round(x * k) / k;
  return (
    (c.wing?.list ?? [])
      .filter((w) => w.alive || fallingW(w))
      .map((w): RemoteWing => {
        const P = poseOf(w);
        return {
          k: w.k,
          p: P.p.map((x) => r(x)),
          v: P.v.map((x) => r(x)),
          f: P.fwd.map((x) => r(x, 1000)),
          u: P.up.map((x) => r(x, 1000)),
          ...(w.alive ? {} : { x: 1 as const }),
          ...(typeOf(w) === "a320" ? { t: "a320" as const } : {}),
          ...(w.cs ? { cs: w.cs } : {}),
          ...(w.vis ? { s: visPack(w.vis) } : {}),
          ...(w.alive && damagePack(w.dmg) ? { d: damagePack(w.dmg)! } : {}),
          ...(w.role === "auto" ? { r: "a" as const } : {}),
          ...(w.airliner?.type ? { ty: w.airliner.type.slice(0, 8) } : {}),
          ...(w.texaco ? { j: "tk" as const } : {}),
        };
      })
      // (the pilot ejected first — W10: the fleet full, its eight places cut him off at the other end)
      .reduce((out, x) => out.concat(x), ejectOut(c))
  );
}

/** Our pilot ejected as the room is sent him (W5): place 99, type « ejc », `s` [his phase — 0 seat, 2 canopy, 3 landed —, his water]. */
function ejectOut(c: CameraController): RemoteWing[] {
  const E = c.ejection?.E;
  if (!E || E.phase === "aboard") return [];
  const r = (x: number, k = 10) => Math.round(x * k) / k;
  const ph = E.phase === "landed" ? 3 : E.mainAt !== null && E.t - E.mainAt > 0.8 ? 2 : 0;
  return [
    {
      k: 99,
      p: E.p.map((x) => r(x)),
      v: E.v.map((x) => r(x)),
      f: E.fwd.map((x) => r(x, 1000)),
      u: E.up.map((x) => r(x, 1000)),
      t: "ejc",
      s: [ph, E.water ? 1 : 0],
    },
  ];
}

/** The wingmen flying (null when none), the contacts already called (by radar id), the last call's time. */
export interface WingState {
  list: Wingman[];
  called: Set<string>;
  callAt: number;
  t: number;
  /** out of the air since (the flown craft on the ground, not an F-35): gone after 5 s */
  away: number;
  /** the leader's place last frame (a placing — a fight's start, a teleport —: mustered again about him) */
  lastP: number[] | null;
  /** a formation take-off: the runway's line (the leader's place and heading when mustered), when he began his roll */
  runway?: { p0: number[]; hdg: number; rollAt: number | null };
  /** a formation landing: the leader on his final last frame; where he touched down and his heading (those still in
   *  the air then fly their own approach to it) */
  wasFinal?: boolean;
  td?: { p: number[]; hdg: number } | null;
}

export const nameOf = (k: number) => tr(NAMES[k] ?? { fr: `${k}`, en: `${k}` });
/** A member's name: its callsign (an airliner's), else its place in the flight. */
export const memberName = (w: Pick<Wingman, "k" | "cs">) => w.cs ?? nameOf(w.k);
/** The leader's type: the flown craft's (an A320 or an F-35). */
const leaderType = (): "f35" | "a320" => (fleet.active === "a320" ? "a320" : "f35");
/** A member's type (its AI craft's profile). */
export const typeOf = (w: Wingman) => w.jet.prof.id;

/**
 * A member's place in the formation (behind and beside the leader [m]): the table's for Two to Four; the others in a
 * second echelon behind, alternately right and left — each scaled by the wider wingspan of the leader and the member
 * (the table's are the F-35's: an A320 in it, or leading it, flies three times as far out).
 */
export function memberSlot(shape: FormationId, k: number, spacing: Spacing, leader: "f35" | "a320", member: "f35" | "a320"): FormSlot {
  const kspan = Math.max(SPAN[leader], SPAN[member]) / SPAN.f35;
  if (k <= 4) {
    const s = formSlotFor(shape, k, spacing, kspan);
    // (the open formations' places are wide already — but never nearer than a wingspan and a half of the wider)
    const min = 1.5 * Math.max(SPAN[leader], SPAN[member]);
    return Math.hypot(s.right, s.back) < min ? { right: Math.sign(s.right || 1) * min, back: Math.max(s.back, min * 0.5), up: s.up } : s;
  }
  const row = Math.floor((k - 5) / 2);
  const side = k % 2 === 1 ? 1 : -1;
  return { right: side * (25 + 20 * row) * kspan, back: (40 + 30 * row) * kspan, up: -3 * (row + 1) };
}

/** Its place now: geodetic latitude, longitude [°], its altitude over the sea (the WGS84 ellipsoid — the Earth's
 *  figure) and its height over the ground [m] (the relief over that figure). */
function geoOf(p: readonly number[]): { lat: number; lon: number; agl: number; alt: number } {
  const g = cartToGeodetic(WGS84_A, WGS84_F, p as V3);
  const lat = (g.lat * 180) / Math.PI,
    lon = (g.lon * 180) / Math.PI;
  const ground = groundRelief("earth", bodyFixedOf("earth", lat, lon, 0));
  return { lat, lon, alt: g.h, agl: g.h - ground };
}

/** The local east, north, up at a place (fixed to the Earth). */
export function enuAxes(p: readonly number[]) {
  const l = Math.hypot(p[0]!, p[1]!, p[2]!);
  const U = [p[0]! / l, p[1]! / l, p[2]! / l];
  const e = [-U[1]!, U[0]!, 0];
  const el = Math.hypot(e[0]!, e[1]!) || 1;
  const E = [e[0]! / el, e[1]! / el, 0];
  const N = [U[1]! * E[2]! - U[2]! * E[1]!, U[2]! * E[0]! - U[0]! * E[2]!, U[0]! * E[1]! - U[1]! * E[0]!];
  return { E, N, U };
}
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;

/** How many wingmen fly (the setting's, alive). */
function wingCount(this: CameraController): number {
  return this.wing?.list.filter((w) => w.alive).length ?? 0;
}

/** One of our wingmen hit by another player's shot (the free fight: ui/netmatch.ts) — `damage` off its 100. */
function wingHurt(this: CameraController, k: number, damage: number, by: string) {
  const w = this.wing?.list.find((x) => x.k === k && x.alive);
  if (!w) return;
  w.hp -= damage;
  if (w.hp > 0) {
    // (its zones — W4)
    this.damageMember(w.k, "blast", damage / 100, by);
    return radio(this, tr({ fr: `${nameOf(w.k)}, touché par ${by} !`, en: `${nameOf(w.k)}, hit by ${by}!` }));
  }
  radio(this, tr({ fr: `${nameOf(w.k)} abattu par ${by} !`, en: `${nameOf(w.k)} shot down by ${by}!` }));
  wingDown(this, w);
}

/** One of our wingmen shot down: out of control to the ground as a player's craft is (game/wreckfall.ts), its burst
 *  where it was hit. */
function wingDown(c: CameraController, w: Wingman) {
  w.alive = false;
  const A = w.jet.axes();
  w.wreck = startFall({ p: [...w.jet.p] as V3, v: [...w.jet.v] as V3, fwd: [...A.fwd] as V3, up: [...A.up] as V3 });
  const C = c.combat;
  if (C) C.booms.push({ p: fightP(c, w.jet.p) ?? [0, 0, 0], t: C.t, size: 1.5 });
}

const normalE = (p: V3) => geodeticNormal(WGS84_A, WGS84_F, p);
const aglE = (p: V3) => geoOf(p).agl;

/** A frame of a wingman's wreck [s]: down along the WGS84 normal to the ground (the relief over the ellipsoid); its
 *  crash there. */
function wingFall(c: CameraController, w: Wingman, dt: number) {
  const F = w.wreck;
  if (!F || F.end || !fallStep(F, dt, normalE, aglE)) return;
  wingCrash(c, w, F.end!, F.broke);
}

/** A wingman's crash (its wreck's end, or flown into the ground): the explosion, its smoke rising (a fight's), the
 *  room told. */
function wingCrash(c: CameraController, w: Wingman, at: readonly number[], broke = false) {
  const C = c.combat;
  const fp = fightP(c, at);
  if (C && fp) {
    const p: V3 = [fp[0], fp[1], broke ? fp[2] : C.world.groundZ(fp[0], fp[1])];
    C.booms.push({ p, t: C.t, size: 2.5 });
    C.events.push({ kind: "explode", p, size: 2.5 });
    if (!broke) C.crashes = [...(C.crashes ?? []).filter((x) => C.t - x.t < 60), { key: `w${w.k}`, p, t: C.t }];
  }
  c.onWingCrash?.(w.k, [...at], broke);
}

/** A radio call: said aloud and shown. */
function radio(c: CameraController, text: string) {
  c.onPilotMessage?.(text);
  c.onRadio?.(text, "wingman");
}

/** The leader (the flown craft) as the formation law reads it, on the ground or flying (his height over it, on a
 *  final: his gear down, low, coming down); null: not near the Earth. */
function leaderOf(c: CameraController): (FormCraft & { ground: boolean; agl: number; final: boolean; hdg: number }) | null {
  const o = c.netOwn();
  if (!o) return null;
  const ground = !!(c.ourLanded || c.rolling);
  if (!ground && !c.airFlight.inAir) return null;
  const agl = geoOf(o.p).agl;
  const U = o.p.map((x) => x / Math.hypot(...o.p));
  const vs = dot(o.v, U);
  const hdg = headingOf(o.p, Math.hypot(o.v[0]!, o.v[1]!, o.v[2]!) > 5 ? o.v : o.fwd);
  return {
    p: o.p,
    v: o.v,
    fwd: o.fwd,
    aLat: ground ? 0 : bankAccel(formationBank(o.p, o.up, o.right)),
    ground,
    agl,
    final: !ground && c.gearDown && agl < 600 && vs < 0.5,
    hdg,
  };
}

/** The ground's height under a place [m over the mean radius]. */
const groundAt: Ground = (p) => {
  const g = geoOf(p);
  return { alt: g.alt, agl: g.agl };
};

/** The wingmen made up to the setting's count: the missing ones at their places about the leader, at his velocity. */
function muster(c: CameraController, L: FormCraft & { ground: boolean; hdg: number }) {
  const S = c.s;
  const W = (c.wing ??= { list: [], called: new Set(), callAt: -1e9, t: 0, away: 0, lastP: null });
  // (the leader placed elsewhere — moved 3 km in a frame —: his wingmen with him, at their places)
  // (those on their own — W2's orders, TEXACO, a mission's cargo (W9) — fly on where they are: before 1 Dec 2026 the whole fleet went, the
  // cargo lost the moment the pilot was placed elsewhere)
  if (W.lastP && Math.hypot(...[0, 1, 2].map((k) => L.p[k]! - W.lastP![k]!)) > 3000)
    W.list = W.list.filter((w) => w.role === "auto" && w.alive);
  W.lastP = [...L.p];
  // (a mission starting on a deck: none until the leader is set down on it — its first frames flown at the start's height, the sea's)
  if (c.mission?.deckStart) {
    W.list = W.list.filter((w) => w.extra);
    return;
  }
  const want = Math.min(Math.max(Math.round(S.wingmen ?? 0), 0), 3);
  W.list = W.list.filter((w) => w.extra || w.k <= want + 1);
  const o = c.netOwn()!;
  // (on the ground: mustered only stopped — lined up for a formation take-off, on the runway beside and behind him)
  const vL = Math.hypot(o.v[0]!, o.v[1]!, o.v[2]!);
  if (L.ground && vL > 5) return;
  // (on a carrier's deck: none lined up beside him — that was the sea, the wingman set down on it crashed at once, W7c's mission off the
  // Charles de Gaulle —; mustered in the air once he is off the catapult, at their places about him)
  if (L.ground && (c.ourLanded?.deck || c.catRun || c.deckRun)) return;
  const R = enuAxes(o.p);
  const fwdG = [0, 1, 2].map((i) => R.E[i]! * Math.sin(L.hdg) + R.N[i]! * Math.cos(L.hdg));
  const rightG = [0, 1, 2].map((i) => R.E[i]! * Math.cos(L.hdg) - R.N[i]! * Math.sin(L.hdg));
  for (let k = 2; k <= want + 1; k++) {
    if (W.list.some((w) => w.k === k)) continue;
    const slot = L.ground ? TAKEOFF_SLOTS[k]! : memberSlot(S.formShape, k, S.formSpacing, leaderType(), "f35");
    let p = L.ground
      ? [0, 1, 2].map((i) => o.p[i]! + rightG[i]! * slot.right - fwdG[i]! * slot.back)
      : [0, 1, 2].map((i) => o.p[i]! + o.right[i]! * slot.right - o.fwd[i]! * slot.back + o.up[i]! * slot.up);
    const J = new AiJet(p, L.ground ? [0, 0, 0] : o.v);
    if (L.ground) {
      W.runway = { p0: [...o.p], hdg: L.hdg, rollAt: null };
      // (on its wheels on the ground there, stopped, the brakes on)
      const l = Math.hypot(...p);
      const above = geoOf(p).agl - AI_PROFILES.f35.gear;
      p = p.map((x) => (x / l) * (l - above));
      J.p = p;
      J.gnd = { hdg: L.hdg };
      J.alpha = 0;
      J.throttle = 0;
    }
    const g = geoOf(p);
    W.list.push({
      k,
      jet: J,
      mode: L.ground ? "ground" : "form",
      phase: "join",
      mem: { iA: 0, iU: 0 },
      hdg: headingOf(p, o.v),
      alt: g.alt,
      brk: null,
      hold: null,
      home: null,
      target: null,
      aim120: 4,
      aim9x: 2,
      nextShot: 0,
      fired: [],
      hp: 100,
      alive: true,
      dist: 0,
      cmd: null,
      now: { ...slot },
      turn: crossTurnNew(),
    });
    radio(c, tr({ fr: `${nameOf(k)}, en place`, en: `${nameOf(k)}, in position` }));
  }
  W.list.sort((a, b) => a.k - b.k);
  void L;
}

/** The commands of a heading and a height held [rad, m] at a speed [m/s] (a bank at most). */
function holdCmd(w: Wingman, hdg: number, alt: number, spd: number, bankMax = 30 * D): AiCmd {
  const J = w.jet;
  const g = geoOf(J.p);
  return {
    bank: hdgHoldBank(headingOf(J.p, J.v), hdg, bankMax),
    gamma: altHoldGamma(g.alt, alt, J.V),
    spd,
  };
}

/** The pilot's craft (place 1) or a member, fixed to the Earth: its place and velocity; null: gone. */
function craftOf(
  c: CameraController,
  k: number,
  L: { p: readonly number[]; v: readonly number[]; fwd?: readonly number[]; aLat?: number } | null,
): { p: readonly number[]; v: readonly number[]; fwd?: readonly number[]; a?: number[] } | null {
  // (its acceleration across its track too — the intercept law's lead on a turning target: without it, chasing an airliner in its turn,
  // it read every crossing of its track as an overshoot and flew S-turns away, 1 Dec 2026)
  const across = (p: readonly number[], v: readonly number[], aLat: number) => {
    const U = unitOf(p);
    const r = unitOf([v[1]! * U[2]! - v[2]! * U[1]!, v[2]! * U[0]! - v[0]! * U[2]!, v[0]! * U[1]! - v[1]! * U[0]!]);
    return r.map((x) => x * aLat);
  };
  if (k === 1) return L ? { p: L.p, v: L.v, fwd: L.fwd, a: across(L.p, L.v, L.aLat ?? 0) } : null;
  const m = c.wing?.list.find((x) => x.k === k && x.alive);
  return m ? { p: m.jet.p, v: m.jet.v, fwd: m.jet.axes().fwd, a: across(m.jet.p, m.jet.v, 9.81 * Math.tan(m.jet.phi)) } : null;
}
const unitOf = (a: readonly number[]) => {
  const l = Math.hypot(a[0]!, a[1]!, a[2]!) || 1;
  return [a[0]! / l, a[1]! / l, a[2]! / l];
};

/**
 * A frame of a member's own order (W2 — game/fleetorders.ts): orbit, goto, route flown by the pure module; follow (behind another craft,
 * the pursuit's law), land (to its approach's entry, 12 km out on the runway's axis 900 m above it, then the final — the approach mode,
 * its own touchdown). Null: none (held where it is).
 */
function memberOrderCmd(
  c: CameraController,
  w: Wingman,
  L: { p: readonly number[]; v: readonly number[] } | null,
  g: { lat: number; lon: number; alt: number; agl: number },
  dt: number,
): AiCmd | null {
  const o = w.order;
  const J = w.jet;
  if (!o) return null;
  const S = (w.ord ??= { phase: "" });
  const m = { lat: g.lat, lon: g.lon, alt: g.alt, agl: g.agl, trk: headingOf(J.p, J.v), V: J.V, prof: J.prof };
  if (o.kind === "follow") {
    const T = craftOf(c, o.target, L);
    if (!T) return null;
    S.phase = "follow";
    const r = interceptStep(
      { p: J.p, v: J.v, fwd: J.axes().fwd },
      J.V,
      g.alt,
      { p: [...T.p] as V3, v: [...T.v] as V3 },
      w.phase,
      { right: 0, back: o.dist, up: 0 },
      w.mem,
      dt,
      true,
    );
    w.phase = r.phase === "shadow" ? "join" : r.phase;
    w.dist = r.dist;
    return { bank: r.bank, gamma: r.gamma, spd: r.spd };
  }
  if (o.kind === "intercept") {
    // (ICAO's interception — W3 —: the run to the target, alongside on its left a little ahead and above; held there 4 s, the wings rocked
    // 6 s — « follow me » —, the outcome: alongside (escort), the target sent to the nearest field and led there (divert), a gun pass
    // behind it at an engine, then diverted (engine))
    const T = craftOf(c, o.target, L);
    if (!T) return null;
    S.t = (S.t ?? 0) + dt;
    const slot = S.phase === "gun" ? GUN_SLOT : ICPT_SLOT;
    const r = interceptStep(
      { p: J.p, v: J.v, fwd: J.axes().fwd },
      J.V,
      g.alt,
      { p: [...T.p] as V3, v: [...T.v] as V3, ...(T.fwd ? { fwd: [...T.fwd] as V3 } : {}), ...(T.a ? { a: T.a as V3 } : {}) },
      w.phase,
      { ...slot },
      w.mem,
      dt,
      true,
    );
    w.phase = r.phase === "shadow" ? "join" : r.phase;
    w.dist = r.dist;
    const cmd: AiCmd = { bank: r.bank, gamma: r.gamma, spd: r.spd, ab: r.acc > 1.2 ? true : undefined };
    const tgt = o.target === 1 ? null : c.wing?.list.find((x) => x.k === o.target);
    const who = tgt ? memberName(tgt) : tr({ fr: "l'appareil intercepté", en: "intercepted aircraft" });
    const say = (fr: string, en: string) => radio(c, tr({ fr: `${memberName(w)} : ${fr}`, en: `${memberName(w)}: ${en}` }));
    if (!S.phase || S.phase === "run") {
      S.phase = "run";
      if (r.dist < 150) {
        if (S.t > 4) {
          S.phase = "signal";
          S.t = 0;
          say(`${who}, interception, suivez-moi`, `${who}, intercepted, follow me`);
        }
      } else S.t = 0;
    } else if (S.phase === "signal") {
      // (the wings rocked about the bank the slot asks)
      cmd.bank += ROCK.amp * Math.sin((2 * Math.PI * S.t) / ROCK.period);
      if (S.t > ROCK.time) {
        S.t = 0;
        if (o.outcome === "escort") {
          S.phase = "escort";
          say("escorte en place", "escorting");
        } else if (o.outcome === "divert") {
          S.phase = "lead";
          c.fleetDivert(o.target, w.k);
        } else {
          S.phase = "gun";
          say("passe canon sur un moteur", "gun pass on an engine");
        }
      }
    } else if (S.phase === "gun" && r.dist < 120 && S.t > 4) {
      // (the burst: an engine out — then the diversion)
      c.fleetKillEngine(o.target, w.k);
      c.fleetDivert(o.target, w.k);
      S.phase = "lead";
      S.t = 0;
    }
    return cmd;
  }
  if (o.kind === "land") {
    // (an arrival as a crew flies one — 1 Dec 2026, after three crashes the flight lab's replay explained —: to a gate on the runway's
    // extended axis 16 km out; the axis intercepted as a localizer is, slowed to 1.45 × its approach speed (its flaps out by its speed) and
    // brought to its glide's height; the final taken 12.5 km out or nearer, within 400 m of the axis, slow and at its height — else round
    // again by the gate. Heights over the sea in the field's data, over the ellipsoid here: the geoid added — CLAUDE.md)
    const f = o.field;
    const N = geoidDeg(f.lat, f.lon);
    const h = (f.hdg * Math.PI) / 180;
    // (its place about the threshold: along the landing direction [m], across it — right > 0)
    const kx = 111_195 * Math.cos((f.lat * Math.PI) / 180);
    const e = (g.lon - f.lon) * kx,
      n = (g.lat - f.lat) * 111_195;
    const along = e * Math.sin(h) + n * Math.cos(h);
    const across = e * Math.cos(h) - n * Math.sin(h);
    const glide = (x: number) => f.elev + N + Math.max(-x, 0) * Math.tan((3 * Math.PI) / 180) + 30;
    const spd = J.prof.approach * 1.45;
    const ready = J.V < J.prof.approach * 1.55 && Math.abs(g.alt - glide(along)) < 150;
    if (along > -12_500 && along < -3000 && Math.abs(across) < 400 && ready) {
      // (the final: its own runway's touchdown, 300 m past the threshold — the approach and the rollout the wingmen's)
      const ground = groundRelief("earth", bodyFixedOf("earth", f.lat, f.lon, 0));
      const th = geodeticToCart(WGS84_A, WGS84_F, (f.lat * Math.PI) / 180, (f.lon * Math.PI) / 180, ground);
      const R = enuAxes(th);
      const fwd = [0, 1, 2].map((i) => R.E[i]! * Math.sin(h) + R.N[i]! * Math.cos(h));
      w.td = { p: th.map((x, i) => x + fwd[i]! * 300), hdg: h };
      w.mode = "approach";
      S.phase = "final";
      return null;
    }
    // (the intercept: in front of the runway, 6–30 km out, within 15 km of its axis — the heading to the axis by the offset over 2.5 km,
    // 60° at most; the height its glide's where it is — the 3° line, joined before the final)
    const inFront = along < -6000 && along > -30_000 && Math.abs(across) < 15_000;
    if (S.phase === "intercept" ? along < -3000 && Math.abs(across) < 15_000 : inFront && S.phase !== "gate-out") {
      S.phase = "intercept";
      const hdg = h - Math.max(-60 * D, Math.min(60 * D, Math.atan2(across, 2500)));
      return { bank: hdgHoldBank(m.trk, hdg, J.prof.bankMax), gamma: altHoldGamma(g.alt, glide(along), J.V), spd };
    }
    // (the gate, 16 km out on the axis: flown to, then the intercept — from behind it, past it or too close, round again)
    const G = gcDest({ lat: f.lat, lon: f.lon }, h + Math.PI, 16_000);
    S.phase = gcDist(m, G) < 3000 ? "intercept" : "gate";
    return { bank: hdgHoldBank(m.trk, gcCourse(m, G), J.prof.bankMax), gamma: altHoldGamma(g.alt, glide(-16_000), J.V), spd };
  }
  return orderCmd(o, S, m);
}

/**
 * A frame of the wingmen [s]: mustered while an F-35 flies in the Earth's air (gone 5 s after it no longer does),
 * each flown by its mode, the fight's part (placed in it, its hits, its shots), the contacts called.
 */
function wingStep(this: CameraController, dt: number) {
  const S = this.s;
  // (the leader an F-35 or an A320 — PLAN-GUERRE-AAA W1 —; the flight the setting's wingmen and those added)
  const any = (S.wingmen ?? 0) > 0 || !!this.wing?.list.some((w) => w.extra && (w.alive || fallingW(w)));
  const L = (fleet.active === "f35" || fleet.active === "a320") && any ? leaderOf(this) : null;
  const W = this.wing;
  if (!L) {
    if (W) {
      W.away += dt;
      if (W.away > 5 || !any) this.wing = null;
    }
    this.radarSources.delete("wng");
    return;
  }
  muster(this, L);
  const Wg = this.wing!;
  Wg.away = 0;
  Wg.t += dt;
  // (the leader down off his final: his touchdown kept — the wingmen still in the air land on it)
  if (L.ground && Wg.wasFinal && !Wg.td) {
    Wg.td = { p: [...L.p], hdg: L.hdg };
    for (const w of Wg.list) if (w.alive && !w.jet.gnd && w.mode === "form") w.mode = "approach";
  }
  if (!L.ground && !L.final) Wg.td = null;
  Wg.wasFinal = L.final || (L.ground && !!Wg.wasFinal);
  const atm = solarBody("earth")!.atmosphere;
  const C = this.combat;
  const CW = C?.status === "run" ? C.world : null;
  // (the fight: its hits on our wingmen taken — the aggressors' —, the targets' places in the fight's frame)
  if (CW) {
    const keep = [];
    for (const h of CW.netHits) {
      if (h.peer !== undefined && h.peer < 0) {
        const w = Wg.list.find((x) => x.k === -h.peer! && x.alive);
        if (w) {
          w.hp -= h.damage;
          // (its zones — W4 —: the hit on its side, its flight changed with it)
          if (w.hp > 0) this.damageMember(w.k, "blast", h.damage / 100, h.by);
          if (w.hp <= 0) {
            radio(this, tr({ fr: `${nameOf(w.k)} est abattu !`, en: `${nameOf(w.k)} is down!` }));
            wingDown(this, w);
          } else radio(this, tr({ fr: `${nameOf(w.k)}, touché !`, en: `${nameOf(w.k)}, I'm hit!` }));
        }
      } else keep.push(h);
    }
    CW.netHits = keep;
  }
  for (const w of Wg.list) {
    if (!w.alive) {
      wingFall(this, w, dt);
      continue;
    }
    const J = w.jet;
    const g = geoOf(J.p);
    let cmd: AiCmd;
    const formCmd = (shape = S.formShape, spacing = S.formSpacing): AiCmd => {
      // (on his final: the landing's places; else the formation's — a tactical one's sides swapped in his turns —,
      // the slot flown moving to it without a jump, across him under and behind)
      const base = L.final ? landingSlot(w.k) : memberSlot(shape, w.k, spacing, leaderType(), typeOf(w));
      const target = L.final ? base : crossTurnStep(w.turn, shape, L.hdg, L.aLat ?? 0, base);
      w.now = easeSlot(w.now ?? target, target, dt);
      const slot = w.now;
      const r = interceptStep({ p: J.p, v: J.v, fwd: J.axes().fwd }, J.V, g.alt, L, w.phase, slot, w.mem, dt, true);
      w.phase = r.phase === "shadow" ? "join" : r.phase;
      w.dist = r.dist;
      return { bank: r.bank, gamma: r.gamma, spd: r.spd, ab: r.acc > 1.2 ? true : undefined };
    };
    // (his final to a carrier's deck — controller/trap.ts: a pass flown or the wire caught —: no formation landing there, the
    // landing's place beside him is the sea or the island — Sam, promo-mission run 7 on kerr-mini, 3 Dec 2026: the wingman flew
    // through the Charles de Gaulle at its lead's side. Off to a racetrack over the ship, 450 m and up, on his final's course)
    if (w.mode === "form" && L.final && (this.trapRun || this.trapWire)) {
      w.mode = "hold";
      w.deckHold = true;
      w.alt = Math.max(g.alt, 450) + 150 * (w.k - 1);
      w.hold = { fix: { lat: g.lat, lon: g.lon }, R: { inbound: L.hdg, leg: 6000, radius: holdRadius(180) } };
      w.phase = "join";
      w.now = null;
      radio(
        this,
        tr({
          fr: `${nameOf(w.k)}, je dégage, en attente au-dessus du bâtiment`,
          en: `${nameOf(w.k)}, breaking off, holding overhead the ship`,
        }),
      );
    }
    // (his deck left — launched again, a bolter climbing out, waved off —: back in formation)
    if (w.mode === "hold" && w.deckHold && !L.final && !L.ground && !this.trapRun && !this.trapWire) {
      w.mode = "form";
      w.deckHold = false;
      w.hold = null;
    }
    // (down on the runway on his final: the roll-out)
    if (J.gnd && w.mode !== "ground" && w.mode !== "rollout") {
      w.mode = "rollout";
      radio(this, tr({ fr: `${nameOf(w.k)}, posé`, en: `${nameOf(w.k)}, touchdown` }));
    }
    switch (w.mode) {
      case "form":
        cmd = formCmd();
        break;
      case "tanker":
        cmd = w.texaco
          ? texacoCmd(w, holdCmd, dt, !!CW?.target(w.texaco.target)?.ai?.straight)
          : holdCmd(w, w.hdg, w.alt, Math.max(150, J.V));
        break;
      case "refuel":
        // (to its hose's slots — controller/a320tanker.ts —; in the contact placed there after the step: its command a level one)
        cmd = this.tank320Cmd(w, L, g.alt, dt) ?? { bank: 0, gamma: 0, spd: J.V };
        break;
      case "ground": {
        // the formation take-off: the brakes on until the leader rolls (the second element 8 s after him), then
        // full power on his runway's line — Two holding its place beside him —, rotated at 70 m/s
        const R0 = Wg.runway;
        if (!J.gnd || !R0) {
          w.mode = "form";
          w.phase = "join";
          w.now = null;
          cmd = formCmd();
          break;
        }
        const vL = Math.hypot(L.v[0]!, L.v[1]!, L.v[2]!);
        if (R0.rollAt === null && vL > 3) R0.rollAt = Wg.t;
        const go = R0.rollAt !== null && Wg.t - R0.rollAt >= (w.k >= 3 ? TAKEOFF.delay : 0);
        const E = enuAxes(R0.p0);
        const fwdR = [0, 1, 2].map((i) => E.E[i]! * Math.sin(R0.hdg) + E.N[i]! * Math.cos(R0.hdg));
        const rightR = [0, 1, 2].map((i) => E.E[i]! * Math.cos(R0.hdg) - E.N[i]! * Math.sin(R0.hdg));
        const slot = TAKEOFF_SLOTS[w.k]!;
        const off = [0, 1, 2].map((i) => J.p[i]! - R0.p0[i]!);
        const lat = dot(off, rightR) - slot.right;
        const gHdg = R0.hdg - Math.max(-5 * D, Math.min(5 * D, 0.01 * lat));
        if (!go) cmd = { bank: 0, gamma: 0, spd: 0, brake: true, gHdg };
        else if (w.k === 2) {
          const err =
            dot(
              [0, 1, 2].map((i) => L.p[i]! - R0.p0[i]!),
              fwdR,
            ) -
            slot.back -
            dot(off, fwdR);
          cmd = { bank: 0, gamma: 0, spd: Math.max(0, vL + 0.5 * err), ab: err > 10 || vL > 40, gHdg, rotate: J.V > TAKEOFF.vRotate };
        } else cmd = { bank: 0, gamma: 0, spd: 999, ab: true, gHdg, rotate: J.V > TAKEOFF.vRotate };
        break;
      }
      case "approach": {
        // its own approach to the leader's touchdown (its place across kept): the runway's line, 3° down to it, the
        // flare under 12 m, 75 m/s
        const T = w.td ?? Wg.td;
        if (!T) {
          w.mode = "form";
          cmd = formCmd();
          break;
        }
        const E = enuAxes(T.p);
        const fwdR = [0, 1, 2].map((i) => E.E[i]! * Math.sin(T.hdg) + E.N[i]! * Math.cos(T.hdg));
        const rightR = [0, 1, 2].map((i) => E.E[i]! * Math.cos(T.hdg) - E.N[i]! * Math.sin(T.hdg));
        const off = [0, 1, 2].map((i) => J.p[i]! - T.p[i]!);
        const along = dot(off, fwdR);
        const lat = dot(off, rightR) - (w.td ? 0 : landingSlot(w.k).right);
        const want = Math.max(-along, 0) * Math.tan(3 * D);
        // (the flare: the A320's from 16 m — its sink at 70 m/s on 3°, 3.7 m/s, taken off over more height than the F-35's)
        const flare = g.agl < (J.prof.id === "a320" ? 16 : 12);
        // (the glide held: the F-35's gain 0.8; the A320's 0.25 — slower to answer, at 0.8 it swung −6° ↔ +1° every 10 s and met the
        // ground at −8 m/s, 1 Dec 2026)
        const kGlide = J.prof.id === "a320" ? 0.25 : 0.8;
        const gamma = flare ? -0.8 * D : Math.max(-6 * D, Math.min(1 * D, -3 * D + ((want - g.agl) / Math.max(J.V, 50)) * kGlide));
        // (its own runway — a field it was sent to, W2 —: the axis intercepted as a localizer is, the heading to the axis by the offset
        // over a look-ahead of 15 s of flight — converging without the S-turns the formation's law made from kilometres out (that law
        // kept for the wingmen landing beside their leader, already on his axis))
        const hdg = w.td
          ? T.hdg - Math.max(-30 * D, Math.min(30 * D, Math.atan2(lat, Math.max(J.V * 15, 600))))
          : T.hdg - Math.max(-15 * D, Math.min(15 * D, 0.004 * lat + (0.04 * dot(J.v, rightR)) / Math.max(J.V, 1)));
        cmd = { bank: hdgHoldBank(headingOf(J.p, J.v), hdg, 25 * D), gamma, spd: J.prof.approach };
        break;
      }
      case "rollout": {
        // (on the runway: braked to a stop, its heading kept — on its own runway, steered back onto its axis as a localizer is:
        // left on its touchdown's heading it drifted 113 m off over a long rollout, 1 Dec 2026)
        let gHdg = J.gnd?.hdg;
        if (w.td && J.gnd) {
          const E = enuAxes(w.td.p);
          const rightR = [0, 1, 2].map((i) => E.E[i]! * Math.cos(w.td!.hdg) - E.N[i]! * Math.sin(w.td!.hdg));
          const off = dot(
            [0, 1, 2].map((k) => J.p[k]! - w.td!.p[k]!),
            rightR,
          );
          gHdg = w.td.hdg - Math.max(-8 * D, Math.min(8 * D, Math.atan2(off, Math.max(J.V * 4, 40))));
        }
        cmd = { bank: 0, gamma: 0, spd: 0, brake: true, gHdg };
        if (!J.gnd) w.mode = "form";
        break;
      }
      case "cover":
        // (the combat spread, high and wide: eyes on the leader's six)
        cmd = formCmd("spread", "normal");
        break;
      case "break": {
        cmd = holdCmd(w, w.brk ?? w.hdg, w.alt, J.V + 30, BREAK_BANK);
        cmd.ab = true;
        if (Math.abs(wrapPi(headingOf(J.p, J.v) - (w.brk ?? 0))) < 8 * D) {
          w.mode = "free";
          w.hdg = w.brk ?? w.hdg;
        }
        break;
      }
      case "hold": {
        const H = w.hold!;
        const e = (g.lon - H.fix.lon) * D * R_MEAN * Math.cos(H.fix.lat * D),
          n = (g.lat - H.fix.lat) * D * R_MEAN;
        cmd = holdCmd(w, racetrackHeading(H.R, [e, n], Math.max(J.V, 100) * 10).hdg, w.alt, 200);
        break;
      }
      case "order": {
        cmd = memberOrderCmd(this, w, L, g, dt) ?? holdCmd(w, w.hdg, w.alt, Math.max(150, J.V));
        break;
      }
      case "rtb": {
        const Hm = w.home!;
        const d = gcDist(g, Hm);
        // (over the field: a hold above it, 1 500 m over it)
        if (d < 6000 && !w.hold) w.hold = { fix: { lat: Hm.lat, lon: Hm.lon }, R: { inbound: 0, leg: 6000, radius: holdRadius(180) } };
        if (w.hold) {
          const e = (g.lon - Hm.lon) * D * R_MEAN * Math.cos(Hm.lat * D),
            n = (g.lat - Hm.lat) * D * R_MEAN;
          cmd = holdCmd(w, racetrackHeading(w.hold.R, [e, n], 1800).hdg, w.alt, 180);
        } else cmd = holdCmd(w, gcCourse(g, Hm), w.alt, 240);
        break;
      }
      case "attack":
      case "engage": {
        const tg = CW && w.target !== null ? CW.target(w.target) : null;
        if (!CW || !tg || !tg.alive) {
          // (none to go after — out of a fight, or it is down —: engage the next hostile, else back in formation)
          const next = CW ? nearestHostile(this, w) : null;
          if (next !== null) w.target = next;
          else {
            w.mode = "form";
            w.target = null;
          }
          cmd = formCmd();
          break;
        }
        // (W13e — a ground unit or a ship assigned: a bomb run, not a dogfight)
        if (isGround(tg) || tg.kind === "ship") {
          cmd = strikeCmd(this, w, tg, dt) ?? formCmd();
          break;
        }
        const T = ecefOfFight(this, tg.p, tg.v);
        if (!T) {
          cmd = formCmd();
          break;
        }
        // (the fight: its brain's manoeuvres — game/bfm.ts, W6: the same as the aggressors' —, in its own local frame; an ace's)
        const R = enuAxes(J.p);
        const loc = (x: readonly number[]): V3 => [dot(x, R.E), dot(x, R.N), dot(x, R.U)];
        const rel = loc([0, 1, 2].map((k) => T.p[k]! - J.p[k]!));
        const meL: V3 = [0, 0, g.alt];
        const vL = loc(J.v);
        // (a missile coming at it: the nearest red one chasing it within 12 km — its defence first)
        const myP = fightP(this, J.p);
        // (a red missile within 6 km flying at it — its velocity on it within 15°)
        const thr = myP
          ? CW.missiles.find((m) => {
              if (!m.alive || m.owner !== "red") return false;
              const d: V3 = [myP[0] - m.p[0], myP[1] - m.p[1], myP[2] - m.p[2]];
              const dl = Math.hypot(...d);
              const vl = Math.hypot(...m.v) || 1;
              return dl < 6000 && (d[0] * m.v[0] + d[1] * m.v[1] + d[2] * m.v[2]) / (dl * vl) > Math.cos(15 * D);
            })
          : undefined;
        w.bfm ??= bfmState();
        const o = bfmStep(
          w.bfm,
          { p: meL, v: vL, nMax: J.prof.nMax * J.damage.gScale, corner: 185, agl: groundAt(J.p).agl },
          { p: [rel[0], rel[1], rel[2] + g.alt], v: loc(T.v) },
          "ace",
          CW.t,
          thr && myP ? { p: [thr.p[0] - myP[0], thr.p[1] - myP[1], thr.p[2] - myP[2] + g.alt] } : null,
        );
        const c0 = bfmToCmd(o, vL);
        cmd = { bank: c0.bank, gamma: c0.gamma, n: c0.n, spd: c0.spd, ab: c0.ab };
        shoot(this, w, tg.id, T.p);
        // (its gun: the brain's trigger — twenty rounds a second from its nose, the world's blue rounds)
        if (o.gun && myP && Math.floor(CW.t * 20) !== Math.floor((CW.t - dt) * 20)) {
          // (along its flight path — the brain's line, as the aggressors' (game/combat.ts) —: along its nose the rounds went high)
          const f = loc(unitOf(J.v));
          CW.rounds.push({
            p: [myP[0] + f[0] * 8, myP[1] + f[1] * 8, myP[2] + f[2] * 8],
            v: [vL[0] + f[0] * 1040, vL[1] + f[1] * 1040, vL[2] + f[2] * 1040],
            t: 0,
            owner: "blue",
          });
        }
        break;
      }
      default:
        cmd = holdCmd(w, w.hdg, w.alt, Math.max(200, J.V));
    }
    w.cmd = cmd;
    J.step(dt, cmd, atm, groundAt);
    // (TEXACO on its steady leg while it refuels — controller/texaco.ts)
    if (w.mode === "tanker") texacoSteady(w, dt);
    // (what it shows: its configuration set, its gear moving, its surfaces, its lights)
    w.vis = memberVis(w, dt, !!this.gearDown);
    // (the ground: lost)
    if (J.crashed) {
      w.alive = false;
      radio(this, tr({ fr: `${nameOf(w.k)} s'est écrasé`, en: `${nameOf(w.k)} crashed` }));
      wingCrash(this, w, J.p);
    }
  }
  // (the fight: our wingmen in it — the aggressors go after them —, our kills said)
  if (CW) {
    CW.setWingmen(
      Wg.list.map((w) => {
        const A = poseOf(w);
        const P = fightP(this, A.p) ?? [0, 0, -1e6];
        const R = enuAxes(A.p);
        const loc = (x: readonly number[]): V3 => [dot(x, R.E), dot(x, R.N), dot(x, R.U)];
        return {
          k: w.k,
          name: nameOf(w.k),
          p: P,
          v: loc(A.v),
          fwd: loc(A.fwd),
          up: loc(A.up),
          alive: w.alive,
          falling: fallingW(w),
        };
      }),
    );
    for (const w of Wg.list)
      for (const f of w.fired.splice(0)) {
        const q = CW.target(f.target);
        if (q && !q.alive && Math.abs(q.diedAt - CW.t) < 0.5)
          radio(this, tr({ fr: `${nameOf(w.k)}, splash !`, en: `${nameOf(w.k)}, splash one!` }));
        else if (CW.t - f.at < 80 && q?.alive) w.fired.push(f);
      }
  }
  // the radar: our wingmen by the datalink
  this.radarSources.set("wng", (fix) =>
    Wg.list
      // (TEXACO seen through its stand-in — the fight's tanker, the one locked for the rendezvous —: one track, not two)
      .filter((w) => w.alive && !w.texaco)
      .map(
        (w): RadarObject => ({
          id: `wng:${w.k}`,
          r: fix.toLocal(w.jet.p as V3),
          v: [dot(w.jet.v, fix.E), dot(w.jet.v, fix.N), dot(w.jet.v, fix.U)],
          rcs: 4,
          kind: "air",
          iff: "friend",
          name: memberName(w).toUpperCase(),
          type: typeOf(w) === "a320" ? "A320" : "F-35",
          squawk: true,
          offboard: true,
          colour: "rgba(110, 200, 255, 1)",
        }),
      ),
  );
  // (the pilot intercepted and told to land: his course watched — W3)
  this.hijackStep(dt);
  // the contacts: a hostile or unknown new on our radar, called by the first wingman (every 8 s at most)
  if (Wg.t - Wg.callAt > 8) {
    const first = Wg.list.find((w) => w.alive);
    const U = unitsFor(S);
    for (const T of this.radar.tracks.values()) {
      if (T.datalink || Wg.called.has(T.id) || (T.iff !== "hostile" && T.iff !== "unknown")) continue;
      Wg.called.add(T.id);
      if (!first) break;
      const brg = Math.round(((Math.atan2(T.r[0], T.r[1]) / D) % 360) + 360) % 360;
      const alt = this.jetFigures()?.h ?? 0;
      const what = T.iff === "hostile" ? tr({ fr: "bandit", en: "bandit" }) : tr({ fr: "inconnu", en: "bogey" });
      radio(
        this,
        tr({
          fr: `${nameOf(first.k)}, contact, ${what}, au ${String(brg).padStart(3, "0")}, ${U.fDist(Math.hypot(...T.r), 0)}, ${U.fAlt(alt + T.r[2])}`,
          en: `${nameOf(first.k)}, contact, ${what}, bearing ${String(brg).padStart(3, "0")}, ${U.fDist(Math.hypot(...T.r), 0)}, ${U.fAlt(alt + T.r[2])}`,
        }),
      );
      Wg.callAt = Wg.t;
      break;
    }
  }
}

/** A place fixed to the Earth → the fight's frame (east, north of its anchor, the height over the mean radius). */
function fightP(c: CameraController, p: readonly number[]): V3 | null {
  const C = c.combat;
  if (!C) return null;
  const g = geoOf(p);
  const [e, n] = enu(C.def.anchor, g);
  return [e, n, g.alt];
}

/** A fight's place and velocity → fixed to the Earth (the inverse, about our own place). */
function ecefOfFight(c: CameraController, fp: V3, fv: V3): { p: number[]; v: number[] } | null {
  const C = c.combat;
  const P = C?.last;
  const o = c.netOwn();
  if (!C || !P || !o) return null;
  const R = enuAxes(o.p);
  const d = [fp[0] - P.p[0], fp[1] - P.p[1], fp[2] - P.p[2]];
  return {
    p: [0, 1, 2].map((k) => o.p[k]! + R.E[k]! * d[0]! + R.N[k]! * d[1]! + R.U[k]! * d[2]!),
    v: [0, 1, 2].map((k) => R.E[k]! * fv[0] + R.N[k]! * fv[1] + R.U[k]! * fv[2]),
  };
}

/** The nearest hostile alive in the fight to a wingman (none taken by another of ours first), null: none. */
function nearestHostile(c: CameraController, w: Wingman): number | null {
  const CW = c.combat?.world;
  const P = fightP(c, w.jet.p);
  if (!CW || !P) return null;
  const taken = new Set((c.wing?.list ?? []).filter((x) => x !== w && x.alive).map((x) => x.target));
  let best: number | null = null,
    bd = Infinity;
  for (const q of CW.targets) {
    if (
      !q.alive ||
      q.friendly ||
      q.peer !== undefined ||
      q.site ||
      q.kind === "truck" ||
      q.kind === "tank" ||
      q.kind === "bunker" ||
      q.kind === "aaa"
    )
      continue;
    const d = Math.hypot(q.p[0] - P[0], q.p[1] - P[1], q.p[2] - P[2]) + (taken.has(q.id) ? 20_000 : 0);
    if (d < bd) (bd = d), (best = q.id);
  }
  return best;
}

/**
 * (W13e) A wingman's bomb run on its assigned ground target: towards it at its height (2 500 m over the sea at least), a GBU-32 released
 * when the bomb's own solution (game/attack.ts — the player's ATK page's) lands it within reach, checked twice a second; a second one 6 s
 * after if the target lives; its bombs gone and none falling: back in formation. Null: out of the fight.
 */
function strikeCmd(c: CameraController, w: Wingman, tg: Target, dt: number): AiCmd | null {
  const CW = c.combat?.world;
  const J = w.jet;
  const me = fightP(c, J.p);
  if (!CW || !me) return null;
  w.bombs ??= 2;
  const R = enuAxes(J.p);
  const vL: V3 = [dot(J.v, R.E), dot(J.v, R.N), dot(J.v, R.U)];
  const de = tg.p[0] - me[0],
    dn = tg.p[1] - me[1];
  const d = Math.hypot(de, dn);
  const falling = CW.bombs.some((b) => b.alive && b.from === `wng:${w.k}`);
  if (w.bombs <= 0) {
    if (!falling) {
      w.mode = "form";
      w.target = null;
      radio(c, tr({ fr: `${nameOf(w.k)}, plus de bombes, je rejoins`, en: `${nameOf(w.k)}, Winchester, rejoining` }));
    }
    return holdCmd(w, headingOf(J.p, J.v), w.alt, 230);
  }
  // (twice a second, within 15 km: where a bomb released now lands)
  if (d < 15_000 && CW.t - (w.relAt ?? -1e9) > 6 && Math.floor(CW.t * 2) !== Math.floor((CW.t - dt) * 2)) {
    const sp = Math.hypot(...vL) || 1;
    const P = { p: me, v: vL, fwd: [vL[0] / sp, vL[1] / sp, vL[2] / sp] as V3, up: [0, 0, 1] as V3 };
    const aim: V3 = [tg.p[0], tg.p[1], tg.p[2]];
    const sol = jdamFall(P, aim, (e, n) => CW.groundZ(e, n));
    // (W14e — its slot: released when the bomb would burst at it — not before, unless it is near the end of its reach: within 3 km)
    const timed = w.tot === undefined || CW.t + sol.tof >= w.tot - 6 || d < 3000;
    if (sol.inReach && timed) {
      CW.dropFrom(P, aim, `wng:${w.k}`);
      w.bombs--;
      w.relAt = CW.t;
      radio(c, tr({ fr: `${nameOf(w.k)}, bombe larguée, ${tg.name}`, en: `${nameOf(w.k)}, bomb away, ${tg.name}` }));
    }
  }
  // (W14e — its time on target: the speed that has it over the target at its slot, 170–300 m/s; none: 230)
  const left = w.tot !== undefined ? w.tot - CW.t : 0;
  const want = w.tot !== undefined && left > 1 ? d / left : 230;
  const spd = Math.min(300, Math.max(170, want));
  // (too early even slowed — W14e —: a dogleg 70° off its line, left or right by its place, the time burnt; back on it once it can make its
  // slot at 170 m/s; within 6 km of the target: no more turning off)
  const dogleg = w.tot !== undefined && want < 160 && d > 6000 ? (w.k % 2 ? 1 : -1) * 70 * D : 0;
  return holdCmd(w, Math.atan2(de, dn) + dogleg, Math.max(w.alt, 2500), spd);
}

/** A wingman's shot: its AIM-120 beyond 6 km (within 35), its AIM-9X closer — the target before its nose. */
function shoot(c: CameraController, w: Wingman, target: number, Tp: number[]) {
  const C = c.combat;
  const CW = C?.world;
  if (!C || !CW || CW.t < w.nextShot) return;
  const J = w.jet;
  const A = J.axes();
  const r = [0, 1, 2].map((k) => Tp[k]! - J.p[k]!);
  const d = Math.hypot(...r);
  const off = Math.acos(Math.min(1, Math.max(-1, dot(r, A.fwd) / Math.max(d, 1))));
  const kind =
    d > 6000 && d < 35_000 && w.aim120 > 0 && off < 30 * D ? "aim120" : d < 6000 && d > 600 && w.aim9x > 0 && off < 30 * D ? "aim9x" : null;
  if (!kind) return;
  const P = fightP(c, J.p);
  if (!P) return;
  const R = enuAxes(J.p);
  const loc = (x: readonly number[]): V3 => [dot(x, R.E), dot(x, R.N), dot(x, R.U)];
  const m = CW.launchFrom({ p: P, v: loc(J.v), up: loc(A.up) }, kind, target, 20_000 + w.k);
  if (kind === "aim120") w.aim120--;
  else w.aim9x--;
  w.nextShot = CW.t + (kind === "aim120" ? 12 : 6);
  w.fired.push({ id: m.id, target, at: CW.t });
  radio(
    c,
    tr({
      fr: `${nameOf(w.k)}, ${kind === "aim120" ? "Fox trois" : "Fox deux"}`,
      en: `${nameOf(w.k)}, ${kind === "aim120" ? "Fox three" : "Fox two"}`,
    }),
  );
}

/** An order to our AI wingmen (the leader's, controller/orders.ts): carried out, acknowledged. */
function wingOrder(this: CameraController, o: Order) {
  const Wg = this.wing;
  if (!Wg) return;
  // (the leader's orders to his wingmen — not to the craft flying their own: W2)
  const live = Wg.list.filter((w) => w.alive && w.role !== "auto");
  if (!live.length) return;
  const g0 = this.geoNow();
  for (const w of live) {
    const J = w.jet;
    const g = geoOf(J.p);
    w.mem = { iA: 0, iU: 0 };
    switch (o.id) {
      case "rejoin":
      case "shape":
      case "show":
      case "tighten":
      case "loosen":
        w.mode = "form";
        w.phase = "run";
        w.hold = null;
        break;
      case "breakL":
      case "breakR":
        w.mode = "break";
        w.alt = g.alt;
        w.brk = headingOf(J.p, J.v) + (o.id === "breakL" ? -1 : 1) * (Math.PI / 2);
        break;
      case "hold":
        if (o.fix && o.inbound !== undefined) {
          w.mode = "hold";
          w.alt = (this.jetFigures()?.h ?? g.alt) + 300 * (w.k - 1);
          w.hold = { fix: o.fix, R: { inbound: o.inbound, leg: 8000, radius: holdRadius(200) } };
        }
        break;
      case "rtb": {
        const here = g0 ?? g;
        // (the nearest a jet lands on: the game's sites, the world's within 300 km — PLAN-RADAR-AAA RD13)
        const fields = [...SITES.filter((x) => x.body === "earth" && x.runway), ...runwaySitesNear(here.lat, here.lon, 300_000)];
        let best = fields[0]!,
          bd = Infinity;
        for (const x of fields) {
          const d = gcDist(here, x);
          if (d < bd) (bd = d), (best = x);
        }
        w.mode = "rtb";
        w.home = { lat: best.lat, lon: best.lon, name: best.icao ?? best.name };
        w.hold = null;
        w.alt = Math.max(g.alt, (best.elev ?? 0) + 1500 + 300 * (w.k - 2));
        break;
      }
      case "cover":
        w.mode = "cover";
        w.phase = "run";
        break;
      case "attack":
      case "engage": {
        w.mode = o.id;
        w.phase = "run";
        const lock = o.target?.startsWith("cmb:") ? Number(o.target.slice(4)) : null;
        w.target = o.id === "attack" ? lock : nearestHostile(this, w);
        break;
      }
    }
  }
  const ack = live.map((w) => nameOf(w.k)).join(", ");
  const engaged = o.id === "attack" || o.id === "engage";
  radio(this, engaged ? tr({ fr: `${ack}, engagé`, en: `${ack}, engaged` }) : ack);
}

/** Our wingmen for the renderer: their place and axes on the camera's (from the flown craft), at rest, gear up. */
function wingShips(
  this: CameraController,
  view: CameraController = this,
): ({ id: "f35"; rel: Vec3; axes: [Vec3, Vec3, Vec3]; jet: F35Pose; hidden: boolean } | TrafficInstance)[] {
  const Wg = this.wing;
  if (!Wg?.list.length && !this.remoteWings.size) return [];
  // (placed about the eye that draws them: the pilot's, or the free camera's — a group's shot, a chase of a wingman —, as the
  // traffic's are; drawn from the craft's own eye only, the free camera saw none of them — the films' two-shots of 1 Dec 2026
  // showed the pilot alone, his wingmen measured in the frame)
  const E = earthView(view);
  if (!E) return [];
  const pose: F35Pose = { ...restPose(), gear: 0, canopy: 0 };
  const cam = (b: readonly number[]) => E.toCam(E.toHome(b as Vec3));
  const n = (v: Vec3): Vec3 => {
    const l = Math.hypot(...v) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const ship = (p: readonly number[], fwd: readonly number[], up: readonly number[], jet: F35Pose = pose) => {
    const left = [up[1]! * fwd[2]! - up[2]! * fwd[1]!, up[2]! * fwd[0]! - up[0]! * fwd[2]!, up[0]! * fwd[1]! - up[1]! * fwd[0]!];
    return {
      id: "f35" as const,
      rel: cam([0, 1, 2].map((k) => p[k]! - E.p0[k]!)),
      axes: [n(cam(left)), n(cam(up)), n(cam(fwd))] as [Vec3, Vec3, Vec3],
      jet,
      hidden: false,
    };
  };
  // (ours flying, and those shot down falling to their crash — an A320 drawn as the traffic's are: its rig, its livery)
  const now = performance.now() / 1000;
  const out: ({ id: "f35"; rel: Vec3; axes: [Vec3, Vec3, Vec3]; jet: F35Pose; hidden: boolean } | TrafficInstance)[] = (Wg?.list ?? [])
    // (TEXACO drawn as the fight's tanker — its pods, the MRTT's mesh —, not twice)
    .filter((w) => (w.alive || fallingW(w)) && !(w.alive && w.texaco))
    .map((w) => {
      const A = poseOf(w);
      if (typeOf(w) === "a320") {
        const T = linerCraft(w, A);
        return airlinerInstance(T, E, now, T.mesh === "a320t");
      }
      return ship(A.p, A.fwd, A.up, memberPose(`own:${w.k}`, w.alive ? w.vis : null, !!w.jet.gnd, w.jet.V));
    });
  // (the room's others': carried on from their last sample — a second at most —, drawn smoothed: the place carried
  // on by its velocity frame to frame and eased onto each new sample's over a quarter second, the attitude eased so;
  // a sample's step — 20 a second, the network's jitter — no longer a jump)
  const live = new Set<string>();
  for (const [slot, R] of this.remoteWings) {
    const age = Math.min(now - R.at, 1);
    for (const w of R.list) {
      // (a pilot ejected — W5 —: his seat or his canopy, drawn by controller/eject.ts ejectShips)
      // (a pilot under his canopy: drawn by eject.ts; another's tanker — W11 —: its MRTT drawn by the fight's mirror of its stand-in)
      if (w.t === "ejc" || w.j === "tk") continue;
      const key = `${slot}:${w.k}`;
      live.add(key);
      const want = w.p.map((x, k) => x + w.v[k]! * age);
      let S = drawn.get(key);
      if (!S || now - S.t > 1 || Math.hypot(...want.map((x, k) => x - S!.p[k]!)) > 200) {
        S = { p: [...want], f: [...w.f], u: [...w.u], t: now };
        drawn.set(key, S);
      } else {
        const dt = Math.min(now - S.t, 0.1);
        const a = 1 - Math.exp(-dt / 0.25);
        const b = 1 - Math.exp(-dt / 0.15);
        S.p = S.p.map((x, k) => x + w.v[k]! * dt);
        S.p = S.p.map((x, k) => x + (want[k]! - x) * a);
        S.f = n(S.f.map((x, k) => x + (w.f[k]! - x) * b) as Vec3);
        S.u = n(S.u.map((x, k) => x + (w.u[k]! - x) * b) as Vec3);
        S.t = now;
      }
      // (an A320 of his air fleet: drawn as the traffic's airliners are — its rig, its livery)
      const V = visRead(w.s);
      if (w.t === "a320") out.push(airlinerInstance(remoteLiner(key, w.cs ?? "", S.p, w.v, S.f, S.u, V), E, now, true));
      else
        out.push(
          ship(S.p, S.f, S.u, memberPose(`rwg:${key}`, w.x ? null : V, !!V && V.gear > 0.9 && geoOf(S.p).agl < 4, Math.hypot(...w.v))),
        );
    }
  }
  for (const k of drawn.keys()) if (!live.has(k)) drawn.delete(k);
  return out;
}

/**
 * An AI A320 of the fleet as the traffic's presentation reads an airliner (its rig, livery, gear, lights — traffic.ts):
 * its place (the plain mesh's origin 3.22 m over its wheels, the AI's 1.74 m — vessels.ts), its attitude, its phase.
 */
export function linerCraft(w: Wingman, A = poseOf(w)): TrafficCraft {
  const J = w.jet;
  const up = A.up;
  const right = [A.fwd[1]! * up[2]! - A.fwd[2]! * up[1]!, A.fwd[2]! * up[0]! - A.fwd[0]! * up[2]!, A.fwd[0]! * up[1]! - A.fwd[1]! * up[0]!];
  const g = geoOf(A.p);
  const lift = 3.22 - AI_PROFILES.a320.gear;
  const U = A.p.map((x) => x / Math.hypot(...A.p));
  const vs = dot(A.v, U);
  return {
    provenance: "synthetic",
    id: `wing:${w.k}`,
    cs: w.cs ?? "",
    reg: w.airliner?.reg ?? "",
    type: w.airliner?.type ?? "A320",
    mesh: w.airliner?.mesh ?? "a320t",
    len: w.airliner?.len ?? 37.57,
    span: w.airliner?.span ?? 35.8,
    p: A.p.map((x, i) => x + up[i]! * lift),
    v: A.v,
    fwd: A.fwd,
    up,
    right,
    alt: g.alt,
    msl: g.alt,
    gnd: !!J.gnd,
    bank: J.phi,
    age: 0,
    over: Math.max(0, g.agl - AI_PROFILES.a320.gear),
    alpha: J.alpha,
    pitch: Math.asin(Math.max(-1, Math.min(1, dot(A.fwd, U)))),
    sinceTd: Number.NaN,
    phase: J.gnd ? "taxi" : vs > 4 ? "climb" : vs < -4 ? (J.gearDown ? "approach" : "descent") : "cruise",
    gear: w.vis?.gear ?? (J.gearDown || J.gnd ? 1 : 0),
    gearWanted: J.gearDown || J.gnd ? 1 : 0,
    runway: null,
    landing: null,
    ...(w.vis ? { cfg: linerCfg(w.vis) } : {}),
  };
}

/** An airliner's configuration from what it shows (its flap lever by its flaps, its N1 by its throttle, its landing lights). */
const linerCfg = (v: MemberVis) => ({
  flapLever: Math.round(v.flaps * 4),
  n1: Math.round(20 + 80 * v.throttle),
  spoil: v.brake,
  lights: (v.lights & LIGHT.LANDING) !== 0,
});

/** Each F-35 member's moving parts (f35/pose.ts — its gear, its surfaces, its nozzle's petals), by its key; from what it shows. */
const jetPosers = new Map<string, { P: JetPoser; at: number }>();
function memberPose(key: string, v: MemberVis | null | undefined, onGround: boolean, speed: number): F35Pose {
  if (!v) return { ...restPose(), gear: onGround ? 1 : 0, canopy: 0 };
  const now = performance.now() / 1000;
  let J = jetPosers.get(key);
  if (!J) jetPosers.set(key, (J = { P: new JetPoser(), at: now - 1 / 30 }));
  const dt = Math.min(Math.max(now - J.at, 0), 0.25);
  J.at = now;
  if (jetPosers.size > 64) for (const [k, x] of jetPosers) if (now - x.at > 30) jetPosers.delete(k);
  return {
    ...J.P.step({
      dt,
      torque: [0, 0, 0],
      rates: [v.pitch, v.yaw, v.roll],
      throttle: v.throttle,
      afterburner: v.boost > 1.01,
      alpha: (v.alpha * Math.PI) / 180,
      flaps: v.flaps,
      brake: v.brake,
      gear: v.gear,
      comp: onGround ? [0.08, 0.08, 0.08] : [0, 0, 0],
      onGround,
      groundSpeed: onGround ? speed : 0,
      steer: 0,
      parked: onGround && speed < 0.5,
    }),
    canopy: 0,
  };
}

/** Another player's AI A320 as the traffic's presentation reads an airliner (from its place as drawn, its velocity, nose, top). */
function remoteLiner(
  key: string,
  cs: string,
  p: readonly number[],
  v: readonly number[],
  f: readonly number[],
  u: readonly number[],
  vis: MemberVis | null,
): TrafficCraft {
  const g = geoOf(p);
  const U = p.map((x) => x / Math.hypot(...p));
  const vs = dot(v, U);
  const lift = 3.22 - AI_PROFILES.a320.gear;
  const right = [f[1]! * u[2]! - f[2]! * u[1]!, f[2]! * u[0]! - f[0]! * u[2]!, f[0]! * u[1]! - f[1]! * u[0]!];
  return {
    provenance: "synthetic",
    id: `rwg:${key}`,
    cs,
    reg: "",
    type: "A320",
    mesh: "a320t",
    len: 37.57,
    span: 35.8,
    p: p.map((x, i) => x + u[i]! * lift),
    v: [...v],
    fwd: [...f],
    up: [...u],
    right,
    alt: g.alt,
    msl: g.alt,
    gnd: g.agl < AI_PROFILES.a320.gear + 0.5,
    bank: Math.atan2(-dot(right, U), dot(u, U)),
    age: 0,
    over: Math.max(0, g.agl - AI_PROFILES.a320.gear),
    alpha: 0,
    pitch: Math.asin(Math.max(-1, Math.min(1, dot(f, U)))),
    sinceTd: Number.NaN,
    phase: vs > 4 ? "climb" : vs < -4 ? "descent" : "cruise",
    gear: vis?.gear ?? 0,
    gearWanted: vis && vis.gear > 0.5 ? 1 : 0,
    runway: null,
    landing: null,
    ...(vis ? { cfg: linerCfg(vis) } : {}),
  };
}

/** The others' AI wingmen as drawn (their smoothed place and attitude, when) — by their player's slot and number. */
const drawn = new Map<string, { p: number[]; f: number[]; u: number[]; t: number }>();

export function installWingmen(C: { prototype: CameraController }) {
  Object.assign(C.prototype, { wingStep, wingShips, wingOrder, wingCount, wingHurt });
}

export { geoOf as geoOfP, fightP as fightPoint, wingDown as memberDown };

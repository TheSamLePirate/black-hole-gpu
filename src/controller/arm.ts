// The CameraController — the Shuttle's payload bay (docs/PLAN-NAVETTE-HELICOPTERES.md, N11): its arm (src/shuttle/armdrive.ts) stepped with the
// flight's time, taken in hand or on a sequence, from its card, its panel (A8), the wheel, __bh and TARS alike; Hubble let go, on its own
// orbit beside the ship, and the ship brought to it on its thrusters; the arm's two cameras; what is drawn of it all.
// (Its methods, out of controls.ts: installed on its prototype — `this` the controller.)

import { cameraFrame } from "../camera";
import type { CameraController } from "../controls";
import { Sight } from "../shuttle/sight";
import { latchesFed } from "../shuttle/systems";
import { fleet } from "../fleet";
import { t, tf } from "../i18n";
import type { MountPose } from "../mounts";
import type { PilotInput } from "../pilot";
import type { Renderer } from "../renderer";
import { ARM, add, type ArmPose, cross, dot, type Joints, len, type M3, porOf, spin, type V3 } from "../shuttle/arm";
import {
  atPin,
  type ArmEvent,
  type ArmHand,
  type ArmMode,
  type ArmState,
  armStep,
  type ArmTask,
  type ArmWorld,
  bayFree,
  beginTask,
  checkEnd,
  endOf,
  haltArm,
  IDLE,
  type LoadAt,
  loadPlace,
  newArm,
  readyArm,
  stowed,
  taskRefused,
  typeEnd,
} from "../shuttle/armdrive";
import { ALOFT, BERTH, HUBBLE, middleOf, onPin, pinOff, type Placed } from "../shuttle/payload";
import { CCTV, type CctvScene, type CctvSource } from "../shuttle/cctv";
import { BAY_DOOR_S } from "../shuttle/pose";
import { pulsing } from "../shuttle/rendezvous";
import { fallen } from "../system/iss";
import { C_MPS, M_METRES } from "../units";
import { VESSELS } from "../vessels";
import { bodyView } from "./netcraft";
import { smRuns } from "./orbiter";
import { shuttleRound } from "./shuttleprop";

/** Hubble let go: its pin's place and its velocity (home, the scene's units), when, its axes there, its turn [rad/s]. */
export interface FreeLoad {
  t: number;
  X: V3;
  V: V3;
  axes: M3;
  w: V3;
}
/** its mass over its drag area [kg/m²] */
const HUBBLE_BALLISTIC = 75;

/** The Shuttle's arm as it flies. */
export class ShuttleArm {
  state: ArmState = newArm();
  free: FreeLoad | null = null;
  /** where it was about the ship at the last frame: for the arm's cameras, which the ship's own place is told from */
  seen: Placed | null = null;

  /** the thruster keys are the arm's, not the ship's */
  hands = false;
  hand: ArmHand = { ...IDLE };
  /** its panel's direct drive: the joint selected turned −1, 0, 1; the automatic sequence last selected there (0: none) */
  direct = 0;
  ready = 0;
  /** the ship brought to Hubble by its thrusters; which of its axes push */
  approach = false;
  pushing: [boolean, boolean, boolean] = [false, false, false];
  /** brought there: kept there until the arm has it */
  kept = false;
  /** the other way: backed away from Hubble let go, by the same thrusters */
  leaving = false;
  /** the bay's doors, as far as they are; null: a new flight's, where they are asked */
  bay: number | null = null;
  /** what the aft station's two monitors show (src/shuttle/cctv.ts) */
  tv: [CctvSource, CctvSource] = ["auto", "auto"];
  /** the optical alignment sight, by the commander's window or at the aft station (controller/rdvcine.ts sightLook) */
  sight = new Sight();
}

export const ARM_ORDERS = [
  "deploy",
  "stow",
  "approach",
  "leave",
  "grapple",
  "raise",
  "release",
  "berth",
  "hands",
  "snare",
  "brakes",
  "power",
  "halt",
  "point",
] as const;
export type ArmOrder = (typeof ARM_ORDERS)[number];

const ORDERS: Record<ArmTask, () => string> = {
  deploy: () => t("Arm: rolled out and raised off its cradles"),
  stow: () => t("Arm: back to its cradles, then rolled in"),
  grapple: () => t("Arm: to Hubble's pin"),
  release: () => t("Arm: its snare opens, then it backs away"),
  raise: () => t("Arm: Hubble unlatched, then raised over the bay"),
  berth: () => t("Arm: Hubble laid back on its berth"),
  opr: () => t("Arm: to the crew's end point"),
};
/** why it does not: the refusals of taskRefused, what stops it on its way */
const WHY: Record<string, () => string> = {
  bay: () => t("the payload bay doors must be fully open"),
  bus: () => t("no electricity"),
  gpc: () => t("the systems' computer is lost: a joint at a time, by hand"),
  out: () => t("it is out already"),
  in: () => t("it is still in its cradles: deploy it first"),
  stowed: () => t("it is stowed already"),
  holding: () => t("it holds Hubble"),
  nothing: () => t("nothing to take"),
  opening: () => t("its snare is opening"),
  close: () => t("its hand is still at Hubble's pin: « Release Hubble » backs it away"),
  moving: () => t("it is moving: wait for its end"),
  far: () => t("Hubble is out of its reach: bring the ship nearer"),
  empty: () => t("it holds nothing"),
  latching: () => t("Hubble's latches are still closing"),
  there: () => t("Hubble is up there already"),
  noend: () => t("no end point: type it on SPEC 94 (ITEM 18 to 23)"),
  reach: () => t("it reaches no further that way"),
  limit: () => t("a joint is at its end"),
  cabin: () => t("too near the cabin"),
  doors: () => t("too near a payload bay door"),
  pods: () => t("too near an engine pod"),
  fin: () => t("too near the fin"),
  docking: () => t("too near the docking system"),
  berth: () => t("too near Hubble's berth"),
  hubble: () => t("too near Hubble"),
  arrays: () => t("too near Hubble's solar arrays"),
};
export const armWhy = (k: string) => (WHY[k] ?? WHY.reach!)();

const M = 1 / M_METRES;
const home = (ax: readonly V3[], l: V3): V3 => add(add([ax[0]![0] * l[0], ax[0]![1] * l[0], ax[0]![2] * l[0]], ax[1]!, l[1]), ax[2]!, l[2]);
const own = (ax: readonly V3[], v: V3): V3 => [dot(v, ax[0]!), dot(v, ax[1]!), dot(v, ax[2]!)];

/** Its middle from its pin [m], and that middle's velocity over the pin's [c], turning with it. */
const middle = (axes: M3, w: V3): { r: V3; v: V3 } => {
  const r = home(axes, HUBBLE.middle);
  return { r, v: cross(w, r).map((x) => x / C_MPS) as V3 };
};

/** Hubble on its own orbit, at a time of the scene: its middle falls, the rest of it turns about that. */
function freeAt(F: FreeLoad, t: number): FreeLoad {
  if (t === F.t) return F;
  const w = len(F.w);
  const a = (w * (t - F.t) * M_METRES) / C_MPS;
  const axes = w > 0 ? (F.axes.map((x) => spin(x, F.w.map((k) => k / w) as V3, a)) as M3) : F.axes;
  const m0 = middle(F.axes, F.w),
    m1 = middle(axes, F.w);
  const O = fallen({ t: F.t, X: add(F.X, m0.r, M), V: add(F.V, m0.v) }, t, HUBBLE_BALLISTIC);
  return { t: O.t, X: add(O.X as V3, m1.r, -M), V: add(O.V as V3, m1.v, -1), axes, w: F.w };
}

/** Hubble let go as something to run into, at a scene time: its middle's place and velocity, its axes, its turn [rad/s] (home). Null: held,
 *  berthed, far — or down in the bay, where the arm lays it: the hull's points there are not where its doors and its cradles are. */
export function freeSolid(c: CameraController, t: number): { X: V3; V: V3; ax: M3; w: V3 } | null {
  const F0 = c.arm.free;
  if (!F0 || c.arm.state.load !== "free") return null;
  const p = freeOnShip(c);
  if (!p || len(p.at) > 60) return null;
  const m = middleOf(p);
  const foot = m[1] - HUBBLE.half * Math.abs(p.axes[1][1]) - HUBBLE.radius * Math.hypot(p.axes[1][0], p.axes[1][2]);
  if (Math.abs(m[0]) < 2.6 && m[2] > -7.7 && m[2] < 10.4 && foot < 6.3) return null;
  const F = freeAt(F0, t);
  const at = middle(F.axes, F.w);
  return { X: add(F.X, at.r, M), V: add(F.V, at.v), ax: F.axes, w: F.w };
}
/** Hubble struck: an impulse [kg m/s] at a point from its middle [m] (home), at a scene time. It moves off, and it turns. */
export function freeStruck(c: CameraController, t: number, J: V3, r: V3) {
  if (!c.arm.free) return;
  const F = freeAt(c.arm.free, t);
  const before = middle(F.axes, F.w);
  const w = add(F.w, home(F.axes, own(F.axes, cross(r, J)).map((x, i) => x / (HUBBLE.kg * HUBBLE.k2[i]!)) as V3));
  const V = add(add(F.V, before.v), J, 1 / (HUBBLE.kg * C_MPS));
  c.arm.free = { ...F, w, V: add(V, middle(F.axes, w).v, -1) };
}

/** Hubble let go, on the ship's frame now; null: held, berthed, or a hundred kilometres off. */
export function freeOnShip(c: CameraController): (Placed & { v: V3 }) | null {
  const F0 = c.arm.free;
  const P = c.activePoseNow();
  if (!F0 || !P || fleet.active !== "shuttle") return null;
  // (the arm's frame is before the ship's flight: brought to the ship's own instant — a thirtieth of a second is 650 m here)
  const F = freeAt(F0, P.t);
  const ax = P.ax as M3;
  const d = add(F.X, P.X as V3, -1).map((x) => x * M_METRES) as V3;
  if (len(d) > 1e5) return null;
  const at = own(ax, d);
  // (its velocity against the point of the ship's frame where it is)
  const w = add(c.ownTurn(ax) as V3, shuttleRound(c) ?? [0, 0, 0]);
  const carried = [w[1] * d[2] - w[2] * d[1], w[2] * d[0] - w[0] * d[2], w[0] * d[1] - w[1] * d[0]].map((x) => (x * M) as number) as V3;
  const v = add(add(F.V, P.V as V3, -1), carried, -1).map((x) => x * C_MPS) as V3;
  return { at, axes: F.axes.map((a) => own(ax, a)) as M3, v: own(ax, v) };
}

export function armWorld(c: CameraController): ArmWorld {
  const A = c.arm;
  return {
    bus: !c.orbiter.effects.dark,
    gpc: smRuns(c.orbiter),
    bay: A.bay ?? (c.shuttleBay ? 1 : 0),
    free: A.state.load === "free" ? freeOnShip(c) : null,
    // (its joints without their heaters, stiff in the cold: slow)
    fine: c.pilot.precision || c.orbiter.state.warm.arm[0]! < -20,
    latches: latchesFed(c.orbiter.state, c.orbiter.power),
  };
}

/** The arm cut off its pedestals and pushed away, for good (panel A14): what to say; Hubble in its hand, it stays. */
export function armJettison(c: CameraController): string {
  const A = c.arm;
  if (A.state.load === "arm") {
    for (const k of ["shl", "fwd", "mid", "aft"]) c.orbiterSwitch(`rms/rms-port-jett-${k}-switch`, 0);
    return t("Arm jettison: not with Hubble in its hand");
  }
  haltArm(A.state);
  approachOff(A);
  A.hands = false;
  A.direct = 0;
  A.state = { ...newArm(A.state.load), latch: A.state.latch, latchWant: A.state.latchWant, gone: true };
  return t("Arm jettisoned: it drifts away, the bay is clear");
}

/** The keys given to the arm in hand, taken from the ship: its end's way — right, up, ahead —, its turn: the nose up, right, a roll. */
function armHand(this: CameraController, i: PilotInput): PilotInput {
  // (right-handed: up about the right, to the right about the bottom, a roll right about what is ahead)
  this.arm.hand = { move: [i.tx, i.ty, i.tz], turn: [i.pitch, -i.yaw, i.roll], joint: i.ty };
  i.tx = i.ty = i.tz = i.pitch = i.yaw = i.roll = 0;
  return i;
}

/** Its frame: the doors, the arm, Hubble's own orbit. `sec`: the scene's seconds. */
function armFly(this: CameraController, inp: PilotInput, sec: number) {
  const A = this.arm;
  A.bay ??= this.shuttleBay ? 1 : 0;
  A.bay += Math.min(Math.max((this.shuttleBay ? 1 : 0) - A.bay, -sec / BAY_DOOR_S), sec / BAY_DOOR_S);
  const nav = this.ourNav(cameraFrame(this.s));
  if (A.free && nav) A.free = freeAt(A.free, nav.t);
  if (A.approach) armGuide(this, inp, sec);
  if (sec <= 0) return;
  const was = A.state.load === "arm" ? loadPlace(A.state) : null;
  const hand = A.direct && A.state.mode === "joint" ? { ...IDLE, joint: A.direct } : A.hands ? A.hand : IDLE;
  let ev: ArmEvent[] = [];
  // (its laws at a tenth of a second at most, whatever the warp; past a minute a frame it waits)
  for (let left = Math.min(sec, 60); left > 0; left -= 0.1) ev = ev.concat(armStep(A.state, hand, armWorld(this), Math.min(left, 0.1)));
  if (was && A.state.load === "free") armLetGo(this, was);
  if (A.state.load !== "free") A.free = null;
  A.seen = A.state.load === "free" ? freeOnShip(this) : null;
  fleet.cargo = armCargo(A.state);
  for (const e of ev) armSaid(this, e);
}

/** Hubble let go where it was held: the ship's velocity and turn there. */
function armLetGo(c: CameraController, p: Placed) {
  const P = c.activePoseNow();
  const nav = c.ourNav(cameraFrame(c.s));
  if (!P || !nav) return;
  const ax = P.ax as M3;
  const d = home(ax, p.at);
  const w = add(c.ownTurn(ax) as V3, shuttleRound(c) ?? [0, 0, 0]);
  const v = [w[1] * d[2] - w[2] * d[1], w[2] * d[0] - w[0] * d[2], w[0] * d[1] - w[1] * d[0]] as V3;
  c.arm.free = {
    t: nav.t,
    X: add(P.X as V3, d, M),
    V: add(P.V as V3, v, M),
    axes: p.axes.map((a) => home(ax, a)) as M3,
    w: w.map((x) => (x * C_MPS) / M_METRES) as V3,
  };
}

function armSaid(c: CameraController, e: ArmEvent) {
  const A = c.arm.state;
  const say = (x: string) => c.onPilotMessage?.(x);
  if (e === "grappled") say(t("Arm: Hubble grappled"));
  else if (e === "missed") say(t("Arm: the snare closed on nothing — the pin must be within 10 cm and 15°"));
  else if (e === "released") say(A.load === "free" ? t("Hubble released — back the ship away with I") : t("Arm: its snare is open"));
  else if (e === "berthed") say(t("Hubble berthed: its three latches are shut"));
  else if (e === "unberthed") say(t("Hubble's berth latches are open"));
  else if (e === "out") say(t("Arm: rolled out"));
  else if (e === "in") say(t("Arm: stowed"));
  else if (e === "stopped" || e === "limit") say(tf("Arm stopped: {0}", armWhy(A.stop ?? "reach")));
}

/** how far from where the arm takes it the ship stops [m]; its fastest on the way [m/s]; its thrusters' dead band [m/s] */
const TAKE = { near: 0.15, v: 0.35, band: 0.02, fine: 0.006 } as const;
/** where Hubble is left, over the bay [m] */
const AWAY: V3 = [ALOFT.at[0], ALOFT.at[1] + 46, ALOFT.at[2]];
function approachOff(A: ShuttleArm) {
  A.approach = A.kept = A.leaving = false;
  A.pushing = [false, false, false];
}
/** The ship brought under Hubble, its bay to it, until its pin is where the arm takes it: its thrusters' pulses, as the crew would. */
function armGuide(c: CameraController, inp: PilotInput, sec: number) {
  const A = c.arm;
  const p = A.state.load === "free" ? freeOnShip(c) : null;
  const off = (say?: string) => {
    approachOff(A);
    if (say) c.onPilotMessage?.(say);
  };
  // (in the snare: its thrusters quiet)
  if (A.state.load === "arm" || A.state.snareWant === 1) return off();
  if (!p || len(p.at) > 300) return off(t("Approach stopped: Hubble is not in reach"));
  if ([inp.tx, inp.ty, inp.tz, inp.throttle].some((x) => x !== 0)) return off(t("Approach stopped: by hand"));
  const e = add(p.at, A.leaving ? AWAY : ALOFT.at, -1);
  const far = len(e);
  // (backed away: Hubble over the bay, far enough for the ship to turn)
  if (A.leaving && p.at[1] > AWAY[1] - 6) return off(t("Hubble left behind: the ship may turn"));
  if (!A.leaving && !A.kept && far < TAKE.near && len(p.v) < TAKE.band) {
    A.kept = true;
    c.onPilotMessage?.(t("Hubble in the arm's reach: the ship keeps it there"));
  }
  if (sec <= 0) return;
  // (Hubble's velocity seen from the ship wanted: to its place, slower as it nears; over the bay last, down onto it)
  const across = Math.hypot(e[0], e[2]);
  const goal: V3 = across > 1.5 && e[1] < 6 ? [e[0], Math.min(e[1] - 6, 0), e[2]] : e;
  const g = len(goal);
  const want = goal.map((x) => (-x / Math.max(g, 1e-6)) * Math.min(TAKE.v, Math.sqrt(2 * 0.004 * g), 0.06 * g)) as V3;
  const push = add(p.v, want, -1);
  const band = Math.min(Math.max(0.01 * far, TAKE.fine), TAKE.band);
  const on = push.map((x, i) => pulsing(A.pushing[i]!, Math.abs(x), band)) as [boolean, boolean, boolean];
  A.pushing = on;
  // (the ship pushed the way Hubble moves too fast: x its left — tx its right)
  if (on[0]) inp.tx = -Math.sign(push[0]);
  if (on[1]) inp.ty = Math.sign(push[1]);
  if (on[2]) inp.tz = Math.sign(push[2]);
}

/** Its orders, the same for its card, its panel, the wheel, __bh and TARS: what is said. */
function armOrder(this: CameraController, o: ArmOrder): string {
  if (fleet.active !== "shuttle") return t("Arm: the Space Shuttle's");
  if (this.airFlight.last && (this.airFlight.last.out.q ?? 0) > 5) return t("Arm: in orbit only");
  if (this.landed || this.rolling || this.pads.on || this.ascent) return t("Arm: in orbit only");
  const A = this.arm;
  const S = A.state;
  if (S.gone) return t("Arm: jettisoned");
  // (the crew's own order while the Shuttle flies a plan by itself: the plan let go, or it would undo it)
  if (this.shuttleAuto && !this.shuttleAuto.giving) this.shuttleAutoSet(null);
  switch (o) {
    case "point":
      return this.armGo();
    case "halt":
      haltArm(S);
      approachOff(A);
      return t("Arm: stopped");
    case "hands":
      A.hands = !A.hands;
      A.hand = { ...IDLE };
      if (A.hands) {
        haltArm(S);
        if (S.out === 1 && S.cradle === 1) S.brakes = false;
        return t("Arm in hand: I K J L H N move its end, W S A D Q E turn it");
      }
      return t("The thruster keys are the ship's again");
    case "power":
      S.power = !S.power;
      if (!S.power) haltArm(S);
      return S.power ? t("Arm: powered") : t("Arm: power off");
    case "brakes":
      S.brakes = !S.brakes;
      if (S.brakes) haltArm(S);
      return S.brakes ? t("Arm: brakes on") : t("Arm: brakes off");
    case "snare":
      if (!S.power || armWorld(this).bus === false) return t("Arm: no power");
      if (S.snareWant === 1 && S.load === "arm" && S.latch < 1 && S.latchWant === 1) return tf("Arm: {0}", armWhy("latching"));
      haltArm(S);
      S.snareWant = S.snareWant ? 0 : 1;
      return S.snareWant ? t("Arm: snare closing") : t("Arm: snare opening");
    case "leave": {
      if (A.leaving) {
        approachOff(A);
        return t("Approach stopped");
      }
      const p = S.load === "free" ? freeOnShip(this) : null;
      if (!p || len(p.at) > 250) return t("Backing away: from Hubble let go, within 250 m");
      if (S.task) return tf("Arm: {0}", armWhy("moving"));
      if (atPin(S, p)) return tf("Arm: {0}", armWhy("close"));
      approachOff(A);
      this.shuttleProp.dap.lvlh = true;
      this.pilot.setHold("none");
      A.approach = A.leaving = true;
      return t("The ship backs away from Hubble on its thrusters");
    }
    case "approach": {
      if (A.approach) {
        approachOff(A);
        return t("Approach stopped");
      }
      const p = S.load === "free" ? freeOnShip(this) : null;
      if (!p || len(p.at) > 250) return t("Approach: Hubble must be let go, within 250 m");
      if (atPin(S, p)) return tf("Arm: {0}", armWhy("close"));
      this.shuttleProp.dap.lvlh = true;
      this.pilot.setHold("none");
      A.approach = true;
      return t("Approach: the ship brought under Hubble on its thrusters");
    }
    default: {
      const no = beginTask(S, o, armWorld(this));
      if (no) return tf("Arm: {0}", armWhy(no));
      A.hands = false;
      return ORDERS[o]();
    }
  }
}
/** Everything of its own let go — Backspace, another craft taken —: its sequence, the ship brought to Hubble, its direct drive, the keys
 *  given back to the ship; it stands where it is, what it holds held. Whether something ran. */
function armRelease(this: CameraController): boolean {
  const A = this.arm;
  const ran = !!A.state.task || A.approach || A.hands || A.direct !== 0;
  haltArm(A.state);
  approachOff(A);
  A.hands = false;
  A.hand = { ...IDLE };
  A.direct = A.ready = 0;
  return ran;
}
/** the panel's drive selections (A8): four automatic sequences, then by hand */
const AUTO: Record<number, Exclude<ArmTask, "opr">> = { 2: "grapple", 3: "raise", 4: "berth", 5: "stow" };
/** … and the crew's own end point, « OPR CMD » */
const OPR_CMD = 1;
const DRIVE: Record<number, ArmMode> = { 6: "ship", 7: "end", 8: "ship", 9: "ship", 10: "joint", 11: "joint" };
/** One of the switches of its panel moved, by its name there: what is said, if anything is. */
function armSwitch(this: CameraController, id: string, v: number): string | null {
  if (fleet.active !== "shuttle") return null;
  const A = this.arm;
  const S = A.state;
  const latch = /^retention-release-/.test(id);
  if (latch) {
    // (its berth's, together: they open on what the arm holds)
    if (v && S.load !== "arm") return t("Hubble's latches: grapple it first");
    if (!armWorld(this).latches) return t("Hubble's latches: no power — its logic (panel A6), the payload's bus (R1)");
    S.latchWant = v ? 0 : 1;
    return null;
  }
  if (S.gone) return t("Arm: jettisoned");
  switch (id) {
    case "rms-power-switch":
      return !!v === S.power ? null : this.armOrder("power");
    case "rms-brake-switch":
      return !!v === S.brakes ? null : this.armOrder("brakes");
    case "shoulder-brace-release-switch":
      if (v && !S.brace && S.power) {
        S.brace = true;
        return t("Arm: its shoulder brace is released");
      }
      return null;
    case "mpm-deploy-switch":
      if (v && !S.brace) return t("Arm: release its shoulder brace first");
      if (!v && !stowed({ ...S, out: 0 })) return t("Arm: back in its cradles and latched first");
      S.outWant = v ? 1 : 0;
      return null;
    case "mpm-release-switch":
      S.cradleWant = v ? 0 : 1;
      return null;
    case "rms-save-switch":
      if (v) {
        haltArm(S);
        S.brakes = true;
        A.direct = 0;
        return t("Arm: safed, its brakes on");
      }
      return null;
    case "joint-sel-mode":
      if (v <= 5) S.joint = v;
      return null;
    case "direct-drive-switch":
      A.direct = Math.sign(v);
      if (v) this.armSetMode("joint");
      return null;
    case "auto-switch":
      if (!v) return S.task ? this.armOrder("halt") : null;
      return A.ready ? this.armSwitch("drive", A.ready) : null;
    case "drive": {
      const auto = AUTO[v];
      A.ready = auto || v === OPR_CMD ? v : 0;
      if (v === OPR_CMD) return this.armGo();
      if (auto) return this.armOrder(auto);
      const mode = DRIVE[v];
      return mode ? this.armSetMode(mode) : null;
    }
  }
  return null;
}

/** The arm sent to the crew's own end point (« OPR CMD », PROCEED): the six figures given — X, Y, Z [in], pitch, yaw, roll [°] —, or those typed on
 *  SPEC 94. What is said. */
function armGo(this: CameraController, end?: readonly number[]): string {
  if (fleet.active !== "shuttle") return t("Arm: the Space Shuttle's");
  const S = this.arm.state;
  if (S.gone) return t("Arm: jettisoned");
  if (this.landed || this.rolling || this.pads.on || this.ascent) return t("Arm: in orbit only");
  if (end) {
    if (end.length !== 6 || !end.every(Number.isFinite)) return tf("Arm: {0}", armWhy("noend"));
    S.opr = { end: [...end], check: "" };
  }
  const w = armWorld(this);
  if (S.opr && !checkEnd(S, w) && !taskRefused(S, "opr", w)) return t("Arm: something stands at that end point");
  const no = beginTask(S, "opr", w);
  if (no) return tf("Arm: {0}", armWhy(no));
  this.arm.hands = false;
  return ORDERS.opr();
}
/** An item of SPEC 94 typed: whether the game does it. */
function armItem(this: CameraController, n: number, v?: number): boolean {
  if (fleet.active !== "shuttle" || this.arm.state.gone) return false;
  const S = this.arm.state;
  if (n === 5 || n === 6) {
    if (S.power !== (n === 5)) this.armOrder("power");
    return true;
  }
  if (n >= 18 && n <= 23 && v !== undefined) {
    typeEnd(S, n - 18, v);
    return true;
  }
  if (n === 25 && S.opr) {
    checkEnd(S, armWorld(this));
    return true;
  }
  return false;
}

/** Its hand's mode: the ship's axes, its end's own, one joint. */
function armSetMode(this: CameraController, mode: ArmMode, joint = this.arm.state.joint): string {
  const S = this.arm.state;
  haltArm(S);
  S.mode = mode;
  S.joint = Math.min(Math.max(Math.round(joint), 0), 5);
  return mode === "ship"
    ? t("Arm: along the ship's axes")
    : mode === "end"
      ? t("Arm: along its end's axes")
      : tf("Arm: one joint, {0}", armJoint(S.joint));
}
export const armJoint = (k: number) =>
  [t("shoulder yaw"), t("shoulder pitch"), t("elbow"), t("wrist pitch"), t("wrist yaw"), t("wrist roll")][k] ?? "";

/** Put aboard, or beside: a scene's, a mission's. `load`: Hubble on its berth, or let go `off` metres over where the arm takes it. */
function armFit(this: CameraController, load: LoadAt, off: V3 = [0, 0, 0]) {
  const A = (this.arm = new ShuttleArm());
  A.state = load === "none" ? newArm() : readyArm(load);
  if (load !== "free") return;
  A.seen = { at: add(ALOFT.at, off), axes: ALOFT.axes };
  armLetGo(this, A.seen);
}

/** What the crew sees of it: for its card, its page, __bh and TARS. */
function armInfo(this: CameraController) {
  if (fleet.active !== "shuttle") return null;
  const A = this.arm;
  const S = A.state;
  const w = armWorld(this);
  const e = endOf(S);
  const p = loadPlace(S, w.free);
  const off = p && S.load !== "arm" ? pinOff(e, p) : null;
  const can = (o: ArmTask) => taskRefused(S, o, w);
  // (what comes next, by where things stand)
  const next: ArmOrder | null = S.task
    ? null
    : S.load === "free" && can("grapple") === "far"
      ? "approach"
      : S.load === "arm"
        ? S.latch === 1
          ? "raise"
          : len(add(p!.at, ALOFT.at, -1)) < 0.3
            ? "berth"
            : "raise"
        : ((["deploy", "grapple", "stow"] as const).find((o) => !can(o)) ?? null);
  return {
    power: S.power,
    brakes: S.brakes,
    out: S.out,
    cradle: S.cradle,
    stowed: stowed(S),
    mode: S.mode,
    joint: S.joint,
    joints: [...S.q] as Joints,
    end: { at: e.at, dir: e.dir },
    // (as its crew reads it — SPEC 94 —: X, Y, Z [in], pitch, yaw, roll [°]; the end point typed there)
    por: porOf(e).map((x) => Math.round(x * 10) / 10),
    opr: S.opr ? { end: [...S.opr.end], check: S.opr.check } : null,
    snare: S.snare,
    load: S.load,
    latch: S.latch,
    task: S.task?.id ?? null,
    stop: S.stop,
    hands: A.hands,
    approach: A.approach,
    kept: A.kept,
    leaving: A.leaving,
    bay: w.bay,
    pin: off,
    /** Hubble's middle from the bay's [m], its way against the ship [m/s] */
    hubble: p ? { range: len(add(middleOf(p), [0, 4, BERTH.z], -1)), v: w.free ? len((w.free as Placed & { v: V3 }).v) : 0 } : null,
    next,
  };
}

/** The bay cannot be shut on it: why, or null. */
export function bayHeld(c: CameraController): string | null {
  const S = c.arm.state;
  if (bayFree(S)) return null;
  return S.load === "berth" || S.load === "arm"
    ? t("Payload bay doors: Hubble stands in the bay")
    : t("Payload bay doors: stow the arm first");
}

/** Its own cameras: on its hand, on its elbow; `anew`: where the arm is now. */
export function armCamera(c: CameraController, which: "armEnd" | "armElbow", anew = false): MountPose {
  if (anew || !c.armCams) c.armCams = { armEnd: cameraAt(c, "armEnd"), armElbow: cameraAt(c, "armElbow") };
  return c.armCams[which];
}
/** A camera put on a monitor of the aft station (1 the upper one, 2): what to say. */
function tvSelect(this: CameraController, monitor: number, camera: CctvSource): string {
  if (fleet.active !== "shuttle") return t("The television: the Space Shuttle's");
  if ((monitor !== 1 && monitor !== 2) || !CCTV.includes(camera)) return t("No such camera");
  this.arm.tv[monitor - 1] = camera;
  return tf("Monitor {0}: {1}", monitor, camera === "auto" ? t("automatic") : camera.toUpperCase());
}
/** What its television's cameras have before them (src/shuttle/cctv.ts), on the ship's frame. */
export function tvScene(c: CameraController): CctvScene {
  const A = c.arm.state;
  const g = c.dockInfo?.kind === "iss" && c.dockInfo.own === "shuttle" ? c.dockInfo : null;
  const load = loadPlace(A, c.arm.seen);
  const mid = load ? middleOf(load) : null;
  return {
    port: g
      ? add(VESSELS.shuttle.ports[0]!.centre, own(g.sh as M3, add(g.c as V3, g.ring as V3, -1).map((x) => x * M_METRES) as V3))
      : null,
    docked: !!c.docked,
    load: mid && len(mid) < 500 ? mid : null,
    hand: A.power && !stowed(A) && A.cradle > 0.99 ? endOf(A).at : null,
    elbow: { ...cameraAt(c, "armElbow"), fov: 46 },
    wrist: { ...cameraAt(c, "armEnd"), fov: 55 },
  };
}
function cameraAt(c: CameraController, which: "armEnd" | "armElbow"): MountPose {
  const S = c.arm.state;
  const e: ArmPose = endOf(S);
  if (which === "armEnd") {
    // (on the hand's top, half a metre behind the snare, looking along it)
    const eye = add(add(e.at, e.dir, -0.55), e.up, 0.36);
    return { eye, aim: add(eye, e.dir, 10), up: e.up };
  }
  // (on the forearm, a metre past the elbow, out of its way: over it and to the bay's side)
  const fore = add(e.wrist, e.elbow, -1);
  const l = len(fore);
  const f = fore.map((x) => x / l) as V3;
  const over = add([0, 1, 0], f, -f[1]);
  const up = over.map((x) => x / Math.max(len(over), 0.05)) as V3;
  const eye = add(add(add(e.elbow, f, 0.8), up, 0.75), [-1, 0, 0], 0.45);
  const held = loadPlace(S, c.arm.seen);
  // (its hand; what it holds, a quarter of the way to its middle; let go, Hubble far off is all there is to see)
  const share = S.load === "free" && held ? Math.min(Math.max(len(add(held.at, e.at, -1)) / 12, 0.25), 0.9) : 0.25;
  return { eye, aim: held ? add(e.at, add(middleOf(held), e.at, -1), share) : e.at, up: [0, 1, 0] };
}

type Shown = Renderer["combatOthers"][number];
/** Hubble and its berth, about the view (sim.ts → renderer.combatOthers). */
function armShips(this: CameraController, view: CameraController = this): Shown[] {
  const A = this.arm;
  if (A.state.load === "none" && !A.free) return [];
  if (fleet.active !== "shuttle") return [];
  const E = bodyView(view, "earth");
  const pose = this.activePoseNow();
  if (!E || !pose) return [];
  const ax = pose.ax as M3;
  const o: V3 = view === this ? [0, 0, 0] : (add(pose.X as V3, E.nav.X, -1).map((x) => x * M_METRES) as V3);
  const put = (id: Shown["id"], p: Placed): Shown => ({
    id,
    rel: E.toCam(add(o, home(ax, p.at))),
    axes: p.axes.map((a) => E.toCam(home(ax, a))) as Shown["axes"],
    hidden: false,
    far: false,
  });
  const out = [
    put("hubble-berth", {
      at: [0, 0, BERTH.z],
      axes: [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
    }),
  ];
  const p = loadPlace(A.state, freeOnShip(this));
  if (p) out.push(put("hubble", p));
  return out;
}

/** What it adds to the ship's mass, held or berthed. */
export function armCargo(A: ArmState): { m: number; com: V3; k2: V3 } | null {
  const p = loadPlace(A);
  if (!p) return null;
  // (its radii of gyration on the ship's axes, its own nearly round: along its aperture's way the least)
  const k2 = [0, 1, 2].map((i) => p.axes.reduce((a, x, j) => a + x[i]! ** 2 * HUBBLE.k2[j]!, 0)) as V3;
  return { m: HUBBLE.kg, com: middleOf(p), k2 };
}
/** the arm's joints for the orbiter's rig: the model's pitches are down */
export const armProps = (S: ArmState): Record<string, number> => {
  const R = "fdm/jsbsim/systems/rms/ang-";
  return {
    "shuttle/arm-out": S.out,
    [`${R}shoulder-yaw-deg`]: S.q[0],
    [`${R}shoulder-pitch-deg`]: -S.q[1],
    [`${R}ellbow-pitch-deg`]: -S.q[2],
    [`${R}wrist-pitch-deg`]: -S.q[3],
    [`${R}wrist-yaw-deg`]: S.q[4],
    [`${R}wrist-roll-deg`]: S.q[5],
  };
};
export const ARM_LENGTH = ARM.upper + ARM.lower + ARM.wrist + ARM.hand;
export const pinAhead = onPin;

declare module "../controls" {
  interface CameraController {
    armFly: typeof armFly;
    armGo: typeof armGo;
    armItem: typeof armItem;
    armHand: typeof armHand;
    armOrder: typeof armOrder;
    armSetMode: typeof armSetMode;
    armSwitch: typeof armSwitch;
    armFit: typeof armFit;
    armRelease: typeof armRelease;
    armInfo: typeof armInfo;
    armShips: typeof armShips;
    tvSelect: typeof tvSelect;
  }
}
export function installArm(C: { prototype: CameraController }) {
  Object.assign(C.prototype, {
    ...{ armFly, armHand, armOrder, armSetMode, armSwitch, armFit, armRelease, armInfo, armShips, tvSelect },
    ...{ armGo, armItem },
  });
}

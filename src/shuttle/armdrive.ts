// The Shuttle's arm driven (docs/PLAN-NAVETTE-HELICOPTERES.md, N11; Shuttle Crew Operations Manual, 2.21): its power, the brace on its
// shoulder, the pedestals that roll it out, the latches of its cradles, its brakes; by hand — its end along the ship's axes or its own, one
// joint alone — or by its automatic sequences; the snare on the pin, Hubble's berth latches; what stops it, said. Pure: seconds, the ship's
// frame; src/controller/arm.ts flies it.
import {
  ARM,
  add,
  type ArmPose,
  armPose,
  armReach,
  armTowards,
  dot,
  type End,
  endAt,
  inLimits,
  type Joints,
  len,
  type M3,
  PLACES,
  porOf,
  SNARE,
  spin,
  type V3,
} from "./arm";
import { ALOFT, BERTHED, clearance, gripOf, heldBy, nearCradle, onPin, pinOff, type Placed } from "./payload";

export type ArmMode = "ship" | "end" | "joint";
export type ArmTask = "deploy" | "stow" | "grapple" | "release" | "raise" | "berth" | "opr";
export type LoadAt = "berth" | "arm" | "free" | "none";

export interface ArmState {
  /** its power; the brake on its joints */
  power: boolean;
  brakes: boolean;
  /** the launch brace on its shoulder let go (once: it does not go back) */
  brace: boolean;
  /** the pedestals: in 0 … 1 out, asked; the three cradles' latches 0 shut … 1 open, asked */
  out: number;
  outWant: 0 | 1;
  cradle: number;
  cradleWant: 0 | 1;
  mode: ArmMode;
  joint: number;
  q: Joints;
  /** the end's way now [m/s, deg/s], on the ship's axes: eased */
  v: V3;
  w: V3;
  /** the snare: 0 open … 1 shut on the pin and drawn rigid, asked */
  snare: number;
  snareWant: 0 | 1;
  /** Hubble: on its berth, held, let go, or not aboard; how it is held */
  load: LoadAt;
  grip: { at: V3; axes: M3 } | null;
  /** the berth's three latches: 1 shut … 0 open, asked */
  latch: number;
  latchWant: 0 | 1;
  /** the sequence under way, its leg */
  task: { id: ArmTask; leg: number } | null;
  /** why it stands still, or null; how long it has moved again since [s] */
  stop: string | null;
  freed: number;
  /** cut off its pedestals, for good */
  gone?: boolean;
  /** the crew's own end point (SPEC 94, « OPR CMD »): X, Y, Z [in], pitch, yaw, roll [°]; what its check said */
  opr?: { end: number[]; check: "" | "GOOD" | "FAIL" };
}
/** moved again this long, what stopped it is forgotten [s]: pushed on against it, it is said once */
const FREED = 0.5;
export const newArm = (load: LoadAt = "none"): ArmState => ({
  power: false,
  brakes: true,
  brace: false,
  out: 0,
  outWant: 0,
  cradle: 0,
  cradleWant: 0,
  mode: "ship",
  joint: 0,
  q: [...PLACES.cradle],
  v: [0, 0, 0],
  w: [0, 0, 0],
  snare: 0,
  snareWant: 0,
  load,
  grip: null,
  // (its berth waits for it open)
  latch: load === "free" ? 0 : 1,
  latchWant: load === "free" ? 0 : 1,
  task: null,
  stop: null,
  freed: 0,
});
/** Out of its cradles, awake, over the bay: as a flight begun with Hubble in sight finds it. */
export const readyArm = (load: LoadAt): ArmState => ({
  ...newArm(load),
  power: true,
  brace: true,
  out: 1,
  outWant: 1,
  cradle: 1,
  cradleWant: 1,
  q: [...PLACES.above],
});

/** the pedestals' roll, the cradles' latches, the berth's [s]; with a load: a share of its rates */
export const PACE = { out: 34, cradle: 8, latch: 20, loaded: 0.3 } as const;
/** its end by hand: its fastest [m/s], its turn [deg/s], how it gathers speed; the last metre's */
const HAND = { v: 0.3, w: 3, up: 0.2, fine: 0.05 } as const;
/** no nearer than this to anything [m] */
export const KEEP = 0.12;

/** What the crew asks of it by hand: its end's way and turn −1…1 on the mode's axes, a joint's −1…1. */
export interface ArmHand {
  move: V3;
  turn: V3;
  joint: number;
}
export const IDLE: ArmHand = { move: [0, 0, 0], turn: [0, 0, 0], joint: 0 };
export interface ArmWorld {
  /** its bus has power; the bay's doors open 0…1 */
  bus: boolean;
  /** the systems' computer runs (computers.ts); false: neither its sequences nor its end's modes, a joint at a time alone */
  gpc?: boolean;
  bay: number;
  /** Hubble let go: where it is, about the ship; null: not in sight */
  free: Placed | null;
  fine?: boolean;
  /** the berth's latches have their electricity (none said: they do) */
  latches?: boolean;
}

export const endOf = (A: ArmState): ArmPose => armPose(A.q, A.out);
/** Where Hubble is on the ship's frame: on its berth, on the arm; let go, the world says. */
export function loadPlace(A: ArmState, free: Placed | null = null): Placed | null {
  if (A.load === "berth") return BERTHED;
  if (A.load === "arm" && A.grip) return heldBy(endOf(A), A.grip);
  return A.load === "free" ? free : null;
}
export const stowed = (A: ArmState) => A.out === 0 && A.cradle === 0 && A.q.every((x) => Math.abs(x) < 1e-6);
/** The doors can shut: the arm in, Hubble gone — it stands ten metres over them. */
export const bayFree = (A: ArmState) => stowed(A) && A.load !== "berth" && A.load !== "arm";

const at = (q: Joints, to: Joints) => q.every((x, i) => Math.abs(x - to[i]!) < 1e-6);
const ramp = (x: number, want: number, step: number) => x + Math.min(Math.max(want - x, -step), step);

type Where = (A: ArmState, w: ArmWorld) => Placed | null;
/** What a sequence does, leg by leg. */
type Leg =
  | { do: "wake" | "out" | "in" | "unlatch" | "latch" | "snare" | "open" | "free" | "fix" }
  | { to: Joints }
  | { by: Where; off: number }
  | { line: Where; off: number; share: number }
  | { end: "opr" };
/** short of the pin, before it goes straight onto it [m] */
const OFF = 1.8;
const berthed = () => BERTHED;
const there: Where = (A, w) => loadPlace(A, w.free);
const LEGS: Record<ArmTask, readonly Leg[]> = {
  deploy: [{ do: "wake" }, { do: "out" }, { do: "unlatch" }, { to: PLACES.above }],
  stow: [{ to: PLACES.up }, { to: PLACES.above }, { to: PLACES.cradle }, { do: "latch" }, { do: "in" }],
  // (round by outboard, two metres off the pin, then straight onto it)
  grapple: [{ to: PLACES.up }, { by: there, off: OFF }, { line: there, off: 0, share: 0.25 }, { do: "snare" }],
  release: [{ do: "open" }, { line: there, off: OFF, share: 0.25 }, { to: PLACES.up }],
  raise: [{ do: "free" }, { line: () => lifted, off: 0, share: 0.5 }, { line: () => ALOFT, off: 0, share: 1 }],
  berth: [
    { line: () => ALOFT, off: 0, share: 1 },
    { line: () => lifted, off: 0, share: 1 },
    { line: berthed, off: 0, share: 0.25 },
    { do: "fix" },
  ],
  opr: [{ end: "opr" }],
};
/** just off its berth */
const lifted: Placed = { at: add(BERTHED.at, [0, 1, 0], 1.2), axes: BERTHED.axes };

/** Its hand still at the pin of Hubble let go — closer than its own backing away leaves it —: nothing may move about it but that. */
export function atPin(A: ArmState, free: Placed | null | undefined): boolean {
  if (A.load !== "free" || !free || A.out < 1 || A.cradle < 1) return false;
  return len(add(endOf(A).at, onPin(free, 0).at, -1)) < 1.2;
}
/** Why a sequence cannot begin; null: it can. */
export function taskRefused(A: ArmState, id: ArmTask, w: ArmWorld): string | null {
  if (w.bay < 1) return "bay";
  if (!w.bus) return "bus";
  if (w.gpc === false) return "gpc";
  if (id === "deploy") return A.out === 1 && A.cradle === 1 ? "out" : null;
  if (A.out < 1 || A.cradle < 1) return "in";
  if (id === "stow") return A.load === "arm" ? "holding" : stowed(A) ? "stowed" : null;
  if (id === "grapple") {
    if (A.load === "arm") return "holding";
    if (A.load === "none") return "nothing";
    const p = loadPlace(A, w.free);
    return p && armReach(onPin(p, OFF), A.q) ? null : "far";
  }
  if (id === "opr") return !A.opr ? "noend" : armReach(endAt(A.opr.end), A.q) ? null : "reach";
  // (its snare opened by hand: the hand backed away, as at the end of a release)
  if (id === "release" && atPin(A, w.free)) return null;
  if (A.load !== "arm") return "empty";
  // (a snare on its way open lets go of Hubble in the middle of the way: ARM-2's explorer, 27 Dec 2026; one still drawing it tight
  // may be told what comes next: the arm waits for it — the school's lesson does)
  if (id !== "release" && A.snareWant === 0) return "opening";
  return id === "raise" && A.latch < 1 && len(add(loadPlace(A)!.at, ALOFT.at, -1)) < 0.05 ? "there" : null;
}
/** A sequence begun (null: it can), or why not. */
export function beginTask(A: ArmState, id: ArmTask, w: ArmWorld): string | null {
  const no = taskRefused(A, id, w);
  if (no) return no;
  // (Hubble let go over the bay, not on its berth: only its latches hold it there)
  if (id === "release" && A.latch < 1 && A.latchWant === 1) return "latching";
  // (its hand at the pin already: straight onto it, not round by its rest)
  A.task = { id, leg: id === "grapple" && atPin(A, w.free) ? 2 : 0 };
  A.power = true;
  A.brakes = false;
  A.stop = null;
  return null;
}
/** The end point the crew types: one of its six figures, the others where the arm is (« ITEM 18 » to 23); its check, « ITEM 25 »: whether
 *  the arm reaches it with nothing in the way there. */
export function typeEnd(A: ArmState, k: number, v: number) {
  const end = A.opr?.end ?? porOf(endOf(A)).map((x) => Math.round(x * 10) / 10);
  end[k] = v;
  A.opr = { end, check: "" };
}
export function checkEnd(A: ArmState, w: ArmWorld): boolean {
  if (!A.opr) return false;
  const e = endAt(A.opr.end);
  const q = armReach(e, A.q);
  const held = A.load === "arm" && A.grip ? heldBy(e, A.grip) : null;
  const good = !!q && clearance(q, held, A.load === "arm" ? null : loadPlace(A, w.free)).gap >= KEEP;
  A.opr.check = good ? "GOOD" : "FAIL";
  return good;
}
export function haltArm(A: ArmState) {
  A.task = null;
  A.v = [0, 0, 0];
  A.w = [0, 0, 0];
}

/** What a step did, for its words and its sounds. */
export type ArmEvent =
  | "grappled"
  | "missed"
  | "released"
  | "berthed"
  | "unberthed"
  | "out"
  | "in"
  | "latched"
  | "unlatched"
  | "done"
  | "stopped"
  | "limit";

/** The joints moved to `q`, if nothing is in the way. */
function tryJoints(A: ArmState, q: Joints, w: ArmWorld, ev: ArmEvent[]): boolean {
  if (!inLimits(q)) return halt(A, "limit", ev);
  const e = armPose(q, A.out);
  const held = A.load === "arm" && A.grip ? heldBy(e, A.grip) : null;
  const still = A.load === "arm" ? null : loadPlace(A, w.free);
  // (over its own cradles, its sill is where it belongs; Hubble by its berth, its platform)
  if (!(nearCradle(q) && !held)) {
    const c = clearance(q, held, still);
    const low = !!held && c.what === "berth" && Math.hypot(held.at[0] - BERTHED.at[0], held.at[2] - BERTHED.at[2]) < 0.4;
    if (c.gap < KEEP && !low) {
      const now = clearance(A.q, held ? heldBy(armPose(A.q, A.out), A.grip!) : null, still);
      // (already nearer than that: it may leave)
      if (c.gap < now.gap - 1e-9 || now.gap >= KEEP) return halt(A, c.what, ev);
    }
  }
  A.q = q;
  return true;
}
function halt(A: ArmState, why: string, ev: ArmEvent[]): false {
  if (A.stop !== why) ev.push(why === "limit" ? "limit" : "stopped");
  A.stop = why;
  A.freed = 0;
  A.v = [0, 0, 0];
  A.w = [0, 0, 0];
  if (A.task) A.task = null;
  return false;
}

/** One step. `dt` [s]. */
export function armStep(A: ArmState, hand: ArmHand, w: ArmWorld, dt: number): ArmEvent[] {
  const ev: ArmEvent[] = [];
  if (dt <= 0) return ev;
  const live = A.power && w.bus;
  if (A.stop && (A.freed += dt) > FREED) A.stop = null;
  // ---- the pedestals, the cradles' latches, the berth's, the snare: each on its motor
  if (live) {
    const [o, c, l, s] = [A.out, A.cradle, A.latch, A.snare];
    const laid = at(A.q, PLACES.cradle);
    if (A.brace && w.bay >= 1 && (A.outWant === 1 || (laid && A.cradle === 0))) A.out = ramp(o, A.outWant, dt / PACE.out);
    if (A.out === 1 && (A.cradleWant === 1 || laid)) A.cradle = ramp(c, A.cradleWant, dt / PACE.cradle);
    const home = loadPlace(A);
    const seated = !!home && len(add(home.at, BERTHED.at, -1)) < 0.03;
    // (they open on what the arm holds, they shut on what sits there)
    if (w.latches !== false && (A.latchWant === 0 ? A.load === "arm" && A.snare === 1 : seated))
      A.latch = ramp(l, A.latchWant, dt / PACE.latch);
    A.snare = ramp(s, A.snareWant, dt / (SNARE.seconds + SNARE.rigid));
    if (o < 1 && A.out === 1) ev.push("out");
    if (o > 0 && A.out === 0) ev.push("in");
    if (c < 1 && A.cradle === 1) ev.push("unlatched");
    if (c > 0 && A.cradle === 0) ev.push("latched");
    if (l > 0 && A.latch === 0) ev.push("unberthed");
    if (l < 1 && A.latch === 1) ev.push("berthed");
    snareStep(A, w, s, ev);
  }
  // ---- the joints
  const free =
    live && !A.brakes && A.out === 1 && A.cradle === 1 && w.bay >= 1 && A.snare === A.snareWant && (A.load !== "arm" || A.latch === 0);
  if (A.task) {
    taskStep(A, w, dt, ev);
    return ev;
  }

  if (!free || (w.gpc === false && A.mode !== "joint")) {
    A.v = [0, 0, 0];
    A.w = [0, 0, 0];
    return ev;
  }
  const share = A.load === "arm" ? PACE.loaded : 1;
  if (A.mode === "joint") {
    const q = [...A.q] as Joints;
    q[A.joint] = q[A.joint]! + hand.joint * ARM.rate[A.joint]! * share * (w.fine ? 0.2 : 1) * dt;
    tryJoints(A, q, w, ev);
    return ev;
  }
  moveEnd(A, hand, w, dt, share, ev);
  return ev;
}

/** The snare shut or open: what it took, what it let go. */
function snareStep(A: ArmState, w: ArmWorld, was: number, ev: ArmEvent[]) {
  const shut = SNARE.seconds / (SNARE.seconds + SNARE.rigid);
  if (was < shut && A.snare >= shut && A.load !== "arm" && A.load !== "none") {
    const p = loadPlace(A, w.free);
    const off = p && pinOff(endOf(A), p);
    if (off && off.across <= SNARE.off && Math.abs(off.along) <= SNARE.deep && off.askew <= SNARE.askew) {
      // (drawn onto its end: straight, the pin home)
      const e = endOf(A);
      A.grip =
        A.load === "berth"
          ? gripOf(e, p!)
          : {
              at: [0, 0, 0.14],
              axes: [
                [1, 0, 0],
                [0, 1, 0],
                [0, 0, 1],
              ],
            };
      // (on its berth it is the arm that gives)
      A.load = "arm";
      ev.push("grappled");
    } else {
      A.snareWant = 0;
      ev.push("missed");
    }
  }
  if (was > 0 && A.snare === 0 && A.load === "arm") {
    A.load = A.latch === 1 ? "berth" : "free";
    A.grip = null;
    ev.push("released");
  }
}

/** Its end by hand: eased, turned about itself, along the ship's axes or its own. */
function moveEnd(A: ArmState, hand: ArmHand, w: ArmWorld, dt: number, share: number, ev: ArmEvent[]) {
  const e = endOf(A);
  const p = A.load === "arm" ? null : loadPlace(A, w.free);
  const close = p && len(add(onPin(p).at, e.at, -1)) < 1;
  const top = (w.fine || close ? HAND.fine : HAND.v) * share;
  // (its own axes, from behind it: its right, its top, the way it points)
  const right: V3 = [
    e.dir[1] * e.up[2] - e.dir[2] * e.up[1],
    e.dir[2] * e.up[0] - e.dir[0] * e.up[2],
    e.dir[0] * e.up[1] - e.dir[1] * e.up[0],
  ];
  const F: M3 =
    A.mode === "end"
      ? [right, e.up, e.dir]
      : [
          [-1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ];
  const mix = (h: V3, k: number): V3 =>
    add(add([F[0][0] * h[0] * k, F[0][1] * h[0] * k, F[0][2] * h[0] * k], F[1], h[1] * k), F[2], h[2] * k);
  const want = mix(hand.move, top),
    turn = mix(hand.turn, HAND.w * share * (w.fine || close ? 0.3 : 1));
  const k = Math.min(1, (dt * HAND.up * 4) / 0.3);
  A.v = add(A.v, add(want, A.v, -1), k);
  A.w = add(A.w, add(turn, A.w, -1), k);
  if (len(A.v) < 1e-4 && len(A.w) < 1e-3) {
    A.v = [0, 0, 0];
    A.w = [0, 0, 0];
    return;
  }
  const rate = len(A.w);
  const axis = rate > 0 ? ([A.w[0] / rate, A.w[1] / rate, A.w[2] / rate] as V3) : ([0, 1, 0] as V3);
  const a = (rate * dt * Math.PI) / 180;
  const to: End = { at: add(e.at, A.v, dt), dir: spin(e.dir, axis, a), up: spin(e.up, axis, a) };
  const q = armReach(to, A.q);
  if (!q) return void halt(A, "reach", ev);
  // (a joint asked faster than it turns — by its singular places —: as fast as it goes)
  const need = Math.max(...q.map((x, i) => Math.abs(x - A.q[i]!) / (ARM.rate[i]! * share * dt)));
  if (need > 40) return void halt(A, "reach", ev);
  if (need > 1) for (let i = 0; i < 6; i++) q[i] = A.q[i]! + (q[i]! - A.q[i]!) / need;
  tryJoints(A, q, w, ev);
}

function taskStep(A: ArmState, w: ArmWorld, dt: number, ev: ArmEvent[]) {
  const T = A.task!;
  const legs = LEGS[T.id];
  const next = () => {
    if (++T.leg >= legs.length) {
      A.task = null;
      ev.push("done");
    }
  };
  const leg = legs[T.leg]!;
  if (!A.power || !w.bus || w.gpc === false || w.bay < 1) return haltArm(A);
  if ("do" in leg) {
    switch (leg.do) {
      case "wake":
        A.brace = true;
        return next();
      case "out":
        A.outWant = 1;
        return A.out === 1 ? next() : undefined;
      case "in":
        A.outWant = 0;
        if (A.out > 0) return;
        A.brakes = true;
        return next();
      case "unlatch":
        A.cradleWant = 1;
        return A.cradle === 1 ? next() : undefined;
      case "latch":
        A.cradleWant = 0;
        return A.cradle === 0 ? next() : undefined;
      case "snare":
        // (shut on nothing: it opens again, the sequence over — asked again here, it closed on nothing and said it was done)
        if (ev.includes("missed")) return haltArm(A);
        A.snareWant = 1;
        return A.snare === 1 ? next() : undefined;
      case "open":
        A.snareWant = 0;
        return A.snare === 0 ? next() : undefined;
      case "free":
        A.latchWant = 0;
        return A.latch === 0 ? next() : undefined;
      case "fix":
        A.latchWant = 1;
        return A.latch === 1 ? next() : undefined;
    }
  }
  if (A.brakes || A.out < 1 || A.cradle < 1) return haltArm(A);
  // (its berth's latches already on it, thrown by hand: it is moved no more — berthing, it is home)
  if (A.load === "arm" && A.latch > 0) return T.id === "berth" ? next() : haltArm(A);
  const load = A.load === "arm" ? PACE.loaded : 1;
  if ("to" in leg || "by" in leg) {
    const q = [...A.q] as Joints;
    const by = "by" in leg ? leg.by(A, w) : null;
    const to = "to" in leg ? leg.to : by && armReach(onPin(by, leg.off), A.q);
    if (!to) return void halt(A, "reach", ev);
    // (Hubble let go moves a little: there within a degree)
    const near = "by" in leg && A.load === "free" && q.every((x, i) => Math.abs(x - to[i]!) < 1);
    const there = armTowards(q, to, load, dt);
    if (tryJoints(A, q, w, ev) && (there || near)) next();
    return;
  }
  // (a straight way of its end, its turn with it: the joints as it needs them)
  const own = "end" in leg;
  const goal = own ? null : leg.line(A, w);
  if (own ? !A.opr : !goal) return haltArm(A);
  const e = endOf(A);
  const off = own ? 0 : leg.off;
  const g = own ? endAt(A.opr!.end) : A.load === "arm" && A.grip ? endHolding(goal!, A.grip) : onPin(goal!, off);
  const d = add(g.at, e.at, -1);
  const far = len(d);
  const { axis, angle } = between(e, g);
  // (Hubble let go moves a little: near enough for the next leg — for the snare, half of what it takes)
  if (!own && A.load === "free" && far < (off ? 0.1 : SNARE.off / 2) && angle < SNARE.askew / 3) return next();
  const share = own ? 0.5 : leg.share;
  const speed = ARM.speed * share * load,
    rate = ARM.turn * share * load;
  // (slowed near its end)
  const v = Math.min(speed, 0.02 + 0.35 * far);
  const time = Math.max(far / v, angle / rate);
  const k = time <= dt || (far < 1e-4 && angle < 1e-3) ? 1 : dt / time;
  const a = (k * angle * Math.PI) / 180;
  const to: End = k === 1 ? g : { at: add(e.at, d, k), dir: spin(e.dir, axis, a), up: spin(e.up, axis, a) };
  const q = armReach(to, A.q);
  if (!q) return void halt(A, "reach", ev);
  const need = Math.max(...q.map((x, i) => Math.abs(x - A.q[i]!) / (ARM.rate[i]! * load * dt)));
  if (need > 1) for (let i = 0; i < 6; i++) q[i] = A.q[i]! + (q[i]! - A.q[i]!) / need;
  if (tryJoints(A, q, w, ev) && k === 1 && need <= 1) next();
}
/** Where the end must be for what it holds to be there. */
export function endHolding(p: Placed, grip: { at: V3; axes: M3 }): End {
  // (the end's axes: the load's turned back by the grip)
  const ax = (i: number): V3 => {
    const c: V3 = [grip.axes[0][i]!, grip.axes[1][i]!, grip.axes[2][i]!];
    return add(add([p.axes[0][0] * c[0], p.axes[0][1] * c[0], p.axes[0][2] * c[0]], p.axes[1], c[1]), p.axes[2], c[2]);
  };
  const [x, y, z] = [ax(0), ax(1), ax(2)];
  const o = add(add(add(p.at, x, -grip.at[0]), y, -grip.at[1]), z, -grip.at[2]);
  return { at: o, dir: [-z[0], -z[1], -z[2]], up: y };
}
/** The turn from an end to another: about what, how much [deg]. */
function between(a: End, b: End): { axis: V3; angle: number } {
  const X = (e: End): V3 => [
    e.dir[1] * e.up[2] - e.dir[2] * e.up[1],
    e.dir[2] * e.up[0] - e.dir[0] * e.up[2],
    e.dir[0] * e.up[1] - e.dir[1] * e.up[0],
  ];
  const A3 = [X(a), a.up, a.dir],
    B3 = [X(b), b.up, b.dir];
  const tr = A3.reduce((s, v, i) => s + dot(v, B3[i]!), 0);
  const angle = Math.acos(Math.min(Math.max((tr - 1) / 2, -1), 1));
  if (angle < 1e-7) return { axis: [0, 1, 0], angle: 0 };
  // (R = Σ bᵢ aᵢᵀ: its skew part)
  const r = (i: number, j: number) => A3.reduce((s, v, k) => s + B3[k]![i]! * v[j]!, 0);
  let axis: V3 = [r(2, 1) - r(1, 2), r(0, 2) - r(2, 0), r(1, 0) - r(0, 1)];
  const l = len(axis);
  if (l < 1e-6) {
    const d = [0, 1, 2].map((i) => Math.max((r(i, i) + 1) / 2, 0));
    const i = d.indexOf(Math.max(...d));
    axis = [0, 1, 2].map((j) => (r(i, j) + r(j, i)) / 4) as V3;
    const m = len(axis) || 1;
    return { axis: axis.map((x) => x / m) as V3, angle: (angle * 180) / Math.PI };
  }
  return { axis: axis.map((x) => x / l) as V3, angle: (angle * 180) / Math.PI };
}

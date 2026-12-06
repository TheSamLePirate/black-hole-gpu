// The CameraController — the player's A320 as a tanker (docs/PLAN-GUERRE-AAA.md, W8: « A320 en ravitailleur (nacelles tuyau-panier) :
// joueur ravitailleur (orbite automatique ou assistée) avec F-35 IA »): two hose-and-drogue pods under its wings (the MRTT's —
// scripts/build-tanker.ts `aar-pod` — set under FlightGear's A320, its own mesh carrying none), their hoses trailed, their lights; the
// racetrack flown by its autopilot (its FCU's heading turned about each leg) or by the pilot; the F-35 wingmen sent to the hoses — each
// to its observation slot then astern of its basket on the formation's law (game/intercept.ts), into the basket and held there for the
// transfer (the contact flown as the player's « auto » flies his: at a walking pace, its line held), back out once full, back in its
// place. The hose's own state is the refuelling's (game/aar.ts: aarStep — the contact, the hose's take-up, the flow, the breakaway).
// (Its methods, out of controls.ts: installed on its prototype — `this` the controller.)
import { AAR, type AarSide, type AarState, aarNew, aarStep, hoseDir, lightsOf, meshToT, podExit, probeTipAt } from "../game/aar";
import { interceptStep } from "../game/intercept";
import type { AiCmd } from "../game/aijet";
import { fleet } from "../fleet";
import { t, tf } from "../i18n";
import type { CameraController } from "../controls";
import type { ShipMeshId } from "../ship";
import type { F35Pose } from "../f35/model";
import type { Vec3 } from "../physics";
import { VESSELS } from "../vessels";
import { earthView } from "./netcraft";
import { nameOf, type Wingman } from "./wingmen";

type Vec = readonly number[];
const add = (a: Vec, b: Vec): number[] => [a[0]! + b[0]!, a[1]! + b[1]!, a[2]! + b[2]!];
const sub = (a: Vec, b: Vec): number[] => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const mul = (a: Vec, k: number): number[] => [a[0]! * k, a[1]! * k, a[2]! * k];
const dot = (a: Vec, b: Vec) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: Vec, b: Vec): number[] => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const unit = (a: Vec): number[] => mul(a, 1 / (Math.hypot(a[0]!, a[1]!, a[2]!) || 1));

/** FlightGear's A320 (the player's mesh) against the traffic's (the MRTT's, whose pods game/aar.ts places) [m, mesh frame: x left, y up,
 *  z nose] — their wings matched at 12 m out: its underside and its chord (measured on both meshes, 1 Dec 2026). */
export const FG_FROM_TRAFFIC = [0, 2.15, 2.8] as const;
/** the hoses trailed (or reeled in) in this long [s] */
const TRAIL_TIME = 8;
/** the receiver's slots' phases: in its observation slot within this [m] that long [s]; astern within this that long */
const OBS = { near: 12, hold: 3 };
const PRE = { near: 6, hold: 2.5 };
/** the contact flown: its closing speed [m/s], the hose pushed in this far [m] once locked; the way back out [m/s] */
const CLOSE = 1.1;
const PUSH = 2.2;
const BACK = 1.5;

type Stage = "free" | "obs" | "pre" | "in" | "out";
interface Hose {
  side: AarSide;
  /** the wingman on it (its number), its refuelling's state, the stage, in it [s], how long near its slot [s] */
  k: number | null;
  s: AarState | null;
  stage: Stage;
  t: number;
  near: number;
  /** the probe's tip flown by the contact (the tanker's frame), the fuel given so far [kg] */
  tip: number[] | null;
  given: number;
}
export interface Tank320 {
  /** the hoses out 0…1 (trailing, reeling in), asked out or in */
  out: number;
  trail: boolean;
  hoses: Record<AarSide, Hose>;
  /** the racetrack flown by the autopilot: its first leg's heading [rad], the leg's start [s of the tanker's clock], the leg flown */
  orbit: { hdg: number; at: number; leg: 0 | 1 } | null;
  /** its clock [s]; the fuel given in all [kg]; the receivers' frames stepped and their time [s] (the tests' check) */
  t: number;
  given: number;
  flown?: { n: number; dt: number };
}

declare module "../controls" {
  interface CameraController {
    tank320?: Tank320 | null;
    tankerTrail: typeof tankerTrail;
    tankerRefuel: typeof tankerRefuel;
    tankerFrame: typeof tankerFrame;
    tank320Step: typeof tank320Step;
    tank320Cmd: typeof tank320Cmd;
    tank320Fly: typeof tank320Fly;
    tank320Ships: typeof tank320Ships;
    tank320Info: typeof tank320Info;
  }
}

const newHose = (side: AarSide): Hose => ({ side, k: null, s: null, stage: "free", t: 0, near: 0, tip: null, given: 0 });

/**
 * The hoses trailed (`on`, else toggled) from the A320 in flight — its pods shown under its wings from then on —, the racetrack flown by
 * its autopilot when `orbit` (its legs `leg` seconds long, the heading turned 180° at each end; its height and speed held: 6 100 m,
 * 140 m/s unless given). Reeled in: the receivers sent back to their places. What to say.
 */
function tankerTrail(this: CameraController, o: { on?: boolean; orbit?: boolean; alt?: number; spd?: number } = {}): string {
  if (fleet.active !== "a320") return t("Tanker: the A320's");
  if (!this.airFlight.inAir) return t("Tanker: in the air");
  const T = (this.tank320 ??= {
    out: 0,
    trail: false,
    hoses: { left: newHose("left"), right: newHose("right") },
    orbit: null,
    t: 0,
    given: 0,
  });
  const on = o.on ?? !T.trail;
  T.trail = on;
  if (!on) {
    for (const h of Object.values(T.hoses)) release(this, h);
    T.orbit = null;
    return t("Tanker: hoses reeled in");
  }
  if (o.orbit) {
    const f = this.jetFigures();
    const hdg = f && Number.isFinite(f.hdg) ? f.hdg : 0;
    T.orbit = { hdg, at: T.t, leg: 0 };
    this.apSet({ ap: true, athr: true, hdg, alt: o.alt ?? 6100, spd: o.spd ?? 140 });
  }
  this.onRadio?.(t("Tanker: hoses trailing — receivers cleared to the observation position"));
  return o.orbit ? t("Tanker: hoses trailing, the racetrack on the autopilot") : t("Tanker: hoses trailing");
}

/** A hose let go: its receiver back in its place. */
function release(c: CameraController, h: Hose) {
  const w = h.k !== null ? c.wing?.list.find((x) => x.k === h.k) : undefined;
  if (w && w.mode === "refuel") {
    w.mode = "form";
    w.phase = "join";
    w.now = null;
  }
  Object.assign(h, newHose(h.side));
}

/**
 * The F-35 wingmen sent to the hoses (`k`: that one; else each free one, Two on the right hose, Three on the left — their trailed
 * first if not). What to say.
 */
function tankerRefuel(this: CameraController, k?: number): string {
  if (fleet.active !== "a320") return t("Tanker: the A320's");
  // MAN-2: A320 MRTT tanker refuelling clears any active ILS approach
  if (this.ilsRun) this.ilsOff();
  const T = this.tank320;
  if (!T?.trail) this.tankerTrail({ on: true });
  const H = this.tank320;
  if (!H) return t("Tanker: in the air");
  const list = (this.wing?.list ?? []).filter((w) => w.alive && w.jet.prof.id === "f35" && !w.jet.gnd && (k === undefined || w.k === k));
  const sent: string[] = [];
  for (const w of list) {
    if (Object.values(H.hoses).some((h) => h.k === w.k)) continue;
    const h = H.hoses.right.k === null ? H.hoses.right : H.hoses.left.k === null ? H.hoses.left : null;
    if (!h) break;
    const cap = (VESSELS.f35 as unknown as { fuelKg: number }).fuelKg;
    Object.assign(h, newHose(h.side), { k: w.k, stage: "obs" as Stage, s: aarNew(h.side, Math.max(cap - w.jet.fuel, 300)) });
    w.mode = "refuel";
    w.phase = "join";
    w.now = null;
    sent.push(tf("{0} to the {1}", nameOf(w.k), h.side === "left" ? t("left hose") : t("right hose")));
  }
  if (!sent.length) return t("Tanker: no F-35 wingman free for the hoses");
  this.onRadio?.(sent.join(", "));
  return tf("Tanker: {0}", sent.join(", "));
}

/** The tanker's frame now (its hoses' — game/aar.ts's, the traffic mesh's —, its origin moved onto FlightGear's mesh): place [m,
 *  body-fixed], right, forward, up, velocity. Null: no A320 flown. */
function tankerFrame(this: CameraController): { p: number[]; r: number[]; f: number[]; u: number[]; v: number[] } | null {
  if (fleet.active !== "a320") return null;
  const o = this.netOwn();
  if (!o) return null;
  const f = unit(o.fwd),
    u = unit(o.up);
  const r = unit(cross(f, u));
  // (the traffic mesh's origin in FlightGear's: at FG_FROM_TRAFFIC — 2.8 m ahead, 2.15 m up; first set the other way, the pods hung
  // 5.6 m behind and 4.3 m under the wing)
  const d = meshToT([FG_FROM_TRAFFIC[0], FG_FROM_TRAFFIC[1], FG_FROM_TRAFFIC[2]]);
  const p = add(o.p, add(add(mul(r, d[0]!), mul(f, d[1]!)), mul(u, d[2]!)));
  return { p, r, f, u, v: [...o.v] };
}
type TF = NonNullable<ReturnType<CameraController["tankerFrame"]>>;
const tToW = (T: TF, x: Vec) => add(T.p, add(add(mul(T.r, x[0]!), mul(T.f, x[1]!)), mul(T.u, x[2]!)));
const wToT = (T: TF, w: Vec) => {
  const d = sub(w, T.p);
  return [dot(d, T.r), dot(d, T.f), dot(d, T.u)];
};
/** the F-35's probe tip from its origin, in the tanker's frame (its axes the tanker's — flying with it) */
const TIP = meshToT(probeTipAt(1) as [number, number, number]);

/** A frame of the tanker: its clock, the hoses out or in, the racetrack's legs. */
function tank320Step(this: CameraController, dt: number) {
  const T = this.tank320;
  if (!T) return;
  if (fleet.active !== "a320") {
    for (const h of Object.values(T.hoses)) release(this, h);
    this.tank320 = null;
    return;
  }
  T.t += dt;
  T.out = Math.min(Math.max(T.out + (T.trail ? dt : -dt) / TRAIL_TIME, 0), 1);
  // (the racetrack: each leg 150 s, then the heading turned about — its autopilot's turn, 25° of bank)
  const O = T.orbit;
  if (O && T.t - O.at > 150) {
    O.at = T.t;
    O.leg = O.leg === 0 ? 1 : 0;
    this.apSet({ hdg: O.leg === 0 ? O.hdg : (O.hdg + Math.PI) % (2 * Math.PI) });
  }
  // (a receiver gone — shot down, landed, taken over —: its hose free)
  for (const h of Object.values(T.hoses))
    if (h.k !== null && !this.wing?.list.some((w) => w.k === h.k && w.alive && w.mode === "refuel")) Object.assign(h, newHose(h.side));
}

/** Where a receiver's origin goes to put its probe's tip at `tip` (the tanker's frame), as the formation's slot about the leader (right,
 *  back, up from the A320's own origin — the leader's). */
function slotFor(tip: Vec): { right: number; back: number; up: number } {
  const o = sub(tip, TIP);
  const d = meshToT([FG_FROM_TRAFFIC[0], FG_FROM_TRAFFIC[1], FG_FROM_TRAFFIC[2]]);
  return { right: o[0]! + d[0]!, back: -(o[1]! + d[1]!), up: o[2]! + d[2]! };
}

/**
 * A receiver's command this frame (wingmen.ts, its mode « refuel »): to its observation slot, then astern of its basket, on the
 * formation's law; null while the contact is flown (tank320Fly places it).
 */
function tank320Cmd(this: CameraController, w: Wingman, L: Parameters<typeof interceptStep>[3], alt: number, dt: number): AiCmd | null {
  const T = this.tank320;
  const h = T ? Object.values(T.hoses).find((x) => x.k === w.k) : undefined;
  const F = this.tankerFrame();
  if (!T || !h || !h.s || !F) {
    w.mode = "form";
    return null;
  }
  h.t += dt;
  if (h.stage === "in" || h.stage === "out") return null;
  const J = w.jet;
  const sideX = h.side === "left" ? -1 : 1;
  const basket = h.s.basket;
  // (observation: off its hose's outside, 45 m back, 8 m down; astern: the probe 5 m behind the basket, on its line)
  const tip = h.stage === "obs" ? add(basket, [sideX * 6, -20, -6]) : add(basket, mul(hoseDir(), AAR.astern));
  const slot = slotFor(tip);
  const r = interceptStep({ p: J.p, v: J.v, fwd: J.axes().fwd }, J.V, alt, L, w.phase, slot, w.mem, dt, true);
  w.phase = r.phase === "shadow" ? "join" : r.phase;
  w.dist = r.dist;
  const err = Math.hypot(...sub(wToT(F, J.p), sub(tip, TIP)));
  const lim = h.stage === "obs" ? OBS : PRE;
  h.near = err < lim.near ? h.near + dt : 0;
  if (h.near > lim.hold && T.out >= 1) {
    h.near = 0;
    h.t = 0;
    if (h.stage === "obs") {
      h.stage = "pre";
      this.onRadio?.(tf("{0}, astern the {1} hose", nameOf(w.k), h.side === "left" ? t("left") : t("right")));
    } else {
      h.stage = "in";
      h.tip = sub(wToT(F, J.p), mul(TIP, -1));
      this.onRadio?.(tf("{0}, cleared contact", nameOf(w.k)));
    }
  }
  return { bank: r.bank, gamma: r.gamma, spd: r.spd, ab: r.acc > 1.2 ? true : undefined };
}

/**
 * A frame of the receivers on the hoses, after the wingmen's step: the hose's state stepped with each probe's tip (aarStep); in the
 * contact, the receiver placed where its tip is flown — up its basket's line at a walking pace, the hose pushed in, held while the fuel
 * flows, back out once full —; the fuel moved from the A320's tanks to the receiver's.
 */
function tank320Fly(this: CameraController, dt: number) {
  const T = this.tank320;
  const F = this.tankerFrame();
  if (!T || !F || !(dt > 0)) return;
  T.flown = { n: (T.flown?.n ?? 0) + 1, dt: (T.flown?.dt ?? 0) + dt };
  for (const h of Object.values(T.hoses)) {
    const w = h.k !== null ? this.wing?.list.find((x) => x.k === h.k && x.alive) : undefined;
    if (!h.s || !w) continue;
    const J = w.jet;
    const was = h.s.given;
    // (the tip: the receiver's own while it flies to its slots; flown along the basket's line in the contact)
    // (the contact's tip from where the receiver is, if not set yet; a miss — the probe through the basket's plane off its axis while
    // still flying to its slot — changes no stage: before 1 Dec 2026 it set « in » with no tip, the flight's step threw each frame)
    if ((h.stage === "in" || h.stage === "out") && !h.tip) h.tip = add(wToT(F, J.p), TIP);
    if (h.stage === "in" || h.stage === "out") {
      const tip = h.tip!;
      const a = mul(hoseDir(), -1);
      // (in: held astern until cleared — the hose's own rule, game/aar.ts —, then up its line at a walking pace through the basket's
      // throat — aimed 1.5 m past it: aimed at it, the pace eased to nothing short of it and the contact never made —, the hose pushed
      // in once locked; out: back down the line)
      const locked = h.s.phase === "contact";
      const target =
        h.stage === "in"
          ? locked
            ? add(h.s.ref, mul(a, PUSH))
            : h.s.cleared
              ? add(h.s.basket, mul(a, 1.5))
              : add(h.s.basket, mul(hoseDir(), AAR.astern))
          : add(h.s.basket, mul(hoseDir(), 12));
      const d = sub(target, tip);
      const along = dot(d, a);
      const lat = sub(d, mul(a, along));
      const vAlong =
        h.stage === "out" ? -BACK : h.s.cleared && !locked ? (along > 0 ? CLOSE : 0) : Math.min(CLOSE, Math.max(-CLOSE, along * 0.8));
      h.tip = add(tip, add(mul(a, vAlong * dt), mul(lat, Math.min(1, 1.2 * dt))));
      const W = tToW(F, sub(h.tip, TIP));
      J.p = W;
      const aW = add(add(mul(F.r, a[0]!), mul(F.f, a[1]!)), mul(F.u, a[2]!));
      J.v = add(F.v, mul(aW, vAlong));
      J.phi = 0;
    }
    const ev = aarStep(h.s, (h.stage === "in" || h.stage === "out" ? h.tip! : add(wToT(F, J.p), TIP)) as [number, number, number], T.t, dt);
    const dg = h.s.given - was;
    if (dg > 0) {
      J.fuel += dg;
      h.given += dg;
      T.given += dg;
      fleet.fuel.a320 = Math.max(0, (fleet.fuel.a320 ?? 0) - dg);
    }
    for (const e of ev) {
      if (e === "contact") this.onRadio?.(tf("{0}, contact", nameOf(w.k)));
      else if (e === "flow") this.onRadio?.(tf("{0}, fuel flowing", nameOf(w.k)));
      else if (e === "full") {
        this.onRadio?.(tf("{0}, complete — {1} t", nameOf(w.k), (h.given / 1000).toFixed(1)));
        h.stage = "out";
      }
    }
    // (out and clear of its basket — 10 m behind it —: back in its place, the hose free)
    if (h.stage === "out" && h.tip && dot(sub(h.tip, h.s.basket), hoseDir()) > 10) {
      this.onRadio?.(tf("{0}, clear of the hose", nameOf(w.k)));
      release(this, h);
    }
  }
}

/** The tanker's state as the screens and the tests read it: the hoses out, each hose's receiver, stage, lights, fuel given. */
function tank320Info(this: CameraController) {
  const T = this.tank320;
  if (!T) return null;
  return {
    out: T.out,
    orbit: !!T.orbit,
    given: T.given,
    flown: T.flown ?? null,
    hoses: Object.values(T.hoses).map((h) => ({
      side: h.side,
      k: h.k,
      stage: h.stage,
      phase: h.s?.phase ?? null,
      lights: T.out < 1 ? ("off" as const) : h.s ? lightsOf(h.s) : ("amber" as const),
      given: h.given,
      // (the probe's tip from its basket, along its line and across [m]; the hose pushed in [m])
      along: h.s ? -dot(sub(h.s.basket, h.s.tip), hoseDir()) : null,
      takeup: h.s?.takeup ?? null,
    })),
  };
}

/** The tanker's pods, hoses, baskets and lights for the renderer, placed about the eye that draws them (the pilot's, a spectator's). */
function tank320Ships(
  this: CameraController,
  view: CameraController = this,
): { id: ShipMeshId; rel: Vec3; axes: [Vec3, Vec3, Vec3]; jet: F35Pose; hidden: boolean }[] {
  const T = this.tank320;
  const F = this.tankerFrame();
  const E = F && T ? earthView(view) : null;
  if (!T || !F || !E) return [];
  const pose = { gear: 0, canopy: 0 } as F35Pose;
  const cam = (b: Vec): Vec3 => E.toCam(E.toHome(b as Vec3));
  const pos = (w: Vec): Vec3 => cam(sub(w, E.p0));
  const dir = (v: Vec): Vec3 => {
    const c = cam(v);
    const l = Math.hypot(...c) || 1;
    return [c[0] / l, c[1] / l, c[2] / l];
  };
  const left = mul(F.r, -1);
  const out: { id: ShipMeshId; rel: Vec3; axes: [Vec3, Vec3, Vec3]; jet: F35Pose; hidden: boolean }[] = [];
  for (const side of ["left", "right"] as AarSide[]) {
    const P = AAR.pod;
    const c = tToW(F, meshToT([(side === "left" ? 1 : -1) * P.x, P.y, P.z]));
    out.push({ id: "aar-pod", rel: pos(c), axes: [dir(left), dir(F.u), dir(F.f)], jet: pose, hidden: false });
    if (T.out < 0.999) continue;
    const h = T.hoses[side];
    const exit = tToW(F, podExit(side));
    const b = tToW(F, h.s ? h.s.basket : add(podExit(side), mul(hoseDir(), AAR.hose + AAR.throat)));
    const z = unit(sub(exit, b));
    const y = unit(sub(F.u, mul(z, dot(F.u, z))));
    const x = cross(y, z);
    const root = add(b, mul(z, AAR.hose + AAR.throat));
    out.push({ id: "drogue", rel: pos(root), axes: [dir(x), dir(y), dir(z)], jet: pose, hidden: false });
    const L = h.s ? lightsOf(h.s) : "amber";
    if (L !== "off")
      out.push({ id: `lamp-${L}` as ShipMeshId, rel: pos(exit), axes: [dir(left), dir(F.u), dir(F.f)], jet: pose, hidden: false });
  }
  return out;
}

export function installA320Tanker(C: { prototype: CameraController }) {
  Object.assign(C.prototype, { tankerTrail, tankerRefuel, tankerFrame, tank320Step, tank320Cmd, tank320Fly, tank320Ships, tank320Info });
}

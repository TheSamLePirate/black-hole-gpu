// The airport's director (docs/PLAN-AEROPORT-AAA.md V1, V7): each airliner landing on a runway or taking off from it filmed
// as a broadcast would — from the tower with a long lens, from under the approach where it passes overhead (a spotter at the
// threshold), from the runway's side at the touchdown zone, behind it, aboard it, a drone's slow crane about it; a take-off
// from the runway's side where it rotates and from under its climb-out past the far end —, and the "Auto" director cutting
// between them by its phase (an arrival's far final, final, short final, touchdown, rollout; a departure's line-up, roll,
// rotation, climb-out, climb), each shot held three seconds at least. The ground cameras all on one side of the runway (the 180° rule); the lens on a spring
// framing the aircraft, the aim a camera operator's (a fifth of a second behind), the hand-held ones' tremor.
// Pure: the runway's way and the aircraft (metres fixed to the Earth) in, the eye, the aim, the up and the field out.

import { Impulses } from "./follow";
import { add3, cross3, damp, dot3, fbm, len3, scale3, Spring3, sub3, unit3, type V3 } from "./rig";

export type AirportShot =
  | "tower"
  | "threshold"
  | "touchdown"
  | "rotation"
  | "climbout"
  | "lineup"
  | "wing"
  | "chase"
  | "cockpit"
  | "drone"
  | "headon"
  | "wheels"
  | "camcar"
  | "establishing"
  | "panorama"
  | "stack"
  | "apron"
  | "holdshort";
export const AIRPORT_SHOTS: AirportShot[] = [
  "tower",
  "threshold",
  "touchdown",
  "rotation",
  "climbout",
  "lineup",
  "wing",
  "chase",
  "cockpit",
  "drone",
  // (R5, 2 Dec 2026: the final head-on in a long lens from beyond the runway's end, the main gear at the contact, the camera car alongside
  // the roll, the airport wide from high)
  "headon",
  "wheels",
  "camcar",
  "establishing",
  // (Sam, 2 Dec 2026: « des vues générales de l'aéroport, avec visée sur plusieurs avions dans l'image ; des plans super cinématiques de la
  // vie de l'aéroport »: from high over the airport the one filmed and those about it; the stack of two finals in one long lens; a taxi
  // across the apron, the parked ones behind; one holding short in the foreground, the landing beyond)
  "panorama",
  "stack",
  "apron",
  "holdshort",
];

/** The other aircraft about the airport (the view's — the queue's and those moving near), for the shots framing several. */
export interface CrowdMember {
  id: string;
  p: V3;
  v: V3;
  len: number;
  gnd: boolean;
}
/** the directors: Cinema (the shots drawn from each phase's repertoire, held 6–12 s each — V9), Auto (one shot by phase — V1), or
 *  one shot held */
export type AirportMode = "cinema" | "auto" | AirportShot;
export const AIRPORT_MODES: AirportMode[] = ["cinema", "auto", ...AIRPORT_SHOTS];

/** A phase's repertoire for the Cinema director: the shots it draws from, how long each is held [s] (from, to). */
interface Repertoire {
  shots: AirportShot[];
  hold: [number, number];
}

/**
 * Cinema's repertoire by the phase (V9): far out a slow alternation — the tower's long lens, beside it, behind it, aboard, the drone
 * —; on final behind it, beside it, the tower; the short final always under it at the threshold, the touchdown always from the
 * runway's side — the moments not to miss —; the rollout behind it or from the tower. A departure: lined up from behind it at the
 * runway's start, the tower, aboard; its roll from the runway's side where it rotates; airborne under its climb-out, then behind it,
 * beside it, the drone. One chosen (in no movement): behind it, beside it, the drone.
 */
export function repertoire(L: Lander): Repertoire {
  if (L.free) return { shots: ["apron", "chase", "panorama", "drone"], hold: [10, 14] };
  if (L.dep) {
    if (!L.gnd && L.over > DIRECTOR.climbedHeight) return { shots: ["chase", "wing", "drone"], hold: [10, 14] };
    if (!L.gnd && L.over > DIRECTOR.airborneHeight) return { shots: ["climbout"], hold: [30, 30] };
    if (L.gnd && len3(L.v) < 8) return { shots: ["lineup", "panorama"], hold: [10, 16] };
    if (L.gnd && L.eta > DIRECTOR.roll) return { shots: ["chase", "wing", "camcar"], hold: [9, 12] };
    if (L.eta > -DIRECTOR.airborne) return { shots: ["rotation"], hold: [30, 30] };
    if (L.eta > -DIRECTOR.climbed) return { shots: ["climbout"], hold: [30, 30] };
    return { shots: ["chase", "wing", "drone"], hold: [7, 10] };
  }
  if (L.gnd)
    return L.eta > -DIRECTOR.after
      ? { shots: ["touchdown"], hold: [30, 30] }
      : L.eta > -DIRECTOR.after - 25
        ? { shots: ["camcar", "chase", "tower"], hold: [7, 9] }
        : { shots: ["apron", "panorama", "chase"], hold: [8, 12] };
  if (L.eta > DIRECTOR.far + 50) return { shots: ["establishing", "panorama", "stack", "tower", "drone"], hold: [9, 13] };
  if (L.eta > DIRECTOR.far + 20) return { shots: ["headon", "stack", "holdshort", "tower", "chase", "drone"], hold: [9, 13] };
  if (L.eta > DIRECTOR.final) return { shots: ["headon", "chase", "wing", "tower"], hold: [6, 9] };
  if (L.eta > DIRECTOR.short) return { shots: ["threshold"], hold: [30, 30] };
  // (the contact itself: the main gear close, or the runway's side — by turns from one movement to the next)
  return { shots: ["touchdown", "wheels"], hold: [30, 30] };
}

/** A small deterministic random [0, 1) of a string and a number (the same choices on every run of the same moment). */
function rand(id: string, n: number): number {
  let h = 2166136261 ^ n;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** A runway as landed on: its threshold [m, fixed to the Earth], its direction, its right, the local up, its length. */
export interface RunwayWay {
  o: V3;
  d: V3;
  r: V3;
  up: V3;
  len: number;
  /** its name (27R), its airfield's code */
  name: string;
}

/** The aircraft filmed: its place, velocity, axes (nose, up, right — unit), size [m], on the ground, its height over its
 *  wheels' rest [m], the seconds to its touchdown (< 0: since it) — a departure's (`dep`) to its lift-off. */
export interface Lander {
  p: V3;
  v: V3;
  fwd: V3;
  up: V3;
  right: V3;
  len: number;
  gnd: boolean;
  over: number;
  eta: number;
  /** a departure: `eta` the seconds to its lift-off */
  dep?: boolean;
  /** followed freely (one chosen, in no movement): behind it and about it, by turns */
  free?: boolean;
}

/** A frame's shot: the eye and the aim [m, fixed to the Earth], the up, the vertical field [deg], a cut this frame,
 *  the shot. */
export interface AirportView {
  eye: V3;
  aim: V3;
  up: V3;
  fov: number;
  cut: boolean;
  shot: AirportShot;
  /** the eye's velocity over the ground [m/s] (fixed: 0; aboard, behind it: the aircraft's) */
  vel: V3;
}

/** Where on the runway [m]: along it from its threshold, across it (+ its right), over the ground. */
export type Place = (a: number, c: number, h: number) => V3;

export const DIRECTOR = {
  /** a shot held this long at least [s] (Auto) */
  hold: 3,
  /** Auto's phases by the seconds to touchdown: the tower beyond, the chase down to, the threshold down to, the
   *  touchdown zone until this long after the mains touch [s] */
  far: 40,
  final: 18,
  short: 6,
  after: 8,
  /** the ground cameras: the tower's place (along, across [m], height), the spotter's under the approach, the
   *  touchdown zone's */
  // (the spotters on a bank or a fence's step — 3 to 4 m —: at 1.7 m in the grass the near tufts and far ridges filled the frame,
  // PLAN-AEROPORT-AAA R3)
  tower: [0.45, 520, 42] as const,
  threshold: [-380, 55, 3.5] as const,
  touchdown: [650, 115, 4] as const,
  /** Rotation camera across the predicted lift-off point [m], height [m]; climb-out beyond the runway. */
  rotation: [120, 3] as const,
  climbout: [700, 70, 3.5] as const,
  /** a departure's Auto by the seconds to its lift-off: the tower before, the rotation's side down to, under the climb-out
   *  until this long after it, then behind it */
  roll: 14,
  airborne: 4,
  climbed: 26,
  /** Observed height also advances the shot when a delayed report skips over rotation [m AGL]. */
  airborneHeight: 30,
  climbedHeight: 300,
  /** a departure lined up seen from behind it, low at the runway's start (along [m] before it, across, height); beside it in
   *  formation (out of the wing by its lengths, up, ahead) */
  lineup: [-160, 14, 3] as const,
  /** (R5) head-on: past the far end [m], off the axis, height; the main gear: along (the touchdown zone, a little past the aim), across,
   *  height; the airport wide: across from the runway's middle [m], height [m]; the camera car: across [m], height, its lag behind [m] */
  headon: [600, 45, 6] as const,
  wheels: [480, 60, 1.2] as const,
  establishing: [1800, 260] as const,
  camcar: [85, 2.5, 15] as const,
  /** (the several-aircraft shots) the panorama: across from the runway's middle [m], height (a terminal's roof); the stack: past the far
   *  end [m], off the axis, height; the apron's dolly: beside the taxiing one [m], height, behind it [m]; holding short: behind the one
   *  holding [m], height */
  panorama: [900, 75] as const,
  stack: [900, 30, 8] as const,
  apron: [110, 14, 60] as const,
  holdshort: [45, 2.2] as const,
  /** at most this many framed together, those within this of the one filmed [m] */
  crowdMax: 5,
  crowdNear: 4000,
  wing: [1.7, 0.12, 0.25] as const,
  /** the aircraft's share of the frame's height … width (the lens framing it), the operator's lag [s], the lens's [s] */
  frame: 0.42,
  lag: 0.18,
  lens: 0.7,
} as const;

const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
const DEG = 180 / Math.PI;

/** The field [deg] that frames something this long [m] at this distance [m] to this share of it, within limits. */
export function framing(size: number, dist: number, share: number, lo: number, hi: number): number {
  return clamp(2 * Math.atan(size / share / 2 / Math.max(dist, 1)) * DEG, lo, hi);
}

/** Several aircraft framed from `eye`: the one filmed (its centre `main`) and those of `others` that fit with it — the nearest to its
 *  direction first, each kept while the whole stays within a 70° field —; the aim their directions' mean (the one filmed counted twice),
 *  the field the widest of their angles from it doubled with a margin, from 8° to 70° (their sizes counted). `kept`: those framed. */
export function framedTogether(
  eye: V3,
  main: V3,
  mainLen: number,
  others: readonly { p: V3; len: number }[],
): { aim: V3; fov: number; kept: number } {
  const toMain = unit3(sub3(main, eye));
  const fit = (pts: { p: V3; len: number; w: number }[]) => {
    let sum: V3 = [0, 0, 0];
    for (const q of pts) sum = add3(sum, unit3(sub3(q.p, eye)), q.w);
    const dir = unit3(sum);
    let half = 0;
    for (const q of pts) {
      const d = len3(sub3(q.p, eye));
      half = Math.max(half, Math.acos(Math.min(1, dot3(unit3(sub3(q.p, eye)), dir))) + Math.atan(q.len / 2 / Math.max(d, 1)));
    }
    return { dir, fov: 2 * half * DEG * 1.25 };
  };
  let pts = [{ p: main, len: mainLen, w: 2 }];
  let best = fit(pts);
  const byAngle = [...others].sort((x, y) => dot3(unit3(sub3(y.p, eye)), toMain) - dot3(unit3(sub3(x.p, eye)), toMain));
  for (const o of byAngle) {
    const next = [...pts, { p: o.p, len: o.len, w: 1 }];
    const f = fit(next);
    if (f.fov > 70) continue;
    pts = next;
    best = f;
  }
  const dist = len3(sub3(main, eye));
  return { aim: add3(eye, best.dir, dist), fov: clamp(best.fov, 8, 70), kept: pts.length - 1 };
}

/** Auto's shot for the aircraft's phase (the seconds to its touchdown — a departure's to its lift-off —, on the ground). */
export function autoShot(L: Lander, t = 0): AirportShot {
  // (one chosen, in no movement: behind it, then the drone about it, by turns of 12 s)
  if (L.free) return Math.floor(t / 12) % 2 ? "drone" : "chase";
  if (L.dep) {
    if (!L.gnd && L.over > DIRECTOR.climbedHeight) return "chase";
    if (!L.gnd && L.over > DIRECTOR.airborneHeight) return "climbout";
    if (L.gnd && len3(L.v) < 8) return "lineup";
    if (L.gnd && L.eta > DIRECTOR.roll) return "chase";
    if (L.eta > -DIRECTOR.airborne) return "rotation";
    if (L.eta > -DIRECTOR.climbed) return "climbout";
    return "chase";
  }
  if (L.gnd) return L.eta > -DIRECTOR.after ? "touchdown" : "chase";
  if (L.eta > DIRECTOR.far) return "tower";
  if (L.eta > DIRECTOR.final) return "chase";
  if (L.eta > DIRECTOR.short) return "threshold";
  return "touchdown";
}

/** The ground cameras (set down beside the runway — their place tried for a clear view before a cut, R3). */
const GROUND: AirportShot[] = [
  "tower",
  "threshold",
  "touchdown",
  "rotation",
  "climbout",
  "lineup",
  "headon",
  "wheels",
  "establishing",
  "panorama",
  "stack",
];
/** The shifts along the runway [m] a ground camera's place is tried at, in turn (its own first) — a hangar, a ridge in the way. */
const SHIFTS = [0, 140, -140, 280, -280];

export class AirportDirector {
  mode: AirportMode = "auto";
  /** (R3) the ground camera's place shifted along the runway [m] — chosen at the cut for a clear view; the tries after a masking */
  private shift = 0;
  private tries = 0;
  /** a ground camera moved to its next place (masked): this frame a cut, its place kept */
  private moved = false;
  /** (R4) the touchdown's jolt felt by the camera (cine/follow.ts's impulses — the general director's): the subject's wheels down */
  private readonly jolts = new Impulses();
  private wasGnd: boolean | null = null;
  shot: AirportShot = "tower";
  /** the ground cameras' side of the runway: +1 its right, −1 its left */
  side = 1;
  private since = 1e9;
  private t = 0;
  private avoidUntil = 0;
  private alternate: AirportShot = "drone";
  /** Hold an alternate automatic view briefly after the subject is occluded. Manual shots stay manual. */
  avoidObstruction() {
    // (a ground camera masked — a building the relief's test does not know —: its next place along the runway first, three at most)
    if (GROUND.includes(this.shot) && this.tries < SHIFTS.length - 1) {
      this.tries++;
      this.shift = SHIFTS[this.tries]!;
      this.moved = true;
      return;
    }
    if (this.mode !== "auto" && this.mode !== "cinema") return;
    // (just changed for a masking: held 4 s first — an aircraft inside a cloud is masked from every place: before 2 Dec 2026 the 0.8 s
    // reaction cut drone ↔ chase every second, 18 s long on a climb into the overcast)
    if (this.t < this.avoidUntil - 2) return;
    // (the next of the moving views in turn, never straight back to the one just left)
    const ring: AirportShot[] = ["drone", "chase", "wing", "tower"];
    this.alternate =
      ring[
        (ring.indexOf(this.alternate) + 1 + (ring[(ring.indexOf(this.alternate) + 1) % ring.length] === this.shot ? 1 : 0)) % ring.length
      ]!;
    this.avoidUntil = this.t + 6;
    this.since = 1e9;
  }
  private fov = 30;
  private aim = new Spring3();
  private chase = new Spring3();
  private subject = "";
  /** Cinema's: the phase's repertoire now (its key), the hold drawn for the shot, the shots drawn so far */
  private rep = "";
  private holdFor = 0;
  private drawn = 0;
  private rotationAlong = 1500;

  /** A ground camera's place for the shot now — along, across [m] and its height, shifted along the runway by `shift` (R3). */
  private groundEye(W: RunwayWay, place: Place): V3 {
    const D = DIRECTOR,
      s = this.side,
      k = this.shift;
    switch (this.shot) {
      case "threshold":
        return place(D.threshold[0] + k, s * D.threshold[1], D.threshold[2]);
      case "touchdown":
        return place(D.touchdown[0] + k, s * D.touchdown[1], D.touchdown[2]);
      case "rotation":
        return place(this.rotationAlong + k, s * D.rotation[0], D.rotation[1]);
      case "climbout":
        return place(W.len + D.climbout[0] + k, s * D.climbout[1], D.climbout[2]);
      case "lineup":
        return place(D.lineup[0] + k * 0.25, s * D.lineup[1], D.lineup[2]);
      case "headon":
        // (beyond the far end, just off the extended centreline — the approach coming at the lens, the runway's lights between)
        return place(W.len + D.headon[0] + k, s * D.headon[1], D.headon[2]);
      case "wheels":
        return place(D.wheels[0] + k * 0.5, s * D.wheels[1], D.wheels[2]);
      case "establishing":
        return place(W.len * 0.5 + k, s * D.establishing[0], D.establishing[1]);
      case "panorama":
        return place(W.len * 0.5 + k, s * D.panorama[0], D.panorama[1]);
      case "stack":
        return place(W.len + D.stack[0] + k, s * D.stack[1], D.stack[2]);
      default:
        return place(W.len * D.tower[0] + k, s * D.tower[1], D.tower[2]);
    }
  }

  /** A new aircraft: the next shot a cut. */
  follow(id: string) {
    if (id !== this.subject) {
      this.subject = id;
      this.wasGnd = null;
      this.since = 1e9;
      this.aim.reset();
      this.chase.reset();
      this.rep = "";
      this.avoidUntil = 0;
    }
  }

  /**
   * A frame: `dt` [s], the runway's way, `place` its ground's points, the aircraft (null: none to film — the tower's
   * view down the approach, waiting).
   */
  step(
    dt: number,
    W: RunwayWay,
    place: Place,
    L: Lander | null,
    clear?: (eye: V3, at: V3) => boolean,
    crowd: readonly CrowdMember[] = [],
  ): AirportView {
    this.t += dt;
    this.since += dt;
    // (R4: the wheels on the runway — an arrival's touchdown —: a jolt, stronger aboard and beside it than from the tower)
    if (L && this.wasGnd === false && L.gnd && !L.dep) {
      const k = { cockpit: 0.9, chase: 0.35, wing: 0.35, touchdown: 0.3, drone: 0.15 }[this.shot as string] ?? 0.08;
      this.jolts.add(k, this.t, 0.5, 8);
    }
    this.wasGnd = L ? L.gnd : null;
    const D = DIRECTOR;
    let want: AirportShot = !L ? "tower" : this.mode === "auto" ? autoShot(L, this.t) : this.mode === "cinema" ? this.shot : this.mode;
    if (L && this.mode === "cinema") {
      // (Cinema: a new phase — its repertoire —, or the shot held its time: another of the repertoire, never the same twice running)
      const R = repertoire(L);
      const key = R.shots.join(",");
      if (key !== this.rep || this.since >= this.holdFor || !R.shots.includes(this.shot)) {
        const fresh = key !== this.rep || !R.shots.includes(this.shot);
        if (fresh || this.since >= this.holdFor) {
          const pool = R.shots.length > 1 ? R.shots.filter((x) => x !== this.shot) : R.shots;
          // (a departure just lined up opens on its line-up — the panorama after, by turns)
          want = fresh && R.shots[0] === "lineup" ? "lineup" : pool[Math.floor(rand(this.subject, this.drawn) * pool.length)]!;
          this.holdFor = R.hold[0] + (R.hold[1] - R.hold[0]) * rand(this.subject, this.drawn + 101);
          this.drawn++;
        }
        this.rep = key;
      }
    }
    if (this.t < this.avoidUntil && (this.mode === "auto" || this.mode === "cinema")) want = this.alternate;
    let cut = false;
    // (a director's cut after its 3 s at least — Auto's, Cinema's —; a shot chosen by hand at once)
    if (want !== this.shot && ((this.mode !== "auto" && this.mode !== "cinema") || this.since >= D.hold)) {
      this.shot = want;
      cut = true;
    }
    if (this.since > 1e8) cut = true;
    const moved = this.moved;
    this.moved = false;
    if (moved) cut = true;
    if (cut) {
      if (L && this.shot === "rotation") {
        // Place the camera near this aircraft's predicted rotation, not a fixed point for every runway/type.
        const along = dot3(sub3(L.p, W.o), W.d);
        const seconds = clamp(L.eta, 0, D.roll);
        this.rotationAlong = clamp(along + Math.max(0, dot3(L.v, W.d)) * seconds + seconds * seconds, 200, W.len - 150);
      }
      this.since = 0;
      this.aim.reset();
      this.chase.reset();
      // (R3: a ground camera's place — the first along the runway from which the relief leaves the aircraft in view; a move after a
      // masking keeps the one chosen)
      if (!moved) {
        this.shift = 0;
        this.tries = 0;
      }
      if (!moved && L && clear && GROUND.includes(this.shot)) {
        const centre = add3(L.p, L.up, 0.15 * L.len);
        for (let k = 0; k < SHIFTS.length; k++) {
          this.shift = SHIFTS[k]!;
          this.tries = k;
          if (clear(this.groundEye(W, place), centre)) break;
        }
      }
    }
    const s = this.side;
    const zero: V3 = [0, 0, 0];
    let eye: V3,
      target: V3,
      fov: number,
      vel: V3 = zero,
      up = W.up,
      tau: number = D.lag,
      hand = 0;
    if (!L) {
      // (none landing: the tower looking down the approach, a wide view)
      eye = place(W.len * D.tower[0], s * D.tower[1], D.tower[2]);
      target = place(-3000, 0, 150);
      fov = 28;
      tau = 0.6;
    } else {
      const centre = add3(L.p, L.up, 0.15 * L.len);
      const dir = unit3(len3(L.v) > 5 ? L.v : L.fwd);
      switch (this.shot) {
        case "tower": {
          eye = this.groundEye(W, place);
          // (R4: lead room — the aim a third of a second ahead of a fast aircraft, its nose given space as an operator gives it)
          target = add3(centre, L.v, 0.3);
          fov = framing(L.len, len3(sub3(centre, eye)), D.frame, 1.2, 45);
          break;
        }
        case "threshold": {
          // (the spotter under the approach: it passes overhead, the lens widening as it comes)
          eye = this.groundEye(W, place);
          target = centre;
          fov = framing(L.len, len3(sub3(centre, eye)), 0.55, 4, 78);
          hand = 0.12;
          tau = 0.12;
          break;
        }
        case "touchdown": {
          eye = this.groundEye(W, place);
          target = add3(add3(L.p, L.fwd, 0.1 * L.len), L.v, 0.25);
          fov = framing(L.len, len3(sub3(target, eye)), 0.6, 5, 55);
          hand = 0.08;
          break;
        }
        case "rotation": {
          // (a departure: the runway's side where it rotates, the lens on its nose as it lifts)
          eye = this.groundEye(W, place);
          target = add3(add3(L.p, L.fwd, 0.1 * L.len), L.v, 0.25);
          fov = framing(L.len, len3(sub3(target, eye)), 0.6, 5, 55);
          hand = 0.08;
          break;
        }
        case "climbout": {
          // (under its climb-out past the far end: it comes up the runway, passes overhead, the lens widening as it comes)
          eye = this.groundEye(W, place);
          target = centre;
          fov = framing(L.len, len3(sub3(centre, eye)), 0.55, 4, 78);
          hand = 0.12;
          tau = 0.12;
          break;
        }
        case "lineup": {
          // (a departure lined up: from behind it, low at the runway's start, a long lens down the runway — the heat, the spool-up)
          eye = this.groundEye(W, place);
          target = add3(L.p, L.up, 0.2 * L.len);
          // (a long lens far off; widening as it comes close — a landing chosen by hand passes overhead —, a quick aim then)
          fov = framing(L.len, len3(sub3(target, eye)), 0.5, 2, 78);
          hand = 0.05;
          tau = 0.1;
          break;
        }
        case "headon": {
          // (the final head-on: a long lens, the aircraft growing in the frame as it comes, the slope's compression)
          eye = this.groundEye(W, place);
          target = centre;
          fov = framing(L.len, len3(sub3(centre, eye)), 0.33, 0.8, 30);
          hand = 0.04;
          tau = 0.15;
          break;
        }
        case "wheels": {
          // (the main gear at the contact: low, tight on the wheels — the smoke, the tyres turning)
          eye = this.groundEye(W, place);
          target = add3(L.p, L.up, -0.04 * L.len);
          // (far, the whole aircraft; within 600 m, tightening onto its gear — kept in the frame as it passes)
          const dw = len3(sub3(target, eye));
          fov = framing(L.len * (dw > 600 ? 1 : 0.45 + 0.55 * Math.max(0, (dw - 200) / 400)), dw, 0.6, 3, 50);
          hand = 0.06;
          tau = 0.04;
          break;
        }
        case "establishing": {
          // (the airport wide from high: the runway, the aircraft small on its final or its roll — the place's scale)
          eye = this.groundEye(W, place);
          target = add3(add3(W.o, W.d, W.len * 0.5), W.up, 0);
          fov = clamp(framing(Math.max(W.len, 2 * len3(sub3(centre, target))), len3(sub3(target, eye)), 0.85, 20, 70), 20, 70);
          // (the aim a third of the way from the runway's middle to the aircraft: both in the frame)
          target = add3(target, sub3(centre, target), 0.35);
          hand = 0.02;
          tau = 0.6;
          break;
        }
        case "camcar": {
          // (the camera car alongside the roll: on the runway's side at its pace, a little behind, the lens on its nose)
          const along = dot3(sub3(L.p, W.o), W.d);
          const want = place(along - D.camcar[2], s * D.camcar[0], D.camcar[1]);
          const off = this.chase.step(sub3(want, L.p), 0.4, dt);
          eye = add3(L.p, off);
          target = add3(L.p, L.fwd, 0.25 * L.len);
          fov = framing(L.len, len3(sub3(target, eye)), 0.55, 8, 50);
          vel = scale3(W.d, dot3(L.v, W.d));
          tau = 0.05;
          break;
        }
        case "panorama":
        case "stack": {
          // (several in one frame: the one filmed and those near it — the stack's, the finals behind it on its axis —, the lens opened to
          // hold them all, the aim their middle leaning on the one filmed)
          eye = this.groundEye(W, place);
          const others =
            this.shot === "stack"
              ? crowd.filter((m) => !m.gnd && Math.abs(dot3(sub3(m.p, W.o), W.r)) < 600 && dot3(sub3(m.p, L.p), W.d) < -500)
              : crowd.filter((m) => len3(sub3(m.p, L.p)) < D.crowdNear);
          const G = framedTogether(eye, centre, L.len, others.slice(0, D.crowdMax));
          target = G.aim;
          fov = this.shot === "stack" ? Math.min(G.fov, 14) : G.fov;
          hand = 0.03;
          tau = 0.5;
          break;
        }
        case "apron": {
          // (the life of the airport: one taxiing across the apron — the one filmed when it rolls on the ground, else the nearest of those
          // moving there —, followed from its side and above, those parked behind it in the frame)
          const mover =
            L.gnd && len3(L.v) > 2
              ? { p: L.p, v: L.v, len: L.len }
              : (crowd.find((m) => m.gnd && len3(m.v) > 2 && len3(m.v) < 20) ?? { p: L.p, v: L.v, len: L.len });
          const mdir = unit3(len3(mover.v) > 1 ? mover.v : L.fwd);
          const side = unit3(cross3(mdir, W.up));
          const want = add3(add3(add3(mover.p, side, s * D.apron[0]), W.up, D.apron[1]), mdir, -D.apron[2]);
          const off = this.chase.step(sub3(want, mover.p), 2.5, dt);
          eye = add3(mover.p, off);
          const parked = crowd.filter((m) => m.gnd && len3(m.v) < 1 && len3(sub3(m.p, mover.p)) < 900);
          const G = framedTogether(eye, add3(mover.p, W.up, 0.15 * mover.len), mover.len, parked.slice(0, 3));
          target = G.aim;
          fov = clamp(G.fov, 18, 55);
          vel = mover.v;
          tau = 0.4;
          break;
        }
        case "holdshort": {
          // (one holding short near the runway in the foreground, low behind it; the one filmed beyond it on its final or its roll)
          const holder = crowd.find((m) => m.gnd && len3(m.v) < 1 && Math.abs(dot3(sub3(m.p, W.o), W.r)) < 260);
          if (holder) {
            const toRunway = unit3(sub3(add3(W.o, W.d, dot3(sub3(holder.p, W.o), W.d)), holder.p));
            const t0 = add3(holder.p, toRunway, -D.holdshort[0]);
            eye = add3(t0, W.up, D.holdshort[1]);
            const G = framedTogether(eye, centre, L.len, [holder]);
            target = G.aim;
            fov = clamp(G.fov, 20, 60);
          } else {
            // (none holding: the runway's side, as the touchdown's)
            eye = place(D.touchdown[0], s * D.touchdown[1], D.touchdown[2]);
            target = centre;
            fov = framing(L.len, len3(sub3(centre, eye)), 0.6, 5, 55);
          }
          hand = 0.05;
          tau = holder ? 0.3 : 0.08;
          break;
        }
        case "wing": {
          // (beside it in formation: out of its wing, a little ahead, a slow drift; the ground cameras' side)
          // (its side from its way and the runway's up — the traffic's own axes are its rig's, not the Earth's: the eye went under the
          // ground with them, 26 Nov 2026)
          const side = unit3(cross3(dir, W.up));
          const out = add3(
            add3(scale3(side, s * D.wing[0] * L.len), W.up, D.wing[1] * L.len),
            dir,
            D.wing[2] * L.len * Math.sin(this.since * 0.085),
          );
          const off = this.chase.step(out, 1.1, dt);
          eye = add3(L.p, off);
          target = add3(L.p, L.fwd, 0.1 * L.len);
          fov = 34;
          vel = L.v;
          tau = 0.05;
          break;
        }
        case "chase": {
          // (behind it and a little above, on the ground cameras' side; its turns followed with a lag)
          const push = Math.sin((Math.min(this.since / 12, 1) * Math.PI) / 2) ** 2;
          const side = unit3(cross3(dir, W.up));
          const back = add3(add3(scale3(dir, (-2.9 + 0.3 * push) * L.len), W.up, (0.38 - 0.06 * push) * L.len), side, s * 0.55 * L.len);
          const off = this.chase.step(back, 0.9, dt);
          eye = add3(L.p, off);
          target = add3(L.p, L.fwd, 0.35 * L.len);
          fov = 42;
          vel = L.v;
          tau = 0.05;
          break;
        }
        case "cockpit": {
          eye = add3(add3(L.p, L.fwd, 0.42 * L.len), L.up, 0.04 * L.len + 0.6);
          target = add3(add3(eye, L.fwd, 200), L.up, -6);
          up = L.up;
          fov = 62;
          vel = L.v;
          tau = 0;
          break;
        }
        default: {
          // (the drone: a slow crane about it, rising, a third of a turn a minute)
          const push = Math.sin((Math.min(this.since / 8, 1) * Math.PI) / 2) ** 2;
          const a = 0.6 + 0.32 * Math.sin(this.since * 0.045);
          const h = scale3(unit3(cross3(dir, W.up)), s);
          const radius = (2.9 - 0.35 * push) * L.len;
          const ring = add3(scale3(dir, Math.cos(a) * radius), h, Math.sin(a) * radius);
          const off = this.chase.step(add3(ring, W.up, (0.45 + 0.18 * push) * L.len), 1.2, dt);
          eye = add3(L.p, off);
          target = add3(L.p, dir, 0.12 * L.len);
          fov = 40;
          vel = L.v;
          tau = 0.08;
        }
      }
    }
    // (the operator's aim: behind the aircraft by a fraction of a second — none aboard; the hand's tremor)
    // Stabilize the composition in the moving camera's frame: smoothing a world-space target while
    // translating the eye with the aircraft creates speed-dependent drift (especially during rotation).
    const aboard = ["wing", "chase", "drone", "camcar", "apron"].includes(this.shot) && !!L;
    let aim = tau > 0 ? (aboard ? add3(eye, this.aim.step(sub3(target, eye), tau, dt)) : this.aim.step(target, tau, dt)) : target;
    if (hand > 0) {
      const dist = len3(sub3(aim, eye));
      const side = unit3(cross3(sub3(aim, eye), W.up));
      aim = add3(add3(aim, side, (fbm(this.t, 0.7, 3) * hand * dist) / 57.3), W.up, (fbm(this.t, 0.6, 9) * hand * dist) / 57.3);
    }
    // (the jolts: the aim turned about the eye by their pitch and yaw)
    const J = this.jolts.angles(this.t, 1);
    if (J[0] !== 0 || J[1] !== 0) {
      const dist = len3(sub3(aim, eye));
      const side = unit3(cross3(sub3(aim, eye), W.up));
      aim = add3(add3(aim, W.up, J[0] * dist), side, J[1] * dist);
    }
    this.fov = cut ? fov : damp(this.fov, fov, D.lens, dt);
    // (its up: the world's, kept square to the look)
    const f = unit3(sub3(aim, eye));
    const u = unit3(sub3(up, scale3(f, dot3(up, f))), W.up);
    return { eye, aim, up: u, fov: this.fov, cut, shot: this.shot, vel };
  }
}

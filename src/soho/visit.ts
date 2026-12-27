// SOHO's visit: a state machine over its chapters (soho/chapters.ts). It knows which shot plays, for how long, whether the visitor holds
// the camera; it asks its host for everything it does to the game — the clock, the eye, the model's look, the voice — and gives
// everything back when it ends. Pure but for the host: explored whole by tests/verify/soho-explore.test.ts.
//
// Two ways through it: guided — the shots follow each other, the eye theirs —, and free — the clock and the scene of the shot kept, the
// eye the visitor's: turned about the probe (or the part picked) by the drag, nearer and farther by the wheel, each part to pick.

import type { ScriptedEye } from "../controls";
import type { Vec3 } from "../physics";
import { add, cross, dot, scale, sub, unit } from "../math/vec3";
import { sceneOf, SOHO_T, sohoAxes, sohoCraft, type SohoCraft } from "../system/soho";
import { M_METRES, solarState, utcOf } from "../system/solar";
import { LAUNCH_MS, underFairing } from "../system/soho-launch";
import { type Cam, CHAPTERS, type Frame, type Shot } from "./chapters";
import { cardOfPart, sohoCard } from "./instruments";
import type { SohoLayer } from "./images";
import { liveLayer } from "./live";
import { overGround, pad36Dir, pad36Home } from "./pad36";
import type { SohoPart } from "./parts";
import { partAt, SOHO_LOOK, type SohoLook } from "./pose";

export interface VisitHost {
  /** the scene's UTC instant [ms]; the present */
  now(): number;
  today(): number;
  /** the clock taken to an instant, running at `rate` seconds a second (0: held) */
  clock(ms: number, rate: number): void;
  /** its pace alone changed */
  pace(rate: number): void;
  /** the eye given to the visit (null: given back) */
  eye(f: ((t: number) => ScriptedEye | null) | null): void;
  look(l: SohoLook): void;
  /** the exposure's compensation [EV]: the probe alone before the black sky reads dark on a meter made for worlds */
  expose(ev: number): void;
  /** a line said (its subtitle shown); cut; whether it is still being said */
  say(text: string): void;
  hush(): void;
  speaking(): boolean;
  /** the game set aside for the visit; put back as it was */
  enter(): void;
  leave(): void;
  /** the probe where it is flown (null: not in flight) */
  probe(t: number): { X: Vec3; V: Vec3 } | null;
  /** the words in the visitor's language */
  text(x: { fr: string; en: string }): string;
}

export type VisitMode = "off" | "guided" | "free";
export interface FreeEye {
  az: number;
  el: number;
  dist: number;
  /** what it turns about: a part, or a point of the probe [m, its axes] */
  about: Cam["look"];
  fov: number;
  /** its own look at the Sun instead (its picture of the date over it), the field of that look [°] */
  sun: boolean;
  sunFov: number;
}
const FREE: FreeEye = { az: 30, el: 26, dist: 11, about: [0.35, 0, 0], fov: 42, sun: false, sunFov: 0.86 };
/** the field of its own look: from the disc's edge to LASCO's whole picture [°] */
export const SUN_NEAR = 0.2;
export const SUN_FAR = 18;
export const EV: Record<Frame, number> = { probe: 1, still: 0.6, flight: 0.3, space: 0, eye: 0, pad: 0 };
const DEG = Math.PI / 180;
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (x * (6 * x - 15) + 10));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** Each card's part seen best: where the visit's own shots look at it from; the others' set here. */
export const SEEN: Record<string, { az: number; el: number; dist: number }> = {
  sumer: { az: 205, el: 24, dist: 4.6 },
  costep: { az: -30, el: 34, dist: 2.8 },
  erne: { az: -28, el: 22, dist: 2.8 },
  thrusters: { az: 60, el: 34, dist: 3.4 },
  arrays: { az: 24, el: 34, dist: 12 },
};
for (const c of CHAPTERS)
  for (const s of c.shots)
    if (s.card && !SEEN[s.card] && s.frame === "probe") SEEN[s.card] = { az: (s.from.az + 360) % 360, el: s.from.el, dist: s.from.dist };
/** the free eye before the rocket while SOHO is under its fairing */
const BEFORE: Partial<FreeEye> = { az: 74, el: 2, dist: 96, about: [-15, 0, 0], fov: 46 };
/** the free eye's reach [m] */
export const FREE_NEAR = 1.2;
export const FREE_FAR = 400;
/** the free eye no nearer the probe's middle than this [m] */
const INSIDE = 1.15;

/** Where a camera's frame stands at a scene time: its origin [M], its axes (first, second, up), its unit [M], its velocity [c] */
export interface Stand {
  O: Vec3;
  V: Vec3;
  ax: [Vec3, Vec3, Vec3];
  unit: number;
}
export function standAt(frame: Frame, st: { X: Vec3; V: Vec3 }, t: number): Stand {
  const S = solarState("sun", t).pos;
  const up3 = (up: Vec3, near: Vec3): [Vec3, Vec3, Vec3] => {
    const c = unit(up);
    const a = unit(sub(near, scale(c, dot(near, c))));
    return [a, cross(c, a), c];
  };
  if (frame === "space") {
    const E = solarState("earth", t);
    return { O: E.pos, V: E.vel, ax: up3([0, 0, 1], sub(S, E.pos)), unit: 1e6 / M_METRES };
  }
  const m = 1 / M_METRES;
  if (frame === "pad") {
    const { X, V } = pad36Home([0, 0, 0], t);
    return { O: X, V, ax: [pad36Dir([1, 0, 0], t), pad36Dir([0, 1, 0], t), pad36Dir([0, 0, 1], t)], unit: m };
  }
  if (frame === "probe" || frame === "eye") {
    // (z, y, x: the angles go from its z side towards its y side, its Sun side up)
    const [x, y, z] = sohoAxes(st.X, st.V, t);
    return { O: st.X, V: st.V, ax: [z, y, x], unit: m };
  }
  if (frame === "flight") {
    const E = solarState("earth", t);
    return { O: st.X, V: st.V, ax: up3(sub(st.X, E.pos), sub(st.V, E.vel)), unit: m };
  }
  return { O: st.X, V: st.V, ax: up3(sub(S, st.X), [0, 0, 1]), unit: m };
}

const partLook = (l: Cam["look"], craft: SohoCraft, explode: number): Vec3 => {
  if (typeof l !== "string") return l;
  // (a part's place is on the probe's x, y, z; its frame's axes are z, y, x: standAt)
  const p = partAt(l, craft, explode);
  return [p[2], p[1], p[0]];
};
/** Where a look is between two, on the probe's own axes [m] (one part: the part itself, wherever it goes) */
const between = (a: Cam["look"], b: Cam["look"], k: number, craft: SohoCraft, explode: number): Cam["look"] => {
  if (typeof a === "string" && a === b) return a;
  const at = (l: Cam["look"]) => (typeof l === "string" ? partAt(l, craft, explode) : l);
  const p = at(a);
  const q = at(b);
  return [mix(p[0], q[0], k), mix(p[1], q[1], k), mix(p[2], q[2], k)];
};
/** In "probe" a look given by numbers is [along x, along y, along z] of the probe, as its parts are. */
const pointLook = (l: [number, number, number], frame: Frame): Vec3 => (frame === "probe" ? [l[2], l[1], l[0]] : l);

/** The eye of a camera between two, `k` of the way (0…1). */
export function camEye(frame: Frame, a: Cam, b: Cam, k: number, st: { X: Vec3; V: Vec3 }, t: number, explode: number): ScriptedEye {
  const F = standAt(frame, st, t);
  const fov = Math.exp(mix(Math.log(a.fov ?? 42), Math.log(b.fov ?? a.fov ?? 42), k));
  const on = (v: Vec3): Vec3 => [0, 1, 2].map((i) => F.ax[0][i]! * v[0] + F.ax[1][i]! * v[1] + F.ax[2][i]! * v[2]) as Vec3;
  if (frame === "eye") {
    // (before its front panel, looking where it looks; the picture's up the Sun's north, as its pictures are shown)
    const fwd = F.ax[2];
    const north = solarNorth(fwd);
    return { X: add(st.X, scale(fwd, 6 * F.unit)), fwd, up: north, V: st.V, fov };
  }
  const up = F.ax[2];
  const seen = (X: Vec3, L: Vec3): ScriptedEye => {
    const f = unit(sub(L, X));
    return { X, fwd: f, up: unit(sub(up, scale(f, dot(up, f)))), V: F.V, fov };
  };
  if (a.eye) {
    // (standing there, the rocket followed)
    const e = b.eye ?? a.eye;
    const X = add(F.O, scale(on([mix(a.eye[0], e[0], k), mix(a.eye[1], e[1], k), mix(a.eye[2], e[2], k)]), F.unit));
    const nose = sohoAxes(st.X, st.V, t)[0];
    return seen(overGround(X, t), add(st.X, scale(nose, mix(a.track ?? 0, b.track ?? a.track ?? 0, k) * F.unit)));
  }
  const craft = sohoCraft(st.X, sohoAxes(st.X, st.V, t), t);
  const la = typeof a.look === "string" ? partLook(a.look, craft, explode) : pointLook(a.look, frame);
  const lb = typeof b.look === "string" ? partLook(b.look, craft, explode) : pointLook(b.look, frame);
  const look: Vec3 = [mix(la[0], lb[0], k), mix(la[1], lb[1], k), mix(la[2], lb[2], k)];
  const az = mix(a.az, b.az, k) * DEG;
  const el = mix(a.el, b.el, k) * DEG;
  const dist = Math.exp(mix(Math.log(Math.max(a.dist, 1e-3)), Math.log(Math.max(b.dist, 1e-3)), k));
  const d: Vec3 = [Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)];
  const L = add(F.O, scale(on(look), F.unit));
  const X = add(L, scale(on(d), dist * F.unit));
  // (by its pad: never under the ground)
  if (utcOf(t) < LAUNCH_MS + 60e3) return seen(overGround(X, t), L);
  const fwd = scale(on(d), -1);
  return { X, fwd, up: unit(sub(up, scale(fwd, dot(up, fwd)))), V: F.V, fov };
}
/** The Sun's north pole across a line of sight (its J2000 direction: RA 286.13°, Dec 63.87°, on the ecliptic's axes) */
export function solarNorth(fwd: Vec3): Vec3 {
  const P: Vec3 = [0.12235, -0.03104, 0.992];
  return unit(sub(P, scale(fwd, dot(P, fwd))));
}

export interface VisitState {
  mode: VisitMode;
  chapter: number;
  shot: number;
  /** how far into the shot [s] */
  t: number;
  playing: boolean;
  /** the card open (soho/instruments.ts), none */
  card: string | null;
  /** the visitor's exploded view and fill light (free) */
  explode: number;
  fill: boolean;
}

export class SohoVisit {
  mode: VisitMode = "off";
  chapter = 0;
  shot = 0;
  t = 0;
  playing = false;
  card: string | null = null;
  explode = 0;
  fill = true;
  free: FreeEye = { ...FREE };
  /** the picture shown over the Sun in the visitor's hands (soho/live.ts) */
  layer: SohoLayer = "eit195";
  /** bumped when something the page shows changes */
  version = 0;

  constructor(private host: VisitHost) {}

  state(): VisitState {
    const { mode, chapter, shot, t, playing, card, explode, fill } = this;
    return { mode, chapter, shot, t, playing, card, explode, fill };
  }
  get now(): Shot | null {
    return this.mode === "off" ? null : (CHAPTERS[this.chapter]!.shots[this.shot] ?? null);
  }
  /** the shot's share played, eased as its eye moves (0…1) */
  get k(): number {
    const s = this.now;
    return s ? Math.min(1, this.t / s.d) : 0;
  }

  /** Begins, at a chapter (or goes to it). */
  start(chapter = 0): void {
    if (this.mode === "off") this.host.enter();
    this.mode = "guided";
    this.explode = 0;
    this.go(Math.min(CHAPTERS.length - 1, Math.max(0, Math.floor(chapter) || 0)), 0);
  }
  /** Ends: the game put back as it was. */
  stop(): void {
    if (this.mode === "off") return;
    this.mode = "off";
    this.playing = false;
    this.card = null;
    this.t = 0;
    this.explode = 0;
    this.shownExplode = 0;
    this.host.hush();
    this.host.eye(null);
    this.host.look({ ...SOHO_LOOK });
    this.host.leave();
    this.version++;
  }
  private go(chapter: number, shot: number) {
    this.chapter = chapter;
    this.shot = shot;
    this.t = 0;
    this.playing = true;
    const s = this.now!;
    this.card = s.card ?? null;
    this.shownExplode = s.explode?.[0] ?? 0;
    this.host.hush();
    this.host.clock(this.startMs(s), this.rate(s));
    this.host.eye((t) => this.eyeAt(t));
    this.host.look(this.lookNow());
    this.host.expose(EV[s.frame]);
    this.host.say(this.host.text(s.say));
    this.version++;
  }
  private startMs(s: Shot) {
    return s.at === "now" ? this.host.today() : Date.parse(s.at);
  }
  /** the clock's pace in a shot [s/s] */
  private rate(s: Shot): number {
    return s.to ? (Date.parse(s.to) - this.startMs(s)) / 1e3 / s.d : 1;
  }

  /** The next shot, the one before, a chapter; at the end, the camera given to the visitor. */
  next(): void {
    if (this.mode === "off") return;
    if (this.shot + 1 < CHAPTERS[this.chapter]!.shots.length) this.toShot(this.chapter, this.shot + 1);
    else if (this.chapter + 1 < CHAPTERS.length) this.toShot(this.chapter + 1, 0);
    else this.hold();
  }
  prev(): void {
    if (this.mode === "off") return;
    if (this.t > 3 || (this.shot === 0 && this.chapter === 0)) this.toShot(this.chapter, this.shot);
    else if (this.shot > 0) this.toShot(this.chapter, this.shot - 1);
    else this.toShot(this.chapter - 1, CHAPTERS[this.chapter - 1]!.shots.length - 1);
  }
  toChapter(k: number): void {
    if (this.mode === "off") this.start(k);
    else if (CHAPTERS[k]) this.toShot(k, 0);
  }
  private toShot(c: number, s: number) {
    this.mode = "guided";
    this.explode = 0;
    this.go(c, s);
  }
  toggle(): void {
    if (this.mode === "off") return;
    if (this.mode === "free") {
      this.toShot(this.chapter, this.shot);
      return;
    }
    this.playing = !this.playing;
    const s = this.now!;
    if (this.playing) this.host.pace(this.t >= s.d ? 1 : this.rate(s));
    else {
      this.host.pace(0);
      this.host.hush();
    }
    this.version++;
  }

  /** The camera taken by the visitor, where the shot leaves it (a shot not about the probe: before it). */
  hold(): void {
    if (this.mode === "off" || this.mode === "free") return;
    const s = this.now!;
    this.free = { ...FREE, ...(underFairing(this.host.now()) ? BEFORE : {}) };
    const st = this.host.probe(sceneOf(this.host.now()));
    if (s.frame === "probe" && st) {
      const k = ease(this.k);
      const t = sceneOf(this.host.now());
      const e = s.end ?? s.from;
      this.free = {
        ...FREE,
        az: mix(s.from.az, e.az, k),
        el: mix(s.from.el, e.el, k),
        dist: Math.exp(mix(Math.log(s.from.dist), Math.log(e.dist), k)),
        about: between(s.from.look, e.look, k, sohoCraft(st.X, sohoAxes(st.X, st.V, t), t), this.shownExplode),
        fov: Math.exp(mix(Math.log(s.from.fov ?? 42), Math.log(e.fov ?? s.from.fov ?? 42), k)),
      };
    }
    this.explode = s.explode ? mix(s.explode[0], s.explode[1], ease(this.k)) : 0;
    this.mode = "free";
    this.playing = false;
    this.host.hush();
    this.host.pace(1);
    this.host.look(this.lookNow());
    this.host.expose(EV.probe);
    this.version++;
  }
  /** A part (or a card) picked: shown, its card open, the eye about it; null: the probe whole again. */
  pick(what: SohoPart | string | null): void {
    if (this.mode === "off") return;
    this.hold();
    const c = what === null ? null : (sohoCard(what) ?? cardOfPart(what as SohoPart));
    this.card = c?.id ?? null;
    this.free.sun = false;
    this.free.about = c ? c.parts[0]! : FREE.about;
    // (from where the visit shows it: a part is hidden from most places)
    this.host.expose(EV.probe);
    if (c) Object.assign(this.free, SEEN[c.id]);
    else this.free.dist = Math.max(this.free.dist, 10);
    this.host.look(this.lookNow());
    this.version++;
  }
  /** The camera before the probe at a date (UTC ms); false: before its rocket stood on its pad. */
  goDate(ms: number): boolean {
    if (this.mode === "off" || !(ms >= SOHO_T.meco1 || this.host.probe(sceneOf(ms)))) return false;
    this.hold();
    // (from the rocket to the probe, from the probe to the rocket: the eye where each is seen)
    const under = underFairing(ms);
    if (under !== underFairing(this.host.now()))
      Object.assign(this.free, FREE, under ? BEFORE : {}, { sun: this.free.sun, sunFov: this.free.sunFov });
    this.host.clock(ms, 1);
    this.host.look(this.lookNow());
    this.version++;
    return true;
  }
  /** Its own look at the Sun on the date it is, its picture over it (a layer: that one, framed whole); false: before the probe again. */
  sun(on: boolean, layer?: string): void {
    if (this.mode === "off") return;
    const l = layer === undefined ? null : liveLayer(layer);
    if (layer !== undefined && !l) return;
    this.hold();
    this.free.sun = on;
    if (on) {
      this.card = null;
      if (l) this.layer = l.id;
      this.free.sunFov = Math.min(SUN_FAR, ((liveLayer(this.layer)?.field ?? 2700) / 3600) * 1.15);
    }
    this.host.look(this.lookNow());
    this.host.expose(EV[on ? "eye" : "probe"]);
    this.version++;
  }
  setExplode(on: boolean): void {
    if (this.mode === "off") return;
    this.hold();
    this.free.sun = false;
    this.host.expose(EV.probe);
    this.explode = on ? 1 : 0;
    this.version++;
  }
  setFill(on: boolean): void {
    if (this.mode === "off") return;
    this.fill = on;
    this.host.look(this.lookNow());
    this.version++;
  }
  /** The visitor's hand: a drag [°], a wheel (a factor). A drag in a guided shot takes the camera. */
  turn(daz: number, del: number, zoom = 1): void {
    if (this.mode === "off" || !(Number.isFinite(daz) && Number.isFinite(del) && zoom > 0)) return;
    if (this.mode === "guided") {
      if (Math.abs(daz) + Math.abs(del) < 0.2 && zoom === 1) return;
      this.hold();
    }
    const f = this.free;
    // (its own look: the wheel is its lens, and it looks at the Sun)
    if (f.sun) {
      f.sunFov = Math.min(SUN_FAR, Math.max(SUN_NEAR, f.sunFov * zoom));
      return;
    }
    f.az = (((f.az + daz) % 360) + 360) % 360;
    f.el = Math.min(86, Math.max(-86, f.el + del));
    f.dist = Math.min(FREE_FAR, Math.max(FREE_NEAR, f.dist * zoom));
  }

  /** A frame, `dt` seconds of wall time on. */
  tick(dt: number): void {
    if (this.mode === "off") return;
    if (this.mode === "guided" && this.playing) {
      const s = this.now!;
      const before = this.t;
      this.t += Math.max(0, dt);
      // (its line longer than the shot: held on its last picture, the clock back to its own pace)
      if (this.t >= s.d && before < s.d && s.to) this.host.pace(1);
      if (this.t >= s.d && !this.host.speaking()) {
        this.next();
        return;
      }
    }
    // (the exploded view eased by the frame, in the visitor's hands)
    if (this.mode === "free") {
      const k = 1 - Math.exp(-Math.max(0, dt) / 0.45);
      this.shownExplode += (this.explode - this.shownExplode) * k;
      if (Math.abs(this.explode - this.shownExplode) < 1e-4) this.shownExplode = this.explode;
    } else {
      const s = this.now!;
      this.shownExplode = s.explode ? mix(s.explode[0], s.explode[1], ease(this.k)) : 0;
    }
    this.host.look(this.lookNow());
  }
  /** the exploded view as drawn now */
  shownExplode = 0;

  lookNow(): SohoLook {
    if (this.mode === "off") return { ...SOHO_LOOK };
    const card = this.card ? sohoCard(this.card) : null;
    const s = this.now!;
    const shown = this.mode === "guided" ? (s.shown ?? []) : (card?.parts ?? []);
    const fade = this.mode === "guided" ? Math.min(1, this.t / 1.2) : 1;
    return {
      explode: this.shownExplode,
      shown,
      glow: 0.55 * fade,
      others: 1 - 0.45 * fade,
      fill: this.fill ? (this.mode === "guided" && s.frame !== "probe" ? 0.05 : 0.11) : 0,
    };
  }

  /** The eye at a scene time (null: the probe not in flight then). */
  eyeAt(t: number): ScriptedEye | null {
    if (this.mode === "off") return null;
    const st = this.host.probe(t);
    if (!st) return null;
    if (this.mode === "free") {
      const f = this.free;
      if (f.sun) {
        const eye: Cam = { look: [0, 0, 0], az: 0, el: 0, dist: 0, fov: f.sunFov };
        return camEye("eye", eye, eye, 0, st, t, 0);
      }
      const c: Cam = { look: f.about, az: f.az, el: f.el, dist: f.dist, fov: f.fov };
      const e = camEye("probe", c, c, 0, st, t, this.shownExplode);
      // (from under it, close: kept out of its body)
      const d = sub(e.X, st.X);
      const l = Math.hypot(...d) * M_METRES;
      return l < INSIDE ? { ...e, X: add(st.X, scale(d, INSIDE / Math.max(l, 1e-6))) } : e;
    }
    const s = this.now!;
    return camEye(s.frame, s.from, s.end ?? s.from, ease(this.k), st, t, this.shownExplode);
  }
}

// A helicopter's flight (docs/PLAN-NAVETTE-HELICOPTERES.md, H1–H2): the one owner of its state — its place, its turn, its rotor, its fuel —,
// stepped 240 times a second under each frame: its blades (h145.ts), its flight control system (afcs.ts), the ground under its skids.
// Pure: the world is spoken to through one callback (the ground's height), the clock is the frames' own time.
//
// Frames: as the flown drone's (src/drone/flight.ts) — an east-north-up frame tangent to the WGS84 ellipsoid at an anchor that follows the
// craft, metres; the body's axes ahead, left, up; heights over the ellipsoid. The pose given out is on the turning Earth.

import type { Vec3 } from "../physics";
import {
  anchorAt,
  dirToEcef,
  dirToLocal,
  frameChange,
  type GroundProbe,
  normalGravity,
  type Placement,
  qmul,
  toEcef,
} from "../drone/flight";
import { boxHit, type Collider, floorUnder } from "../drone/colliders";
import { integrateAttitude, quatToMatrix } from "../drone/dynamics";
import { cartToGeodetic, geodeticToCart, WGS84_A, WGS84_F } from "../system/ellipsoid";
import { type AfcsState, type Blades, freshAfcs, levelPitch, stepAfcs, type Sensed, type Sticks } from "./afcs";
import { H145 } from "./h145";
import { freshHeli, gasPower, type HeliMachine, type HeliOut, type HeliState, stepHeli, type V3 } from "./machine";
import { type Line, stepLine } from "./line";
import { trimHeli } from "./trim";
import { DISC, discDepth, type HeliWorld, isTree, pointDepth, roofFor, STEP_UP, type Stand, type Struck } from "./world";

export const STEP = 1 / 240;
export const MAX_FRAME_S = 0.12;
const REANCHOR_M = 800;
/** the ground's slope read this far about it [m] */
const PROBE_M = 2;
/** the fuel its engines drink [kg] a joule at the shaft, idling [kg/s] each */
const DRINKS = 0.35 / 3.6e6;
const IDLES = 0.011;

/** the skids' cross tubes: a sag of 4 cm under its weight, their damping, the rubbing of steel on the ground */
const SAG = 0.04;
/** its centre of gravity over its floor, standing [m] */
export const standing = (K: HeliMachine) => -K.skids[0]![2] - SAG;
const MU = 0.45;
/** how hard the skids may take the ground [m/s]: past the first they spread, past the second the craft is lost */
export const TOUCH = { hard: 3.2, lost: 6 };
/** its emergency floats [m, 1/s, m²]: how deep they sit under its weight, how fast the water stops it, the air's hold on them; without them it is
 *  gone once its hull is that deep */
export const FLOATS = { sag: 0.42, drag: 0.6, area: 1.6, under: 0.9 };
/** a deck this near under it is what its hover and its speeds are told from [m], once it goes with it this nearly [m/s] */
const WITH = { over: 30, slip: 6 };
const STILL: V3 = [0, 0, 0];
/** the fastest a wave under it lifts it [m/s] */
const SWELL_V = 2;

export type HeliLoss = "ground" | "rotor" | "tail" | "hull";

export interface HeliFlightState {
  /** centre of gravity, velocity: the anchor's east, north, up */
  p: Float64Array;
  v: Float64Array;
  /** body → local, its turn rates in the body */
  q: Float64Array;
  w: Float64Array;
  heli: HeliState;
  /** the rotor's place in its turn, the fan's [rad] */
  turn: number;
  fan: number;
  fuel: number;
  engines: [boolean, boolean];
  /** each on « idle » (heli/systems.ts) */
  idle: [boolean, boolean];
}
/** the rotor's asked speed [share]: slower turning when it is light and slow — less noise */
export const askedNr = (sigma: number) => Math.min(1.04, 1 + 0.12 * Math.max(0, 1 - sigma));

export class HeliFlight {
  readonly state: HeliFlightState;
  readonly afcs: AfcsState = freshAfcs();
  anchor = anchorAt(0, 0, 0);
  /** what is aboard besides its fuel and its crew [kg] */
  load = 260;
  /** the air: its wind [m/s: east, north, up], its density and the speed of sound there */
  readonly wind = new Float64Array(3);
  air: (h: number) => { rho: number; a: number } = isaAir;
  ground = { known: false, h: 0, gx: 0, gy: 0 };
  onGround = false;
  /** set down: at rest on the ground, nothing moved until its lever is */
  lost: HeliLoss | null = null;
  /** what it struck then */
  struck: Struck = "ground";
  /** what else is there than the ground (world.ts) */
  world: HeliWorld;
  /** the solids about it this frame; the ones it came into view inside of are not struck until it is out of them */
  solids: Collider[] = [];
  private within = false;
  /** what each skid may stand on besides the ground, what is under its middle */
  private readonly stands: (Stand | null)[];
  under: Stand | null = null;
  /** its weight on a roof or a deck; the seconds flown since its surroundings were looked at */
  floored = false;
  private tau = 0;
  /** the waves under each of its floats: the surface over the still water [m], how fast it rises [m/s] */
  readonly swell: { h: number; v: number }[];
  /** water under it; its emergency floats: 0 folded … 1 full; how long its blades have cut twigs [s] */
  wet = false;
  floats = 0;
  twigs = 0;
  /** what its speeds and its hover are told from [m/s, local]: the ground, a deck under it, the ship it flies to */
  readonly ref = new Float64Array(3);
  follow: V3 | null = null;
  /** the last touch of the ground [m/s], the hardest yet */
  touch = 0;
  blades: Blades = { collective: 0, fore: 0, left: 0, pedal: 0 };
  out: HeliOut | null = null;
  /** what hangs under it, on the hook's sling or the hoist's cable (line.ts); null: nothing */
  line: Line | null = null;
  /** what its failures take from it: the tail fan driven (1) or not, the controls helped by the hydraulics (1) or by the arms alone */
  fanDriven = 1;
  helped = 1;
  /** the craft's axes in the local frame (row-major body → local) */
  readonly R = new Float64Array(9);
  private readonly stick: (Float64Array | null)[];
  /** what of it is not made to touch, its rotor aside */
  private readonly body: HeliMachine["frail"];
  private readonly f = new Float64Array(3);
  private readonly m = new Float64Array(3);
  private acc = 0;
  private seated = false;
  /** set down where its ground is still coming in — the far side of the Earth, a second ago —: how long it still waits for it, held on what
   *  comes [s] */
  wait = 0;
  private sitIn = 0;

  constructor(
    place: Placement,
    readonly probe: GroundProbe,
    world: HeliWorld = {},
    /** what it is */
    readonly K: HeliMachine = H145,
  ) {
    this.world = world;
    this.stands = K.skids.map(() => null);
    this.swell = K.skids.map(() => ({ h: 0, v: 0 }));
    this.stick = K.skids.map(() => null);
    this.body = K.frail.filter((x) => x.what !== "rotor");
    this.state = {
      ...{ p: new Float64Array(3), v: new Float64Array(3), q: Float64Array.of(1, 0, 0, 0), w: new Float64Array(3) },
      ...{
        heli: freshHeli(this.K),
        turn: 0.3,
        fan: 0,
        fuel: K.fuel,
        engines: [true, K.engines === 2] as [boolean, boolean],
        idle: [false, false] as [boolean, boolean],
      },
    };
    this.place(place);
  }
  get mass() {
    return this.K.empty + this.load + this.state.fuel;
  }

  /** On the ground at a place, at rest, its rotor turning at its speed. */
  place(at: Placement) {
    const s = this.state;
    const h = this.probe(at.lat, at.lon) ?? 0;
    this.anchor = anchorAt(at.lat, at.lon, h);
    s.p.set([0, 0, -this.K.skids[0]![2] - SAG]);
    s.v.fill(0);
    s.w.fill(0);
    this.turnTo(at.heading, 0, 0);
    s.heli = freshHeli(this.K);
    s.engines = [true, this.K.engines === 2];
    s.idle = [false, false];
    Object.assign(this.afcs, freshAfcs(this.afcs.mode));
    this.anew();
    this.refreshGround();
    this.seated = this.ground.known;
    this.onGround = this.ground.known;
    // (a building there, a ship's deck: on it)
    this.solids = this.world.solids?.(this.anchor, s.p, 9) ?? [];
    const roof = roofFor(this.solids, 0, 0, this.ground.known ? this.ground.h : null);
    this.floored = roof > 0;
    if (this.floored) s.p[2] = roof - this.K.skids[0]![2] - SAG;
    const HIGH = 80;
    const d = this.deckAt([0, 0, HIGH]);
    if (d && HIGH - d.over > 0) {
      s.p[2] = HIGH - d.over / d.n[2] - this.K.skids[0]![2] - SAG;
      s.v.set(d.v);
      this.ref.set(d.v);
      this.seated = this.onGround = this.floored = true;
    }
    this.look(0);
  }
  /** The ground there not in yet: it waits for it, so long at the most [s]. */
  awaitGround(most: number) {
    const g = this.geodetic();
    this.wait = this.onGround && this.follow === null && !(this.world.here?.(g.lat, g.lon) ?? true) ? most : 0;
    this.sitIn = 0;
  }
  /** (waiting: put again on what has come, now and then and at the end — a relief finer by hundreds of metres, a roof) */
  private await(T: number) {
    const g = this.geodetic();
    this.wait = (this.world.here?.(g.lat, g.lon) ?? true) ? 0 : Math.max(this.wait - T, 0);
    this.sitIn -= T;
    if (this.sitIn > 0 && this.wait > 0) return;
    this.sitIn = 0.25;
    this.refreshGround();
    if (!this.ground.known) return;
    const s = this.state,
      G = this.ground;
    const floor = G.h + G.gx * s.p[0]! + G.gy * s.p[1]!;
    s.p[2] = floor - this.K.skids[0]![2] - SAG;
    this.solids = this.world.solids?.(this.anchor, s.p, 9) ?? [];
    const roof = roofFor(this.solids, s.p[0]!, s.p[1]!, floor);
    this.floored = roof > floor;
    if (this.floored) s.p[2] = roof - this.K.skids[0]![2] - SAG;
    s.v.fill(0);
    this.stick.fill(null);
    this.stands.fill(null);
    this.seated = this.onGround = true;
    this.look(0);
  }
  /** nothing of what came before kept */
  private anew() {
    this.wait = 0;
    this.lost = null;
    this.struck = "ground";
    this.line = null;
    this.touch = this.floats = this.twigs = this.tau = this.acc = 0;
    this.within = this.floored = false;
    this.follow = null;
    this.ref.fill(0);
    this.stick.fill(null);
    this.stands.fill(null);
    this.under = null;
  }
  /** In the air at a place: `h` over the ellipsoid, its speed ahead [m/s] on its heading, balanced. False: it cannot fly so. */
  placeAir(at: Placement & { h: number }, ahead: number): boolean {
    const s = this.state;
    this.anchor = anchorAt(at.lat, at.lon, at.h);
    s.p.fill(0);
    s.w.fill(0);
    s.fuel = Math.max(s.fuel, 200);
    const t = trimHeli({ machine: this.K, mass: this.mass, ...this.air(at.h), ahead, climb: 0 });
    if (!t) return false;
    this.turnTo(at.heading, -t.pitch, t.roll);
    s.v.set([ahead * Math.sin(at.heading), ahead * Math.cos(at.heading), 0]);
    s.heli = structuredClone(t.state);
    s.heli.rotor.omega = this.K.main.omega;
    s.engines = [true, this.K.engines === 2];
    this.anew();
    this.seated = true;
    this.onGround = false;
    Object.assign(this.afcs, freshAfcs(this.afcs.mode), {
      ...{ fore: t.fore, left: t.left, pedal: t.pedal - this.antiTorque(t.out), lever: t.collective, trimPitch: -t.pitch },
      ...{ ahead, right: 0, iPitch: -t.pitch - levelPitch(ahead), iBank: t.roll },
    });
    this.blades = { collective: t.collective, fore: t.fore, left: t.left, pedal: t.pedal };
    this.refreshGround();
    this.look(0);
    return true;
  }
  /** heading clockwise from the north, nose up, right side down */
  private turnTo(heading: number, pitch: number, bank: number) {
    const q = this.state.q;
    // (about the up axis: the nose from the east to the heading; then nose up about −left; then right side down about the nose)
    const yaw = Math.PI / 2 - heading;
    const a = Float64Array.of(Math.cos(yaw / 2), 0, 0, Math.sin(yaw / 2));
    const b = Float64Array.of(Math.cos(pitch / 2), 0, -Math.sin(pitch / 2), 0);
    const c = Float64Array.of(Math.cos(bank / 2), Math.sin(bank / 2), 0, 0);
    qmul(qmul(a, b, new Float64Array(4)), c, q);
    quatToMatrix(q, this.R);
  }

  /** The sticks flown for `sec` seconds: as many steps as they hold. */
  advance(sec: number, sticks: Sticks) {
    const T = Math.min(sec, MAX_FRAME_S);
    if (!(T > 0) || this.lost) return;
    if (this.wait > 0) return this.await(T);
    if (Math.hypot(this.state.p[0]!, this.state.p[1]!) > REANCHOR_M) this.reanchor();
    const was = this.ground.known ? { ...this.ground } : null;
    this.refreshGround();
    this.followGround(was);
    // (set down before its ground is known: it waits for it)
    if (!this.seated) return;
    this.look(T);
    this.acc += T;
    while (this.acc >= STEP && !this.lost) {
      this.acc -= STEP;
      this.step(sticks);
      this.tau += STEP;
    }
    // (a frame longer than it can fly: the deck it stands on has gone on, it with it)
    const d = this.floored && this.under?.what === "deck" ? this.under.v : null;
    if (d && sec > T)
      for (let k = 0; k < 3; k++) {
        s_add(this.state.p, k, d[k]! * (sec - T));
        for (const a of this.stick) if (a) s_add(a, k, d[k]! * (sec - T));
      }
  }

  /** The deck under a place of its frame. */
  private deckAt(p: V3): Stand | null {
    const d = this.world.deck?.(toEcef(this.anchor, p));
    if (!d) return null;
    return { what: "deck", at: p, over: d.h, n: dirToLocal(this.anchor, d.n), v: dirToLocal(this.anchor, d.v) };
  }
  /** What is about it, once a frame: the solids within its reach, what each skid may stand on, the water, the deck it goes with. */
  private look(T: number) {
    const s = this.state,
      p = s.p,
      W = this.world;
    const gone = this.tau;
    this.tau = 0;
    const speed = Math.hypot(s.v[0]!, s.v[1]!, s.v[2]!);
    this.solids = W.solids?.(this.anchor, p, 9 + speed * T) ?? [];
    const foot = -this.K.skids[0]![2] - SAG;
    // (a building come in round it as it stands there: up on its roof; the same roof drawn anew a little higher or lower: with it)
    if (this.onGround && speed < 0.3 && this.solids.length) {
      const was = this.under?.what === "roof" ? this.under.at[2] - this.under.over : null;
      const roof = roofFor(this.solids, p[0]!, p[1]!, this.ground.known ? this.ground.h : null);
      const lift = roof + foot - p[2]!;
      if (was !== null ? Math.abs(roof - was) > 0.02 && Math.abs(roof - was) < 3 : lift > STEP_UP) {
        s.p[2] = p[2]! + (was !== null ? roof - was : lift);
        this.stick.fill(null);
      }
    }
    const stand = (x: number, y: number, z: number): Stand | null => {
      const top = floorUnder(this.solids, x, y, z + STEP_UP);
      const d = this.deckAt([x, y, z]);
      if (d && d.over <= z - top && d.over > -STEP_UP) return d;
      return Number.isFinite(top) ? { what: "roof", at: [x, y, z], over: z - top, n: [0, 0, 1], v: STILL } : null;
    };
    for (let j = 0; j < this.K.skids.length; j++) this.stands[j] = stand(...this.at(this.K.skids[j]!));
    this.under = stand(p[0]!, p[1]!, p[2]! + this.K.skids[0]![2]);
    const g = this.geodetic();
    const was = this.wet;
    this.wet = !!W.wet?.(g.lat, g.lon);
    // (each float's wave goes to the height read now by the next frame, never faster than a wave: a height read late is no blow)
    for (let j = 0; j < this.swell.length; j++) {
      const w = this.swell[j]!;
      const [x, y] = this.at(this.K.skids[j]!);
      const q = cartToGeodetic(WGS84_A, WGS84_F, toEcef(this.anchor, [x, y, 0]));
      const h = this.wet ? (W.swell?.(q.lat, q.lon) ?? 0) : 0;
      w.h = was && this.wet ? w.h + w.v * gone : h;
      w.v = T > 0 ? Math.min(Math.max((h - w.h) / T, -SWELL_V), SWELL_V) : 0;
    }
    // ---- what it goes with
    const d = this.under?.what === "deck" && this.under.over < WITH.over ? this.under.v : null;
    const slip = d ? Math.hypot(s.v[0]! - d[0], s.v[1]! - d[1]) : 0;
    const same = d && (slip < WITH.slip || Math.hypot(this.ref[0]!, this.ref[1]!) > 0.1);
    this.goWith(this.follow ?? (same ? d : STILL));
    // ---- come into view round it, a solid is not struck: once out of it, it is
    const cap = 0.15 + 2 * speed * STEP;
    const it = this.points();
    this.within = this.solids.some((c) => {
      const h = this.meet(c, it);
      return !!h && (this.within || h.deep > cap || (h.deep > 0 && speed < 0.1));
    });
    if (W.hull && !this.lost) {
      const inside = (b: V3, up = 0) => {
        const q = this.at(b);
        return W.hull!(toEcef(this.anchor, [q[0], q[1], q[2] + up]));
      };
      for (const x of this.K.frail)
        if ((x.what !== "rotor" || s.heli.rotor.omega >= 6) && inside(x.at)) return void this.lose(x.what, "ship");
      for (const b of this.K.skids) if (inside(b, STEP_UP + 0.1)) return void this.lose("hull", "ship");
    }
  }
  /** a point of its body in the local frame */
  private at(b: V3): V3 {
    const p = this.state.p,
      R = this.R;
    return [0, 1, 2].map((j) => p[j]! + R[3 * j]! * b[0] + R[3 * j + 1]! * b[1] + R[3 * j + 2]! * b[2]) as V3;
  }
  /** Its speeds told from `v` now: what it is asked keeps it flying as it does. */
  private goWith(v: V3) {
    const d = [v[0] - this.ref[0]!, v[1] - this.ref[1]!];
    if (Math.hypot(d[0]!, d[1]!) > 1) {
      const R = this.R,
        A = this.afcs;
      const l = Math.hypot(R[0]!, R[3]!) || 1;
      A.ahead -= (d[0]! * R[0]! + d[1]! * R[3]!) / l;
      A.place = null;
    }
    this.ref.set(v);
  }
  /** where what may strike is now: its rotor's middle and axis, its hull's and tail's points, its skids */
  private points() {
    const R = this.R;
    return {
      hub: this.at(this.K.hub),
      up: [R[2]!, R[5]!, R[8]!] as V3,
      frail: this.body.map((x) => ({ what: x.what, P: this.at(x.at) })),
      skids: this.K.skids.map((b) => this.at(b)),
      turning: this.state.heli.rotor.omega >= 6,
    };
  }
  /** What of it a solid is in, how far past what it bears [m] (under 0: twigs only); null: nothing. */
  private meet(c: Collider, it: ReturnType<HeliFlight["points"]>): { what: HeliLoss; deep: number } | null {
    const p = this.state.p;
    if (!boxHit(c.box, p[0]!, p[1]!, p[2]!, 8)) return null;
    const soft = c.mat === "foliage" ? DISC.clip : 0;
    let out: { what: HeliLoss; deep: number } | null = null;
    const put = (what: HeliLoss, d: number, bears: number) => {
      if (d > 0 && (!out || d - bears > out.deep)) out = { what, deep: d - bears };
    };
    if (it.turning) put("rotor", discDepth(c, it.hub, it.up, this.K.main.R), soft);
    for (const x of it.frail) put(x.what, pointDepth(c, x.P), x.what === "tail" ? soft : soft * 6);
    // (a skid beside a wall's top is against it, not on it)
    if (!soft) for (const P of it.skids) if (P[2] < c.box[5] - STEP_UP) put("hull", pointDepth(c, P), 0);
    return out;
  }
  /** Its blades, its hull, its tail against the solids. */
  private strike(m: number) {
    if (this.within) return;
    let twigs = false;
    const it = this.points();
    for (const c of this.solids) {
      const h = this.meet(c, it);
      if (!h) continue;
      if (h.deep > 0) return void this.lose(h.what, isTree(c) ? "tree" : "structure");
      twigs = true;
    }
    if (!twigs) return;
    // (leaves and twigs: they hold it back and shake it)
    this.twigs += STEP;
    const t = this.state.turn * 4;
    for (let k = 0; k < 3; k++) s_add(this.f, k, -0.35 * m * (this.state.v[k]! - this.ref[k]!));
    s_add(this.m, 0, 900 * Math.sin(t));
    s_add(this.m, 1, 1100 * Math.cos(t));
  }

  private antiTorque(o: HeliOut | null) {
    if (!o) return 0;
    const share = Math.max(o.nr, 0.3);
    const sigma = this.air(this.height()).rho / 1.225;
    return o.main / (share * this.K.main.omega) / this.K.fan.arm / this.K.fan.most / Math.max(sigma * share * share, 0.2);
  }

  /** What its sensors tell its control system. */
  sensed(): Sensed {
    const s = this.state,
      R = this.R;
    const heading = Math.atan2(R[0]!, R[3]!);
    const sh = Math.sin(heading),
      ch = Math.cos(heading);
    const ax = s.v[0]! - this.wind[0]!,
      ay = s.v[1]! - this.wind[1]!;
    const ve = s.v[0]! - this.ref[0]!,
      vn = s.v[1]! - this.ref[1]!;
    const o = this.out;
    const sigma = this.air(this.height()).rho / 1.225;
    const both = s.engines[0] && (s.engines[1] || this.K.engines === 1);
    const most = both
      ? Math.min(this.K.limits.takeoff, gasPower(this.K, "takeoff", sigma) / this.K.torque100)
      : Math.min(this.K.limits.oei2min, gasPower(this.K, "oei30s", sigma) / this.K.torque100);
    return {
      bank: Math.atan2(R[7]!, R[8]!),
      pitch: Math.asin(Math.min(Math.max(R[6]!, -1), 1)),
      heading,
      ...{ p: s.w[0]!, q: s.w[1]!, r: s.w[2]! },
      ahead: ve * sh + vn * ch,
      right: ve * ch - vn * sh,
      climb: s.v[2]!,
      air: ax * sh + ay * ch,
      slip: ax * ch - ay * sh,
      ...{ east: s.p[0]!, north: s.p[1]!, height: s.p[2]! },
      radar: (this.overGround() ?? Number.POSITIVE_INFINITY) + this.K.skids[0]![2],
      antiTorque: this.antiTorque(o),
      torque: o ? Math.max(o.torque[0], o.torque[1]) / most : 0,
      nr: o?.nr ?? 1,
      onGround: this.onGround,
      power: this.driven,
    };
  }

  /** an engine gives the rotor its power: fuel to burn, turning, on « flight » — at idle it carries nothing in the air (the EC130's grip
   *  turned back in flight: before 29 Dec 2026 it counted as an engine, no autorotation came) */
  get driven(): boolean {
    const s = this.state;
    return s.fuel > 0 && s.engines.some((on, k) => on && !s.idle[k]);
  }

  private step(u: Sticks) {
    const s = this.state;
    const R = quatToMatrix(s.q, this.R);
    const h = this.height();
    const { rho, a } = this.air(h);
    const asked = stepAfcs(this.afcs, this.sensed(), u, STEP);
    // (no hydraulics: the blades moved by the arms alone, slowly)
    if (this.helped >= 1) this.blades = asked;
    else {
      const most = (0.12 + 3 * this.helped) * STEP;
      const to = (now: number, x: number) => now + Math.min(Math.max(x - now, -most), most);
      const b = this.blades;
      this.blades = {
        ...{ collective: to(b.collective, asked.collective), fore: to(b.fore, asked.fore) },
        ...{ left: to(b.left, asked.left), pedal: to(b.pedal, asked.pedal) },
      };
    }
    const ax = s.v[0]! - this.wind[0]!,
      ay = s.v[1]! - this.wind[1]!,
      az = s.v[2]! - this.wind[2]!;
    const vel: V3 = [0, 1, 2].map((c) => R[c]! * ax + R[3 + c]! * ay + R[6 + c]! * az) as V3;
    const over = this.overGround();
    const o = (this.out = stepHeli(
      s.heli,
      {
        ...{ dt: STEP, rho, a, mass: this.mass, vel, rate: [s.w[0]!, s.w[1]!, s.w[2]!], ...this.blades },
        height: over ?? Number.POSITIVE_INFINITY,
        engines: s.fuel > 0 ? s.engines : [false, false],
        idle: s.idle,
        nr: askedNr(rho / 1.225),
        fan: this.fanDriven,
      },
      this.K,
    ));
    s.turn = (s.turn + o.nr * this.K.main.omega * STEP) % (2 * Math.PI);
    s.fan = (s.fan + o.nr * this.K.fan.omega * STEP) % (2 * Math.PI);
    const on = (s.engines[0] ? 1 : 0) + (s.engines[1] ? 1 : 0);
    s.fuel = Math.max(0, s.fuel - (o.shaft * DRINKS + IDLES * on) * STEP);
    // (deep in its own ring the wake comes and goes: it shakes, it falls — the same shake for the same flight)
    const shake = o.ring * 0.16 * o.thrust;
    const t = s.turn * 0.31 + s.fan * 0.017;
    const F = this.f,
      M = this.m;
    const m = this.mass;
    for (let k = 0; k < 3; k++)
      F[k] = R[3 * k]! * o.force[0] + R[3 * k + 1]! * o.force[1] + R[3 * k + 2]! * (o.force[2] - shake * (0.6 + 0.4 * Math.sin(7 * t)));
    F[2] = F[2]! - m * normalGravity(this.anchor.lat, h);
    M.set([o.moment[0] + shake * 0.12 * Math.sin(5 * t), o.moment[1] + shake * 0.15 * Math.cos(6.3 * t), o.moment[2]]);
    if (this.floats > 0) {
      const q = 0.5 * rho * FLOATS.area * this.floats * Math.hypot(ax, ay, az);
      F[0] = F[0]! - q * ax;
      F[1] = F[1]! - q * ay;
      F[2] = F[2]! - q * az;
    }
    this.contact(m);
    if (this.solids.length && !this.lost) this.strike(m);
    const held = this.afcs.place;
    if (held) this.afcs.place = [held[0] + this.ref[0]! * STEP, held[1] + this.ref[1]! * STEP];
    if (this.line)
      stepLine(
        this.line,
        {
          ...{ dt: STEP, p: s.p, v: s.v, R, w: s.w, wind: this.wind, rho, g: normalGravity(this.anchor.lat, h) },
          ...{ wash: 2 * o.down, ground: this.underLine },
        },
        F,
        M,
      );
    for (let k = 0; k < 3; k++) s.v[k] = s.v[k]! + (F[k]! / m) * STEP;
    const [I0, I1, I2] = this.K.inertia;
    const [p, q, r] = [s.w[0]!, s.w[1]!, s.w[2]!];
    s.w[0] = p + ((M[0]! - (I2 - I1) * q * r) / I0) * STEP;
    s.w[1] = q + ((M[1]! - (I0 - I2) * r * p) / I1) * STEP;
    s.w[2] = r + ((M[2]! - (I1 - I0) * p * q) / I2) * STEP;
    for (let k = 0; k < 3; k++) {
      s.p[k] = s.p[k]! + s.v[k]! * STEP;
      s.w[k] = Math.min(Math.max(s.w[k]!, -6), 6);
    }
    integrateAttitude(s.q, s.w[0]!, s.w[1]!, s.w[2]!, STEP);
  }

  /** the ground under what hangs: read once a frame where it is, as the craft's own */
  private readonly lineGround = { e: 0, n: 0, h: null as number | null };
  private readonly underLine = (e: number, n: number): number | null => {
    const G = this.lineGround;
    return G.h === null ? null : G.h + this.ground.gx * (e - G.e) + this.ground.gy * (n - G.n);
  };

  /** The ground under its skids — springs, dampers, rubbing —, and what must not touch it. */
  private contact(m: number) {
    const G = this.ground;
    this.onGround = this.floored = false;
    if (!G.known && !this.under) return;
    const s = this.state,
      R = this.R,
      F = this.f,
      M = this.m;
    const nl = Math.hypot(G.gx, G.gy, 1);
    const plain = [-G.gx / nl, -G.gy / nl, 1 / nl] as const;
    const n = plain;
    const at = (b: V3) => {
      const o = [0, 1, 2].map((j) => R[3 * j]! * b[0] + R[3 * j + 1]! * b[1] + R[3 * j + 2]! * b[2]) as V3;
      const P = [s.p[0]! + o[0], s.p[1]! + o[1], s.p[2]! + o[2]] as const;
      return { o, P, depth: G.known ? (G.h + G.gx * P[0] + G.gy * P[1] - P[2]) * n[2] : -1 };
    };
    for (let j = 0; j < this.K.skids.length; j++) {
      const b = this.K.skids[j]!;
      const X = at(b);
      const { o, P } = X;
      // (water bears its floats only)
      const afloat = this.wet;
      const wave = this.swell[j]!;
      let depth = !afloat ? X.depth : this.floats < 0.05 ? -1 : X.depth + wave.h + wave.v * this.tau;
      let n: readonly [number, number, number] = plain;
      let V = STILL;
      let bears = afloat;
      const S = this.stands[j];
      if (S) {
        const d = -(S.over + [0, 1, 2].reduce((a, q) => a + (P[q as 0 | 1 | 2] - S.at[q]! - S.v[q]! * this.tau) * S.n[q]!, 0));
        if (d > depth) {
          depth = d;
          n = S.n;
          V = S.v;
          bears = false;
          if (d > 0) this.floored = true;
        }
      }
      if (depth <= 0) {
        this.stick[j] = null;
        continue;
      }
      this.onGround = true;
      const k = (m * 9.81) / 4 / (bears ? FLOATS.sag / this.floats : SAG);
      const c = 0.7 * Math.sqrt((k * m) / 4);
      const w = s.w;
      const cb: V3 = [w[1]! * b[2] - w[2]! * b[1], w[2]! * b[0] - w[0]! * b[2], w[0]! * b[1] - w[1]! * b[0]];
      const v = [0, 1, 2].map((q) => s.v[q]! - V[q]! + R[3 * q]! * cb[0] + R[3 * q + 1]! * cb[1] + R[3 * q + 2]! * cb[2]);
      const vn = v[0]! * n[0] + v[1]! * n[1] + v[2]! * n[2] - (bears ? wave.v : 0);
      if (!this.stick[j]) {
        this.touch = Math.max(this.touch, -vn);
        const on = V !== STILL ? "ship" : n !== plain ? "structure" : afloat ? "water" : "ground";
        if (-vn > TOUCH.lost) return void this.lose("ground", on);
      }
      const fn = Math.max(0, k * depth - c * vn);
      const A = (this.stick[j] ??= Float64Array.of(P[0], P[1], P[2]));
      // (its hold on a deck goes with the deck; on the water it has none, it is only slowed)
      for (let q = 0; q < 3; q++) A[q] = bears ? P[q as 0 | 1 | 2] : A[q]! + V[q]! * STEP;
      const d = [P[0] - A[0]!, P[1] - A[1]!, P[2] - A[2]!];
      const dn = d[0]! * n[0] + d[1]! * n[1] + d[2]! * n[2];
      const rub = bears ? (m / 4) * FLOATS.drag : 0.6 * c;
      const ft = [0, 1, 2].map((q) => -0.6 * k * (d[q]! - dn * n[q]!) - rub * (v[q]! - vn * n[q]!));
      const l = Math.hypot(ft[0]!, ft[1]!, ft[2]!);
      if (!bears && l > MU * fn) {
        const g = l > 0 ? (MU * fn) / l : 0;
        for (let q = 0; q < 3; q++) {
          ft[q] = ft[q]! * g;
          A[q] = P[q as 0 | 1 | 2] + ft[q]! / (0.6 * k);
        }
      }
      const f = [0, 1, 2].map((q) => fn * n[q]! + ft[q]!) as V3;
      for (let q = 0; q < 3; q++) F[q] = F[q]! + f[q]!;
      const T = [o[1] * f[2] - o[2] * f[1], o[2] * f[0] - o[0] * f[2], o[0] * f[1] - o[1] * f[0]];
      for (let q = 0; q < 3; q++) M[q] = M[q]! + R[q]! * T[0]! + R[3 + q]! * T[1]! + R[6 + q]! * T[2]!;
    }
    if (!G.known) return;
    const wave = this.swell.reduce((a, w) => a + w.h + w.v * this.tau, 0) / this.swell.length;
    for (const x of this.K.frail) {
      if (x.what === "rotor" && s.heli.rotor.omega < 6) continue;
      // (in the water its hull goes under first)
      const bears = this.wet && x.what !== "rotor" ? FLOATS.under : 0.02;
      if (at(x.at).depth + wave > bears) return void this.lose(x.what, this.wet ? "water" : "ground");
    }
  }
  private lose(how: HeliLoss, by: Struck = "ground") {
    this.lost = how;
    this.struck = by;
    this.state.engines = [false, false];
  }

  /** The ground's height in its local frame [m], so far to its east and its north; null: not known */
  groundAt(east: number, north: number): number | null {
    const s = this.state;
    const g = cartToGeodetic(WGS84_A, WGS84_F, toEcef(this.anchor, [s.p[0]! + east, s.p[1]! + north, 0]));
    const h = this.probe(g.lat, g.lon);
    return h === null ? null : h - g.h;
  }
  /** A place [rad] from it: to its east, its north [m] */
  offsetTo(lat: number, lon: number): [number, number] {
    const P = geodeticToCart(WGS84_A, WGS84_F, lat, lon, this.anchor.h);
    const o = this.anchor.origin;
    const d = dirToLocal(this.anchor, [P[0] - o[0], P[1] - o[1], P[2] - o[2]]);
    return [d[0] - this.state.p[0]!, d[1] - this.state.p[1]!];
  }
  private refreshGround() {
    const s = this.state,
      G = this.ground;
    const h0 = this.groundAt(0, 0),
      hx = this.groundAt(PROBE_M, 0),
      hy = this.groundAt(0, PROBE_M);
    const L = this.line;
    if (L) Object.assign(this.lineGround, { e: s.p[0]! + L.r[0], n: s.p[1]! + L.r[1], h: this.floorAt(L.r[0], L.r[1], s.p[2]! + L.r[2]) });
    if (h0 === null || hx === null || hy === null) return void (G.known = false);
    G.known = true;
    G.gx = Math.min(Math.max((hx - h0) / PROBE_M, -1.5), 1.5);
    G.gy = Math.min(Math.max((hy - h0) / PROBE_M, -1.5), 1.5);
    G.h = h0 - G.gx * s.p[0]! - G.gy * s.p[1]!;
  }
  /** A finer relief come in under it is the world's doing, not a landing: standing, it follows it; over it, it is kept out of it. */
  private followGround(was: { h: number; gx: number; gy: number } | null) {
    const G = this.ground,
      s = this.state;
    if (!G.known) return;
    const now = G.h + G.gx * s.p[0]! + G.gy * s.p[1]!;
    const foot = -this.K.skids[0]![2] - SAG;
    if (!this.seated) {
      s.p[2] = now + foot;
      s.v.fill(0);
      this.seated = true;
      this.onGround = true;
      return;
    }
    if (!was) return;
    const before = was.h + was.gx * s.p[0]! + was.gy * s.p[1]!;
    const d = now - before;
    if (this.floored) return;
    if (this.onGround && Math.abs(d) > 1e-4 && Math.hypot(s.v[0]!, s.v[1]!) < 1) {
      s.p[2] = s.p[2]! + d;
      for (const a of this.stick) if (a) a[2] = a[2]! + d;
    } else if (s.p[2]! - now < foot - 0.25 && d > 0.2) s.p[2] = now + foot + 0.3;
  }
  private reanchor() {
    const s = this.state;
    const P = toEcef(this.anchor, s.p);
    const g = cartToGeodetic(WGS84_A, WGS84_F, P);
    // (the same height kept for its zero: the heights its system holds are told from it)
    const next = anchorAt(g.lat, g.lon, this.anchor.h);
    const dq = frameChange(this.anchor, next);
    const turn = quatToMatrix(dq, new Float64Array(9));
    const map = (v: ArrayLike<number>) => [0, 1, 2].map((r) => turn[3 * r]! * v[0]! + turn[3 * r + 1]! * v[1]! + turn[3 * r + 2]! * v[2]!);
    s.v.set(map(s.v));
    if (this.line) {
      this.line.r = map(this.line.r) as V3;
      this.line.v = map(this.line.v) as V3;
    }
    const q = qmul(dq, s.q, new Float64Array(4));
    const l = Math.hypot(q[0]!, q[1]!, q[2]!, q[3]!);
    s.q.set(q.map((x) => x / l));
    const A = this.afcs;
    if (A.place) A.place = [A.place[0] - s.p[0]!, A.place[1] - s.p[1]!];
    s.p.set([0, 0, g.h - this.anchor.h]);
    this.anchor = next;
    this.stick.fill(null);
    this.refreshGround();
  }

  /** Its height over the ellipsoid [m] */
  height() {
    return this.anchor.h + this.state.p[2]!;
  }
  /** its centre of gravity over the ground, the roof or the deck under it [m]; null: not known */
  overGround(): number | null {
    const G = this.ground,
      s = this.state;
    const g = G.known ? s.p[2]! - G.h - G.gx * s.p[0]! - G.gy * s.p[1]! : null;
    const f = this.floorOver();
    if (f === null) return g;
    const up = f - this.K.skids[0]![2];
    return g === null ? up : Math.min(g, up);
  }
  /** its skids over the roof or the deck under its middle [m] */
  private floorOver(): number | null {
    const U = this.under;
    if (!U) return null;
    const p = this.state.p;
    const P: V3 = [p[0]!, p[1]!, p[2]! + this.K.skids[0]![2]];
    return U.over + [0, 1, 2].reduce((a, q) => a + (P[q]! - U.at[q]! - U.v[q]! * this.tau) * U.n[q]!, 0);
  }
  /** The floor's height in its local frame [m] so far to its east and its north, for what is at `z` there: the ground, a roof, a deck. */
  floorAt(east: number, north: number, z = Number.POSITIVE_INFINITY, solids = this.solids): number | null {
    const p = this.state.p;
    const x = p[0]! + east,
      y = p[1]! + north;
    const g = this.groundAt(east, north);
    const roof = Number.isFinite(z) ? floorUnder(solids, x, y, z + STEP_UP) : roofFor(solids, x, y, g);
    const high = Number.isFinite(z) ? z : p[2]! + 80;
    const d = this.deckAt([x, y, high]);
    const top = Math.max(roof, d ? high - d.over / d.n[2] : Number.NEGATIVE_INFINITY);
    return g === null ? (Number.isFinite(top) ? top : null) : Math.max(g, top);
  }
  /** its place now: to the frame's own time, past its last whole step */
  position(): Vec3 {
    const { p, v } = this.state;
    const t = this.lost ? 0 : this.acc;
    return toEcef(this.anchor, [p[0]! + v[0]! * t, p[1]! + v[1]! * t, p[2]! + v[2]! * t]);
  }
  /** a direction or a velocity fixed to the Earth in its local frame */
  localOf(v: Vec3): V3 {
    return dirToLocal(this.anchor, v);
  }
  velocity(): Vec3 {
    return dirToEcef(this.anchor, this.state.v);
  }
  geodetic() {
    return cartToGeodetic(WGS84_A, WGS84_F, this.position());
  }
  /** a place from its centre of gravity [m: east, north, up] on the ellipsoid */
  geodeticAt(r: V3) {
    const p = this.state.p;
    return cartToGeodetic(WGS84_A, WGS84_F, toEcef(this.anchor, [p[0]! + r[0], p[1]! + r[1], p[2]! + r[2]]));
  }
  /** ahead, left, up in the local frame */
  localAxes(): [Vec3, Vec3, Vec3] {
    const R = this.R;
    return [0, 1, 2].map((c) => [R[c]!, R[3 + c]!, R[6 + c]!]) as [Vec3, Vec3, Vec3];
  }
  axes(): [Vec3, Vec3, Vec3] {
    return this.localAxes().map((x) => dirToEcef(this.anchor, x)) as [Vec3, Vec3, Vec3];
  }
  /** the blades' pitch now [rad], as the rotor was given it */
  pitch() {
    const b = this.blades;
    return {
      collective: this.K.pitch.low + (this.K.pitch.high - this.K.pitch.low) * b.collective,
      fore: b.fore * (b.fore > 0 ? this.K.pitch.fore : this.K.pitch.aft),
      left: b.left * this.K.pitch.side,
    };
  }
}
const s_add = (a: Float64Array, k: number, x: number) => {
  a[k] = a[k]! + x;
};
/** The standard atmosphere at a height [m] */
export function isaAir(h: number) {
  const T = 288.15 - 0.0065 * Math.min(Math.max(h, -500), 11_000);
  return { rho: (101_325 * (T / 288.15) ** 5.2559) / 287.05 / T, a: Math.sqrt(1.4 * 287.05 * T) };
}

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
import { integrateAttitude, quatToMatrix } from "../drone/dynamics";
import { cartToGeodetic, geodeticToCart, WGS84_A, WGS84_F } from "../system/ellipsoid";
import { type AfcsState, type Blades, freshAfcs, levelPitch, stepAfcs, type Sensed, type Sticks } from "./afcs";
import {
  FENESTRON,
  freshHeli,
  gasPower,
  type HeliOut,
  type HeliState,
  H145_MAIN,
  LIMITS,
  PITCH,
  stepHeli,
  TORQUE_100,
  type V3,
} from "./h145";
import { type Line, stepLine } from "./line";
import { INERTIA, trimHeli } from "./trim";

export const STEP = 1 / 240;
export const MAX_FRAME_S = 0.12;
const REANCHOR_M = 800;
/** the ground's slope read this far about it [m] */
const PROBE_M = 2;
/** its empty mass with its crew, a full tank [kg]; the fuel its engines drink [kg] a joule at the shaft, idling [kg/s] each */
export const EMPTY = 2090;
export const TANK = 723;
const DRINKS = 0.35 / 3.6e6;
const IDLES = 0.011;

/** Where it touches, from its centre of gravity: ahead, left, up [m] (assets/h145: the skids' tubes 1.37 m under it) */
export const SKIDS: readonly V3[] = [
  [2.1, 1.26, -1.37],
  [2.1, -1.26, -1.37],
  [-0.8, 1.26, -1.37],
  [-0.8, -1.26, -1.37],
];
/** what is not made to: its nose, its belly's tail end, the fin's foot, the stabiliser's tips, the rotor's tips (eight of its turn) */
export const FRAIL: readonly { at: V3; what: "hull" | "tail" | "rotor" }[] = [
  { at: [3.55, 0, -0.55], what: "hull" },
  { at: [-2.3, 0, -0.35], what: "hull" },
  { at: [-7.1, 0, -0.2], what: "tail" },
  { at: [-5.1, 1.3, 0.65], what: "tail" },
  { at: [-5.1, -1.3, 0.65], what: "tail" },
  ...Array.from({ length: 8 }, (_, k) => ({
    at: [0.09 + 5.4 * Math.cos((k * Math.PI) / 4), 5.4 * Math.sin((k * Math.PI) / 4), 1.75] as V3,
    what: "rotor" as const,
  })),
];
/** the skids' cross tubes: a sag of 4 cm under its weight, their damping, the rubbing of steel on the ground */
const SAG = 0.04;
const MU = 0.45;
/** how hard the skids may take the ground [m/s]: past the first they spread, past the second the craft is lost */
export const TOUCH = { hard: 3.2, lost: 6 };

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
  private readonly stick: (Float64Array | null)[] = SKIDS.map(() => null);
  private readonly f = new Float64Array(3);
  private readonly m = new Float64Array(3);
  private acc = 0;
  private seated = false;

  constructor(
    place: Placement,
    readonly probe: GroundProbe,
  ) {
    this.state = {
      ...{ p: new Float64Array(3), v: new Float64Array(3), q: Float64Array.of(1, 0, 0, 0), w: new Float64Array(3) },
      ...{
        heli: freshHeli(true),
        turn: 0.3,
        fan: 0,
        fuel: 360,
        engines: [true, true] as [boolean, boolean],
        idle: [false, false] as [boolean, boolean],
      },
    };
    this.place(place);
  }
  get mass() {
    return EMPTY + this.load + this.state.fuel;
  }

  /** On the ground at a place, at rest, its rotor turning at its speed. */
  place(at: Placement) {
    const s = this.state;
    const h = this.probe(at.lat, at.lon) ?? 0;
    this.anchor = anchorAt(at.lat, at.lon, h);
    s.p.set([0, 0, -SKIDS[0]![2] - SAG]);
    s.v.fill(0);
    s.w.fill(0);
    this.turnTo(at.heading, 0, 0);
    s.heli = freshHeli(true);
    s.engines = [true, true];
    s.idle = [false, false];
    Object.assign(this.afcs, freshAfcs(this.afcs.mode));
    this.lost = null;
    this.line = null;
    this.touch = 0;
    this.stick.fill(null);
    this.refreshGround();
    this.seated = this.ground.known;
    this.onGround = this.ground.known;
  }
  /** In the air at a place: `h` over the ellipsoid, its speed ahead [m/s] on its heading, balanced. False: it cannot fly so. */
  placeAir(at: Placement & { h: number }, ahead: number): boolean {
    const s = this.state;
    this.anchor = anchorAt(at.lat, at.lon, at.h);
    s.p.fill(0);
    s.w.fill(0);
    s.fuel = Math.max(s.fuel, 200);
    const t = trimHeli({ mass: this.mass, ...this.air(at.h), ahead, climb: 0 });
    if (!t) return false;
    this.turnTo(at.heading, -t.pitch, t.roll);
    s.v.set([ahead * Math.sin(at.heading), ahead * Math.cos(at.heading), 0]);
    s.heli = structuredClone(t.state);
    s.heli.rotor.omega = H145_MAIN.omega;
    s.engines = [true, true];
    this.lost = null;
    this.line = null;
    this.stick.fill(null);
    this.seated = true;
    this.onGround = false;
    this.touch = 0;
    Object.assign(this.afcs, freshAfcs(this.afcs.mode), {
      ...{ fore: t.fore, left: t.left, pedal: t.pedal - this.antiTorque(t.out), lever: t.collective, trimPitch: -t.pitch },
      ...{ ahead, right: 0, iPitch: -t.pitch - levelPitch(ahead), iBank: t.roll },
    });
    this.blades = { collective: t.collective, fore: t.fore, left: t.left, pedal: t.pedal };
    this.refreshGround();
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
    if (Math.hypot(this.state.p[0]!, this.state.p[1]!) > REANCHOR_M) this.reanchor();
    const was = this.ground.known ? { ...this.ground } : null;
    this.refreshGround();
    this.followGround(was);
    // (set down before its ground is known: it waits for it)
    if (!this.seated) return;
    this.acc += T;
    while (this.acc >= STEP && !this.lost) {
      this.acc -= STEP;
      this.step(sticks);
    }
  }

  private antiTorque(o: HeliOut | null) {
    if (!o) return 0;
    const share = Math.max(o.nr, 0.3);
    const sigma = this.air(this.height()).rho / 1.225;
    return o.main / (share * H145_MAIN.omega) / FENESTRON.arm / FENESTRON.most / Math.max(sigma * share * share, 0.2);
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
    const o = this.out;
    const sigma = this.air(this.height()).rho / 1.225;
    const both = s.engines[0] && s.engines[1];
    const most = both
      ? Math.min(LIMITS.takeoff, gasPower("takeoff", sigma) / TORQUE_100)
      : Math.min(LIMITS.oei2min, gasPower("oei30s", sigma) / TORQUE_100);
    return {
      bank: Math.atan2(R[7]!, R[8]!),
      pitch: Math.asin(Math.min(Math.max(R[6]!, -1), 1)),
      heading,
      ...{ p: s.w[0]!, q: s.w[1]!, r: s.w[2]! },
      ahead: s.v[0]! * sh + s.v[1]! * ch,
      right: s.v[0]! * ch - s.v[1]! * sh,
      climb: s.v[2]!,
      air: ax * sh + ay * ch,
      slip: ax * ch - ay * sh,
      ...{ east: s.p[0]!, north: s.p[1]!, height: s.p[2]! },
      radar: (this.overGround() ?? Number.POSITIVE_INFINITY) + SKIDS[0]![2],
      antiTorque: this.antiTorque(o),
      torque: o ? Math.max(o.torque[0], o.torque[1]) / most : 0,
      nr: o?.nr ?? 1,
      onGround: this.onGround,
    };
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
    const o = (this.out = stepHeli(s.heli, {
      ...{ dt: STEP, rho, a, mass: this.mass, vel, rate: [s.w[0]!, s.w[1]!, s.w[2]!], ...this.blades },
      height: over ?? Number.POSITIVE_INFINITY,
      engines: s.fuel > 0 ? s.engines : [false, false],
      idle: s.idle,
      nr: askedNr(rho / 1.225),
      fan: this.fanDriven,
    }));
    s.turn = (s.turn + o.nr * H145_MAIN.omega * STEP) % (2 * Math.PI);
    s.fan = (s.fan + o.nr * FENESTRON.omega * STEP) % (2 * Math.PI);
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
    this.contact(m);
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
    const [I0, I1, I2] = INERTIA;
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
    this.onGround = false;
    if (!G.known) return;
    const s = this.state,
      R = this.R,
      F = this.f,
      M = this.m;
    const nl = Math.hypot(G.gx, G.gy, 1);
    const n = [-G.gx / nl, -G.gy / nl, 1 / nl] as const;
    const k = (m * 9.81) / 4 / SAG;
    const c = 0.7 * Math.sqrt((k * m) / 4);
    const at = (b: V3) => {
      const o = [0, 1, 2].map((j) => R[3 * j]! * b[0] + R[3 * j + 1]! * b[1] + R[3 * j + 2]! * b[2]) as V3;
      const P = [s.p[0]! + o[0], s.p[1]! + o[1], s.p[2]! + o[2]] as const;
      return { o, P, depth: (G.h + G.gx * P[0] + G.gy * P[1] - P[2]) * n[2] };
    };
    for (let j = 0; j < SKIDS.length; j++) {
      const b = SKIDS[j]!;
      const { o, P, depth } = at(b);
      if (depth <= 0) {
        this.stick[j] = null;
        continue;
      }
      this.onGround = true;
      const w = s.w;
      const cb: V3 = [w[1]! * b[2] - w[2]! * b[1], w[2]! * b[0] - w[0]! * b[2], w[0]! * b[1] - w[1]! * b[0]];
      const v = [0, 1, 2].map((q) => s.v[q]! + R[3 * q]! * cb[0] + R[3 * q + 1]! * cb[1] + R[3 * q + 2]! * cb[2]);
      const vn = v[0]! * n[0] + v[1]! * n[1] + v[2]! * n[2];
      if (!this.stick[j]) {
        this.touch = Math.max(this.touch, -vn);
        if (-vn > TOUCH.lost) return void this.lose("ground");
      }
      const fn = Math.max(0, k * depth - c * vn);
      const A = (this.stick[j] ??= Float64Array.of(P[0], P[1], P[2]));
      const d = [P[0] - A[0]!, P[1] - A[1]!, P[2] - A[2]!];
      const dn = d[0]! * n[0] + d[1]! * n[1] + d[2]! * n[2];
      const ft = [0, 1, 2].map((q) => -0.6 * k * (d[q]! - dn * n[q]!) - 0.6 * c * (v[q]! - vn * n[q]!));
      const l = Math.hypot(ft[0]!, ft[1]!, ft[2]!);
      if (l > MU * fn) {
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
    for (const x of FRAIL) {
      if (x.what === "rotor" && s.heli.rotor.omega < 6) continue;
      if (at(x.at).depth > 0.02) return void this.lose(x.what);
    }
  }
  private lose(how: HeliLoss) {
    this.lost = how;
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
    if (L) Object.assign(this.lineGround, { e: s.p[0]! + L.r[0], n: s.p[1]! + L.r[1], h: this.groundAt(L.r[0], L.r[1]) });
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
    const foot = -SKIDS[0]![2] - SAG;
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
  /** its centre of gravity over the ground under it [m]; null: not known */
  overGround(): number | null {
    const G = this.ground,
      s = this.state;
    return G.known ? s.p[2]! - G.h - G.gx * s.p[0]! - G.gy * s.p[1]! : null;
  }
  position(): Vec3 {
    return toEcef(this.anchor, this.state.p);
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
      collective: PITCH.low + (PITCH.high - PITCH.low) * b.collective,
      fore: b.fore * (b.fore > 0 ? PITCH.fore : PITCH.aft),
      left: b.left * PITCH.side,
    };
  }
}
/** The standard atmosphere at a height [m] */
export function isaAir(h: number) {
  const T = 288.15 - 0.0065 * Math.min(Math.max(h, -500), 11_000);
  return { rho: (101_325 * (T / 288.15) ** 5.2559) / 287.05 / T, a: Math.sqrt(1.4 * 287.05 * T) };
}

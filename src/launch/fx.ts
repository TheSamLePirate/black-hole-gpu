// What a launch does to the air about its pad (docs/PLAN-NAVETTE-HELICOPTERES.md N6c, N6d): the flames, the smoke and the steam they
// throw out of the trench, over the deck and behind the vehicle, the water, the sparks, the ice. A vehicle says where its nozzles are and
// how hard they burn; the pad says where a flame goes in and comes out (a PadFlow): another rocket, another pad bring their own.
// Pure: no clock of its own, no drawing — launch/fx-renderer.ts draws what fxFrame gives. All in the pad's frame (layout.ts: e, n, u [m]).
//
// The smoke is two things. About the pad, puffs: each born where a flame comes out, thrown, slowed by the air it takes in, swelling, rising
// with its heat, carried by the wind — its place at any age a closed form, so a frame of any length gives the same cloud. Behind the
// vehicle, a trail: the way its boosters went, each point of it swelling and drifting on its own.
//
// Read on the films and photographs of the Shuttle's launches (NASA, public domain), not measured: the clouds' speeds, sizes and lives.
import { HOLES, MLP, TRENCH, trenchFloor, type V3 } from "./layout";

const D = Math.PI / 180;
const add = (a: V3, b: readonly number[], k = 1): V3 => [a[0] + b[0]! * k, a[1] + b[1]! * k, a[2] + b[2]! * k];
const len = (a: readonly number[]) => Math.hypot(a[0]!, a[1]!, a[2]!);

/** A flame's way out of the pad: where, which way, how fast, how wide; its smoke's own. */
export interface Vent {
  id: string;
  at: V3;
  /** half the opening's size along e, n, u [m] */
  half: V3;
  dir: V3;
  /** how far the directions spread about it [°], sideways and up */
  fan: [number, number];
  speed: number;
  /** an opening of the deck under the vehicle: what the way down cannot take comes back up through it, while it stands low */
  hole?: boolean;
}
export interface PadFlow {
  /** the boosters' flames' ways out, the main engines' */
  srb: readonly Vent[];
  ssme: readonly Vent[];
  /** the deck a rising flame falls on: its height, its half sizes */
  deck: { u: number; e: number; n: number };
  /** the water's nozzles on the deck: from where, towards where [m] */
  water: readonly { at: V3; to: V3 }[];
  /** the sparklers under the main engines */
  sparks: readonly V3[];
  /** where the water runs out of the pad — its place, half its width, which way along n —, how far round the vehicle its mist hangs [m] */
  drain: { at: V3; half: number; way: 1 | -1; round: number };
  /** how many solids, how many main engines lit at the ground are the whole of the vents' smoke */
  full: { srb: number; ssme: number };
  /** its clouds' size beside a Shuttle's (1) */
  size?: number;
  /** the colour of its flames' light on the smoke and on what stands about (the Shuttle's boosters') */
  fire?: readonly [number, number, number];
  /** the solids' trail beside a Shuttle booster's: its width; how far behind the nozzles it shows [m] (34) */
  trail?: { wide: number; behind: number };
  /** the ice's tank about the vehicle's foot: its radius, its axis along n, from how high, over how much [m] (the Shuttle's) */
  ice?: readonly [number, number, number, number];
}
const mid = (h: readonly number[], z: number): V3 => [(h[0]! + h[1]!) / 2, (h[2]! + h[3]!) / 2, z];
/** Launch Complex 39 under a Shuttle: the boosters' flames go north down the trench, the main engines' south; what the holes cannot take
 *  comes back up through them. The rainbirds: six nozzles 3.7 m high, their streams crossing over the holes. */
export const LC39_FLOW: PadFlow = {
  srb: [
    {
      id: "north",
      at: [0, TRENCH.north + 6, TRENCH.floor + 7],
      half: [TRENCH.half - 1.5, 5, 4],
      dir: [0, 1, 0.16],
      fan: [34, 16],
      speed: 78,
    },
    { id: "hole-w", at: mid(HOLES[0]!, MLP.top + 1), half: [2.5, 4, 0.5], dir: [-0.8, 0.35, 0.5], fan: [40, 20], speed: 26, hole: true },
    { id: "hole-e", at: mid(HOLES[1]!, MLP.top + 1), half: [2.5, 4, 0.5], dir: [0.8, 0.35, 0.5], fan: [40, 20], speed: 26, hole: true },
    { id: "under", at: [0, 18, 3], half: [18, 6, 2.5], dir: [0, 0.8, 0.25], fan: [85, 12], speed: 34 },
  ],
  ssme: [{ id: "south", at: [0, TRENCH.south - 1, 1.5], half: [TRENCH.half - 1.5, 3, 1.5], dir: [0, -1, 0.42], fan: [24, 14], speed: 52 }],
  deck: { u: MLP.top, e: MLP.halfE, n: MLP.halfN },
  water: [
    { at: [-17, 13, MLP.top + 3.7], to: [-5.5, 6, MLP.top] },
    { at: [17, 13, MLP.top + 3.7], to: [5.5, 6, MLP.top] },
    { at: [-18, -2, MLP.top + 3.7], to: [-3, 1, MLP.top] },
    { at: [18, -2, MLP.top + 3.7], to: [3, 1, MLP.top] },
    { at: [-15, -18, MLP.top + 3.7], to: [-2, -7, MLP.top] },
    { at: [15, -18, MLP.top + 3.7], to: [2, -7, MLP.top] },
  ],
  sparks: [
    [-4.2, -9.2, MLP.top - 1],
    [4.2, -9.2, MLP.top - 1],
    [-4.2, -1.2, MLP.top - 1],
    [4.2, -1.2, MLP.top - 1],
  ],
  drain: { at: [0, TRENCH.south + 6, trenchFloor(TRENCH.south + 6) + 2], half: TRENCH.half, way: -1, round: 15 },
  full: { srb: 2, ssme: 3 },
};

/** A puff: born at `at`, thrown at `v`. */
export interface Puff {
  at: V3;
  v: V3;
  born: number;
  /** the time the air takes to stop it [s] */
  tau: number;
  /** its radius at birth, what it gains at once, then a second to the power 0.7 [m] */
  r0: number;
  r1: number;
  k: number;
  /** how high its heat lifts it [m], in what time [s] */
  rise: number;
  tr: number;
  /** its extinction at birth [1/m], how long it lasts [s] */
  sig: number;
  life: number;
  /** how it glows at birth (0…1), how white it is (0: a booster's smoke, 1: steam) */
  heat: number;
  steam: number;
  seed: number;
}
export interface PuffNow {
  p: V3;
  v: V3;
  r: number;
  sig: number;
  heat: number;
  steam: number;
  seed: number;
}

/** A point of the trail: where the flame ended there, when; the arc's length so far; how much smoke. */
export interface TrailPoint {
  p: V3;
  born: number;
  s: number;
  k: number;
  /** the air's pressure over the sea's there: thinner, the smoke is wider at once */
  air: number;
  /** its width beside a Shuttle booster's (1) */
  w?: number;
}

/** A nozzle burning: its exit, the way of its flame, its exit's radius, its level (0…1). */
export interface Flame {
  at: V3;
  dir: V3;
  r: number;
  level: number;
  /** a solid booster's, a main engine's, a separation motor's (its age then [s]: its smoke outlives it); a small solid's (a Castor IVA), a
   *  kerosene engine's */
  kind: "srb" | "ssme" | "sep" | "castor" | "kero";
  age?: number;
  /** a kerosene engine's thrust over one of the Atlas's boosters' (920 kN) */
  size?: number;
}
/** a solid: opaque, near white, its smoke thick */
const solid = (f: Flame) => f.kind === "srb" || f.kind === "castor";
const liquid = (f: Flame) => f.kind === "ssme" || f.kind === "kero";
/** The cloud a vehicle gathers about it at the speed of sound: the moist air chilled where the flow speeds round its shoulders — a collar,
 *  open behind. Where it starts, the way of the flow, its radii there and at its end, its length [m]; how dense (0 … 1). */
export interface Collar {
  at: V3;
  dir: V3;
  r0: number;
  r1: number;
  length: number;
  level: number;
}
export interface FxInput {
  /** the effects' own clock [s]: it only goes on */
  t: number;
  /** the vehicle still on its posts */
  standing: boolean;
  deluge: boolean;
  sparks: boolean;
  flames: readonly Flame[];
  /** the wind at 10 m, on the pad's axes [m/s] */
  wind: V3;
  /** the air's pressure at the vehicle, over the sea's (0…1) */
  air: number;
  collars?: readonly Collar[];
}

/** How much of that cloud there is at Mach `m`, in air of this pressure: from 0.92, most about 1, gone by 1.12; the moist air is low down —
 *  little of it over eleven kilometres. (Its place and its life read on the films: a flickering second or five.) */
export function vapourAt(m: number, air: number): number {
  const s = (a: number, b: number, x: number) => {
    const u = Math.min(Math.max((x - a) / (b - a), 0), 1);
    return u * u * (3 - 2 * u);
  };
  return s(0.92, 0.985, m) * (1 - s(1.03, 1.12, m)) * s(0.2, 0.38, air);
}
/** A separation motor's thrust over its full one, `t` seconds from its ignition: two thirds of a second, then its tail. */
export const kickAt = (t: number): number => (t < 0 || t > 1.05 ? 0 : t < 0.03 ? t / 0.03 : t < 0.68 ? 1 : ((1.05 - t) / 0.37) ** 1.5);
/** its smoke is seen this long [s] */
export const KICK_SEEN = 2.6;

/** A flame's length and end's radius: full and slender in thick air, long, wide and faint in thin. */
export function flameShape(f: Flame, air: number): { len: number; r1: number } {
  const thin = Math.min(1 / Math.sqrt(Math.max(air, 0.004)), 9);
  if (f.kind === "sep") return { len: 13 * Math.min(0.6 + 0.4 * thin, 2) * Math.sqrt(f.level), r1: 1.6 * Math.min(thin, 4) };
  // (read on the photographs of SOHO's launch, KSC-95PC-1746 to 1748, the rocket's width for a rule)
  if (f.kind === "castor") return { len: 36 * Math.min(0.6 + 0.4 * thin, 2.2) * Math.sqrt(f.level), r1: 2.7 * Math.min(thin, 7) };
  if (f.kind === "kero") {
    const k = Math.sqrt(f.size ?? 1);
    return { len: 34 * k * Math.min(0.6 + 0.4 * thin, 2.4) * Math.sqrt(f.level), r1: 2.1 * k * Math.min(thin, 8) };
  }
  return f.kind === "srb"
    ? { len: 105 * Math.min(0.6 + 0.4 * thin, 2.2) * Math.sqrt(f.level), r1: 7.5 * Math.min(thin, 7) }
    : { len: 30 * Math.min(0.7 + 0.3 * thin, 2) * Math.sqrt(f.level), r1: 1.9 * Math.min(thin, 7) };
}
/** Its light seen from the side, from afar [cd]: its luminance over its section. */
export const flameLight = (f: Flame, air: number): number =>
  // (a Castor's thrust: a twenty-ninth of a Shuttle booster's, its section a ninth; kerosene's soot, bright and yellower)
  f.kind === "castor"
    ? 6e7 * f.level * Math.min(flameShape(f, air).len / 36, 1.6)
    : f.kind === "kero"
      ? 2.6e7 * (f.size ?? 1) * f.level * (0.15 + 0.85 * Math.sqrt(air))
      : // (four small motors, a thirtieth of a booster's thrust)
        f.kind === "sep"
        ? 1.8e7 * f.level
        : f.kind === "srb"
          ? 5.5e8 * f.level * Math.min(flameShape(f, air).len / 105, 1.6)
          : 6e6 * f.level;

/** a pad's floodlights on it and on the vehicle [lux] */
export const FLOOD_LUX = 400;

/** How far the exposure may give under the scene's own for a launch's flame (a ratio), from the light falling there without it (1: the
 *  noon's, some 100 000 lux): by a day of 3 000 lux and more two thirds of a stop, at night — three lux — five stops, evenly by the light's
 *  magnitude between them. (One step at three lux before 27 Dec 2026: at dawn, the day's rule under a dim sky, the stack lit by its boosters
 *  burnt to white and its tank to a flat red.) */
export function flameGive(light: number): number {
  const [day, night] = [3e-2, 3e-5];
  const t = Math.min(Math.max(Math.log(day / Math.max(light, 1e-12)) / Math.log(day / night), 0), 1);
  return 1.6 * 25 ** t;
}
/** how far from a flame what it lights is exposed for [m]; from this far on the launch is a small part of the picture */
const LIT_AT = 450;
const SMALL_AT = 5000;
/** The light a camera looking at the flames exposes for [lux]: what falls on the smoke and the pad about them, less as the launch grows
 *  small in the picture; none of it looking elsewhere. A night launch exposed for the night was a white shape on a white sea. */
export function flameExposure(flames: readonly Flame[], air: number, eye: readonly number[], fwd: readonly number[], flood = 0): number {
  let E = 0;
  // (the pad's floodlights, the vehicle in them: half of theirs)
  if (flood > 0) {
    const v = [-eye[0]!, -eye[1]!, 40 - eye[2]!];
    const r = Math.max(len(v), 1);
    const c = (v[0]! * fwd[0]! + v[1]! * fwd[1]! + v[2]! * fwd[2]!) / r;
    E += (0.5 * flood * Math.min(Math.max((c - 0.5) / 0.25, 0), 1)) / Math.max(r / 1500, 1) ** 2;
  }
  for (const f of flames) {
    if (!(f.level > 0.02)) continue;
    const v = f.at.map((x, i) => x - eye[i]!);
    const r = Math.max(len(v), 1);
    const c = (v[0]! * fwd[0]! + v[1]! * fwd[1]! + v[2]! * fwd[2]!) / r;
    const seen = Math.min(Math.max((c - 0.5) / 0.25, 0), 1);
    E += (seen * flameLight(f, air)) / (LIT_AT * Math.max(r / SMALL_AT, 1)) ** 2;
  }
  return E;
}

/** a cloud longer than this is let go oldest first */
export const MAX_PUFFS = 900;
export const MAX_TRAIL = 1200;
const TICK = 0.05;
/** the last of the cloud [s] */
const LAST = 260;

/** the same number in 0…1 for the same seed */
export const rnd = (i: number) => {
  const x = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};

/** the wind at a height [m/s]: stronger and veering to the right as it leaves the ground's friction (a neutral day: the seventh root to
 *  600 m, then a slow rise to the tropopause) */
export function windAloft(w10: readonly number[], h: number): V3 {
  const z = Math.max(h, 10);
  const k = (Math.min(z, 600) / 10) ** (1 / 7) * (1 + 1.6 * Math.min(Math.max(z - 600, 0) / 10_000, 1));
  const a = -25 * D * Math.min(z / 1500, 1);
  const [c, s] = [Math.cos(a) * k, Math.sin(a) * k];
  return [w10[0]! * c - w10[1]! * s, w10[0]! * s + w10[1]! * c, 0];
}

/** A puff at a time, over a ground's height; null: not born, or gone. */
export function puffAt(q: Puff, t: number, wind: readonly number[], ground: (e: number, n: number) => number): PuffNow | null {
  const a = t - q.born;
  if (a < 0 || a > q.life) return null;
  const e = 1 - Math.exp(-a / q.tau);
  const r = q.r0 + q.r1 * (1 - Math.exp(-a / 1.6)) + q.k * a ** 0.7;
  const up = q.rise * (1 - Math.exp(-((a / q.tr) ** 1.4)));
  // (carried by the wind once the air has slowed it)
  const carried = a - q.tau * e;
  const W = windAloft(wind, 30 + up);
  const p: V3 = [
    q.at[0] + q.v[0] * q.tau * e + W[0] * carried,
    q.at[1] + q.v[1] * q.tau * e + W[1] * carried,
    q.at[2] + q.v[2] * q.tau * e + up,
  ];
  p[2] = Math.max(p[2], ground(p[0], p[1]) + 0.5 * r);
  const f = Math.exp(-a / q.tau);
  const lift = ((q.rise * 1.4) / q.tr) * (a / q.tr) ** 0.4 * Math.exp(-((a / q.tr) ** 1.4));
  // (it keeps its water as it swells — not its volume's share: the air it takes in is damp —; it dries out at its end)
  const dry = 1 - Math.min(Math.max((a - 0.45 * q.life) / (0.55 * q.life), 0), 1) ** 1.5;
  return {
    p,
    v: [q.v[0] * f + W[0] * e, q.v[1] * f + W[1] * e, q.v[2] * f + lift],
    r,
    sig: q.sig * (q.r0 / r) ** 1.25 * dry * Math.min(1, a / 0.12),
    heat: q.heat * Math.exp(-a / 0.45),
    steam: q.steam,
    seed: q.seed,
  };
}

/** the trail's radius and extinction at an age: a flame's width at first, then the turbulence of the wake */
export function trailAt(q: TrailPoint, t: number): { r: number; sig: number } {
  const a = Math.max(t - q.born, 0);
  const wide = Math.min(1 / Math.sqrt(Math.max(q.air, 0.02)), 4);
  const r = (7 + 9 * (1 - Math.exp(-a / 0.6)) + 8.5 * a ** 0.62) * wide * (q.w ?? 1);
  // (forming out of the flame in a quarter of a second; dried out within minutes)
  const form = Math.min(a / 0.25, 1);
  const dry = Math.max(1 - a / LAST, 0) ** 1.2;
  return { r, sig: (q.k * form * dry * 6.5) / r ** 1.25 };
}

export class LaunchFx {
  puffs: Puff[] = [];
  trail: TrailPoint[] = [];
  /** the clock now [s] */
  t = -1e9;
  input: FxInput | null = null;
  /** when the water and the sparklers were opened, and closed (null: never, or still on) */
  water: { from: number; to: number | null } | null = null;
  spark: { from: number; to: number | null } | null = null;
  /** when the main engines first lit: what falls off the tank is shaken loose then */
  shaken: number | null = null;
  /** the vehicle's foot's height as it stood [m] */
  foot = 0;
  private due = 0;
  private n = 0;
  private arc = 0;
  /** the last point let go, between two of the trail */
  private lastAt: V3 | null = null;

  constructor(
    readonly flow: PadFlow,
    readonly ground: (e: number, n: number) => number,
  ) {}

  /** nothing left to draw */
  get still() {
    return !this.puffs.length && !this.trail.length && !this.water && !this.spark && !this.input?.flames.some((f) => f.level > 0);
  }

  /** `dt` seconds on: what is born of the flames as they are now. */
  step(I: FxInput, dt: number) {
    this.t = I.t;
    this.input = I;
    const gate = (w: { from: number; to: number | null } | null, on: boolean, tail: number) =>
      on ? (w && w.to === null ? w : { from: I.t, to: null }) : w && w.to === null ? { ...w, to: I.t } : w && I.t > w.to! + tail ? null : w;
    this.water = gate(this.water, I.deluge, 3);
    this.spark = gate(this.spark, I.sparks, 1.5);
    const lit = I.flames.filter((f) => f.level > 0.02);
    const srb = lit.filter(solid),
      ssme = lit.filter(liquid);
    if (I.standing && I.flames.length) this.foot = Math.min(...I.flames.map((f) => f.at[2]));
    if (ssme.length && this.shaken === null) this.shaken = I.t;
    else if (I.standing && !ssme.length) this.shaken = null;
    if (dt <= 0) return;
    this.due += Math.min(dt, 2);
    while (this.due >= TICK) {
      this.due -= TICK;
      const born = I.t - this.due;
      // (a tick's births: the same whatever the frames it falls in)
      if (ssme.length) this.exhaust(ssme, this.flow.ssme, born, 1);
      if (srb.length) this.exhaust(srb, this.flow.srb, born, 0);
      if (I.deluge && I.standing && this.n % 5 === 0) this.mist(born);
      this.n++;
    }
    if (srb.length) this.wake(srb, I);
    this.puffs = this.puffs.filter((q) => I.t - q.born < q.life);
    if (this.puffs.length > MAX_PUFFS) this.puffs.splice(0, this.puffs.length - MAX_PUFFS);
    this.trail = this.trail.filter((q) => I.t - q.born < LAST);
    if (this.trail.length > MAX_TRAIL) this.trail.splice(0, this.trail.length - MAX_TRAIL);
  }

  /** The smoke of flames going down through the pad, or falling on it from above. `steam`: how white. */
  private exhaust(F: readonly Flame[], vents: readonly Vent[], born: number, steam: number) {
    const n = this.n;
    const level = F.reduce((a, f) => a + f.level, 0) / (steam ? this.flow.full.ssme : this.flow.full.srb);
    const foot = F.reduce((a, f) => add(a, f.at, 1 / F.length), [0, 0, 0] as V3);
    const aim = F.reduce((a, f) => add(a, f.dir, 1 / F.length), [0, 0, 0] as V3);
    if (aim[2] > -0.3) return;
    const h = foot[2] - this.flow.deck.u;
    const down = this.down(foot[2]);
    vents.forEach((V, i) => {
      // (the openings of the deck breathe one tick in two)
      if (i && (n + i) % 2) return;
      const k = down * level * (V.hole ? Math.max(1 - Math.abs(h - 12) / 30, 0) : 1);
      if (k < 0.03) return;
      const s = n * 7 + i * 131 + (steam ? 5000 : 0);
      const yaw = (rnd(s) - 0.5) * 2 * V.fan[0] * D,
        lift = (rnd(s + 1) - 0.35) * 2 * V.fan[1] * D;
      const az = Math.atan2(V.dir[1], V.dir[0]) + yaw,
        el = Math.asin(V.dir[2] / len(V.dir)) + lift;
      const speed = V.speed * (0.62 + 0.55 * rnd(s + 2)) * Math.sqrt(k);
      const big = V.speed / 78;
      const z = this.flow.size ?? 1;
      this.puffs.push({
        at: [
          V.at[0] + (rnd(s + 3) * 2 - 1) * V.half[0],
          V.at[1] + (rnd(s + 4) * 2 - 1) * V.half[1],
          V.at[2] + (rnd(s + 5) * 2 - 1) * V.half[2],
        ],
        v: [Math.cos(az) * Math.cos(el) * speed, Math.sin(az) * Math.cos(el) * speed, Math.sin(el) * speed],
        born,
        tau: 2.4 + 1.6 * rnd(s + 6),
        r0: (4 + 3.5 * big) * z,
        r1: (9 + 9 * rnd(s + 7)) * (0.45 + 0.55 * big) * z,
        k: (4 + 3.6 * rnd(s + 8)) * (steam ? 0.62 : 1) * z,
        rise: (steam ? 55 : 80) * (0.4 + 1.3 * rnd(s + 9)) * z,
        tr: 13 + 12 * rnd(s + 10),
        sig: (steam ? 0.34 : 0.62) * Math.sqrt(k),
        life: (steam ? 55 : 130) * (0.6 + 0.8 * rnd(s + 11)),
        heat: steam ? 0.12 : 0.9,
        steam,
        seed: rnd(s + 12),
      });
    });
    // the flame falling on the deck and the ground as the vehicle leaves: rolled out all round
    const fall = level * Math.exp(-Math.max(h - 20, 0) / 85) * Math.min(Math.max((h - 3) / 14, 0), 1) * (steam ? 0.35 : 1);
    if (fall < 0.06 || (steam && n % 3)) return;
    const s = n * 13 + 90_000;
    // (where it meets the pad: along its way down)
    const drop = (foot[2] - this.flow.deck.u) / Math.max(-aim[2], 0.3);
    const hit: V3 = [foot[0] + aim[0] * drop, foot[1] + aim[1] * drop, 0];
    const onDeck = Math.abs(hit[0]) < this.flow.deck.e + 4 && Math.abs(hit[1]) < this.flow.deck.n + 4;
    const az = rnd(s) * 2 * Math.PI;
    const from = onDeck && rnd(s + 1) < 0.45 ? this.flow.deck.u + 1 : this.ground(hit[0], hit[1]) + 3;
    const z = this.flow.size ?? 1;
    const out = (from > 5 ? 9 : 16) * z;
    const speed = (30 + 38 * rnd(s + 2)) * Math.sqrt(fall) * z;
    this.puffs.push({
      at: [hit[0] + Math.cos(az) * out, hit[1] + Math.sin(az) * out, from],
      v: [Math.cos(az) * speed, Math.sin(az) * speed, speed * (0.06 + 0.2 * rnd(s + 3))],
      born,
      tau: 2 + 1.5 * rnd(s + 4),
      r0: 6 * z,
      r1: (9 + 9 * rnd(s + 5)) * z,
      k: (3.8 + 3.4 * rnd(s + 6)) * z,
      rise: 70 * (0.3 + 1.2 * rnd(s + 7)) * z,
      tr: 14 + 12 * rnd(s + 8),
      sig: 0.5 * Math.sqrt(fall),
      life: 110 * (0.6 + 0.8 * rnd(s + 9)),
      heat: 0.7,
      steam: steam || 0.25,
      seed: rnd(s + 10),
    });
  }

  /** the water's own mist, out of the trench's south end and round the deck */
  private mist(born: number) {
    const s = this.n * 3 + 40_000;
    const out = rnd(s) < 0.5;
    const D = this.flow.drain;
    const e = (rnd(s + 1) * 2 - 1) * (out ? D.half : D.round),
      n = out ? D.at[1] : (rnd(s + 2) * 2 - 1) * D.round;
    this.puffs.push({
      at: [e, n, out ? D.at[2] : this.flow.deck.u + 1],
      v: [(rnd(s + 3) - 0.5) * 4, out ? 5 * D.way : (rnd(s + 4) - 0.5) * 4, 2],
      born,
      tau: 1.2,
      r0: 2.2,
      r1: 3.5,
      k: 0.9,
      rise: 5,
      tr: 6,
      sig: 0.12,
      life: 9,
      heat: 0,
      steam: 1,
      seed: rnd(s + 5),
    });
  }

  /** The trail left behind the boosters: where their flames end, a point every few metres of the way. */
  private wake(F: readonly Flame[], I: FxInput) {
    const foot = F.reduce((a, f) => add(a, f.at, 1 / F.length), [0, 0, 0] as V3);
    const aim = F.reduce((a, f) => add(a, f.dir, 1 / F.length), [0, 0, 0] as V3);
    const level = F.reduce((a, f) => a + f.level, 0) / F.length;
    // (the smoke shows some way behind the nozzles: under it the flame hides it)
    const at = add(foot, aim, this.flow.trail?.behind ?? 34);
    const w = this.flow.trail && { w: this.flow.trail.wide };
    // (the first of it above the pad's own cloud)
    if (at[2] < this.ground(at[0], at[1]) + 10) return;
    const from = this.lastAt;
    if (!from) {
      this.lastAt = at;
      this.trail.push({ p: at, born: I.t, s: 0, k: level, air: I.air, ...w });
      return;
    }
    const d = Math.hypot(at[0] - from[0], at[1] - from[1], at[2] - from[2]);
    const gap = 5 / Math.sqrt(Math.max(I.air, 0.05));
    if (d < gap) return;
    // (a long frame: the way cut in even steps, their times with it)
    const m = Math.min(Math.ceil(d / (gap * 2)), 24);
    const t0 = this.trail.length ? this.trail[this.trail.length - 1]!.born : I.t;
    for (let i = 1; i <= m; i++) {
      const u = i / m;
      this.trail.push({
        p: add(from, [at[0] - from[0], at[1] - from[1], at[2] - from[2]], u),
        born: t0 + (I.t - t0) * u,
        s: this.arc + d * u,
        k: level,
        air: I.air,
        ...w,
      });
    }
    this.arc += d;
    this.lastAt = at;
  }

  /** The trail's points now, drifted by their own wind, thinned where it is wide: from the oldest to the newest. */
  trailNow(max = 220): { p: V3; r: number; sig: number; s: number; age: number }[] {
    const out: { p: V3; r: number; sig: number; s: number; age: number }[] = [];
    const w = this.input?.wind ?? [0, 0, 0];
    const T = this.trail;
    // (as many as asked at most: the step grows with the trail)
    let thin = 0.3;
    for (let pass = 0; pass < 8; pass++) {
      out.length = 0;
      let last = -1e9;
      for (let i = 0; i < T.length; i++) {
        const q = T[i]!;
        const { r, sig } = trailAt(q, this.t);
        if (q.s - last < thin * r && i < T.length - 1) continue;
        last = q.s;
        const a = this.t - q.born;
        const W = windAloft(w, q.p[2]);
        // (the wake's own turbulence: a slow wander, wider with age)
        const wob = Math.min(a, 90) * 0.14;
        const p: V3 = [
          q.p[0] + W[0] * a + wob * Math.sin(q.s / 61 + 1.3) + 0.5 * wob * Math.sin(q.s / 23),
          q.p[1] + W[1] * a + wob * Math.cos(q.s / 53 + 0.4) + 0.5 * wob * Math.sin(q.s / 27 + 2),
          q.p[2] + 0.25 * wob * Math.sin(q.s / 41),
        ];
        out.push({ p, r, sig, s: q.s, age: a });
      }
      if (out.length <= max) break;
      thin *= 1.5;
    }
    return out;
  }

  /** Where the flames' light comes from now, and how much [cd], the strongest first (eight at most): along each flame, and out of the pad
   *  where the boosters' come back into the open — the trench's mouth, the holes of the deck —, while they still go down it. */
  lights(): [number, number, number, number][] {
    const I = this.input;
    const out: [number, number, number, number][] = [];
    if (!I) return out;
    let deep = 0;
    for (const f of I.flames) {
      if (!(f.level > 0.02)) continue;
      const { len: l } = flameShape(f, I.air);
      const cd = flameLight(f, I.air);
      const at = solid(f) ? [0.16, 0.5] : [0.25];
      for (const u of at) {
        const p = add(f.at, f.dir, l * u);
        out.push([p[0], p[1], Math.max(p[2], 2), cd / at.length]);
      }
      if (solid(f) && f.dir[2] < -0.3) deep += cd * this.down(f.at[2]);
    }
    if (deep > 0) {
      const V = this.flow.srb[0]!;
      const mouth = add(V.at, V.dir, 14);
      out.push([mouth[0], mouth[1], mouth[2] + 6, 0.35 * deep]);
      const holes = this.flow.srb.filter((q) => q.hole);
      const m = holes.reduce((a, q) => add(a, q.at, 1 / holes.length), [0, 0, 0] as V3);
      if (holes.length) out.push([m[0], m[1], m[2] + 9, 0.3 * deep]);
    }
    return out.sort((a, b) => b[3] - a[3]).slice(0, 8);
  }
  /** how much of a flame from this height still goes down the holes: all of it standing, none from three lengths of the boosters' */
  private down(u: number) {
    return Math.max(1 - Math.max(u - this.flow.deck.u - 4, 0) / 55, 0);
  }

  /** Everything gone: the count begun again, another flight. */
  clear() {
    this.puffs = [];
    this.trail = [];
    this.water = this.spark = null;
    this.shaken = null;
    this.input = null;
    this.t = -1e9;
    this.due = this.n = this.arc = 0;
    this.lastAt = null;
  }
}

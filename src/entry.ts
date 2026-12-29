// An entry into a planet's air, predicted and guided: the craft as a point mass with its own
// aerodynamics (aero.ts) at a held angle of attack, its lift banked about its motion — integrated
// (RK4) through the air to the handover (slow enough for the last phase: the glide to the runway, or
// the engines' landing), or to the ground. Then:
//   · the guidance (predictor–corrector, as the Shuttle's and Apollo's descendants fly): the bank's
//     size sets the downrange — more bank, less lift up, a deeper, shorter fall; its side the
//     crossrange, reversed when the place drifts past a deadband narrowing with the speed;
//   · the deorbit: when and how hard to brake from an orbit so that the entry ends over a place —
//     the burn's time scanned over the coming orbits, the pass whose ground track comes nearest the
//     place chosen, the time refined until the downrange closes.
// Any frame centred on the body (our side: the home axes, not turning; Gargantua's worlds: their
// turning frames), given by its gravity (with the frame's own terms) and the air's velocity; SI.

import {
  aeroForces,
  airAt,
  airTop,
  coldSkin,
  heatStep,
  type AeroOut,
  type Atmosphere,
  type Thermal,
  type V3,
  type VesselAero,
} from "./aero";
import { G0 } from "./units";
import type { VesselId } from "./vessels";
import { add, cross, dot, len, scale } from "./math/vec3";

const unit = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** The height over a body's figure at x [m]. */
export const heightOf = (env: EntryEnv, x: V3): number => (env.alt ? env.alt(x) : len(x) - env.R);

/** A body and its frame (body-centred, SI). */
export interface EntryEnv {
  /** the surface's radius [m] (the relief left to the last phase; the Earth's: its equator's) */
  R: number;
  /** the height over the figure at x [m] (the Earth's ellipsoid; none: a sphere of radius R) */
  alt?: (x: V3) => number;
  /** geodetic vertical in this frame; omitted for a sphere */
  normal?: (x: V3) => V3;
  /** radius along a direction at height h; omitted for a sphere */
  radiusAtHeight?: (direction: V3, h: number) => number;
  atm: Atmosphere | null;
  /** gravity and the frame's own accelerations at (x, v) [m/s²] */
  gravity: (x: V3, v: V3) => V3;
  /** the air's (the ground's) velocity at x [m/s] */
  ground: (x: V3) => V3;
  /** where a place fixed on the ground (its position now [m]) is dt seconds on, in the frame */
  carry: (p: V3, dt: number) => V3;
  /** the coast as the flight flies it (our side: the rails, the thin air's drag, the Moon's and the Sun's
   *  pulls), from a state t seconds on from the frame's time, over dt ≥ 0 seconds; none: `gravity`'s */
  coast?: (s: EntryState, t: number, dt: number) => EntryState;
}

/** The craft: its aerodynamics, mass [kg], the angle of attack held [rad]. */
export interface EntryCraft {
  aero: VesselAero;
  mass: number;
  alpha: number;
}

export interface EntryState {
  x: V3;
  v: V3;
}

/** The attitude for an angle of attack and a bank about the motion through the air: the ship's axes
 *  (x left, y up, z the nose) in the frame. Bank > 0: the lift to the right. */
export function attitudeFor(x: V3, va: V3, alpha: number, bank: number, normal?: V3): [V3, V3, V3] {
  const vh = unit(va);
  const up = normal ?? unit(x);
  let n0 = add(up, vh, -dot(up, vh));
  if (len(n0) < 1e-9) {
    const ref: V3 = Math.abs(vh[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    n0 = add(ref, vh, -dot(ref, vh));
  }
  n0 = unit(n0);
  const right = cross(vh, n0);
  const l = add([n0[0] * Math.cos(bank), n0[1] * Math.cos(bank), n0[2] * Math.cos(bank)], right, Math.sin(bank));
  const z = unit(add([vh[0] * Math.cos(alpha), vh[1] * Math.cos(alpha), vh[2] * Math.cos(alpha)], l, Math.sin(alpha)));
  const y = unit(add([l[0] * Math.cos(alpha), l[1] * Math.cos(alpha), l[2] * Math.cos(alpha)], vh, -Math.sin(alpha)));
  return [cross(y, z), y, z];
}

/** The air's acceleration on the craft at a state, bank given [m/s²], with its figures. */
function airAccel(env: EntryEnv, c: EntryCraft, x: V3, v: V3, bank: number): { a: V3; out: AeroOut | null; h: number } {
  const h = heightOf(env, x);
  const air = airAt(env.atm, h);
  if (air.rho <= 0) return { a: [0, 0, 0], out: null, h };
  const va = add(v, env.ground(x), -1);
  if (len(va) < 1) return { a: [0, 0, 0], out: null, h };
  const ax = attitudeFor(x, va, c.alpha, bank, env.normal?.(x));
  const out = aeroForces(c.aero, [dot(va, ax[0]), dot(va, ax[1]), dot(va, ax[2])], air);
  const k = 1 / c.mass;
  return {
    a: [
      (out.F[0] * ax[0][0] + out.F[1] * ax[1][0] + out.F[2] * ax[2][0]) * k,
      (out.F[0] * ax[0][1] + out.F[1] * ax[1][1] + out.F[2] * ax[2][1]) * k,
      (out.F[0] * ax[0][2] + out.F[1] * ax[1][2] + out.F[2] * ax[2][2]) * k,
    ],
    out,
    h,
  };
}

export interface EntryResult {
  /** where it ends (handover, or the ground), the time it takes [s], its speed through the air [m/s], height [m] */
  end: EntryState;
  t: number;
  speed: number;
  h: number;
  /** ended at the handover (else: the ground, or out of the air again — a skip) */
  handover: boolean;
  skip: boolean;
  /** the peaks: heat flux [W/m²], load [g], dynamic pressure [Pa], the shield's and hull's temperatures [K] */
  heatPeak: number;
  gPeak: number;
  qPeak: number;
  shieldPeak: number;
  hullPeak: number;
  /** the path (frame positions, sampled) */
  path: V3[];
  /** the same samples' speed through the air and height [m/s, m] */
  track: [number, number][];
}

/**
 * The fall from a state through the air, the bank given by a law of time and state (a constant, the
 * guidance's), the angle of attack held: to the handover speed (Mach, or below a height), to the
 * ground, or back out of the air (a skip). The skin's temperatures integrated too.
 */
export function predictEntry(
  env: EntryEnv,
  c: EntryCraft,
  s0: EntryState,
  bank: (t: number, x: V3, v: V3) => number,
  o: {
    handoverMach?: number;
    handoverH?: number;
    /** ended under this speed over the ground [m/s] */
    handoverV?: number;
    tMax?: number;
    skin?: Thermal;
    sample?: number;
    /** a craft's own law in place of `bank`: the angle of attack and the bank to fly on [rad], from each step's state and forces */
    fly?: (t: number, x: V3, v: V3, out: AeroOut | null, h: number) => { alpha: number; bank: number };
  } = {},
): EntryResult {
  if (o.fly) {
    const u = o.fly(0, s0.x, s0.v, null, heightOf(env, s0.x));
    c = { ...c, alpha: u.alpha };
    let now = u.bank;
    bank = () => now;
    const fly = o.fly;
    o = {
      ...o,
      fly: (...a) => {
        const w = fly(...a);
        c.alpha = w.alpha;
        now = w.bank;
        return w;
      },
    };
  }
  let { x, v } = s0;
  let t = 0;
  const tMax = o.tMax ?? 4000;
  const top = env.atm ? Math.max(heightOf(env, x), 0) + 1 : 0;
  let skin = o.skin ?? coldSkin();
  const res: EntryResult = {
    end: s0,
    t: 0,
    speed: 0,
    h: heightOf(env, x),
    handover: false,
    skip: false,
    heatPeak: 0,
    gPeak: 0,
    qPeak: 0,
    shieldPeak: skin.shield,
    hullPeak: skin.hull,
    path: [x],
    track: [[len(add(v, env.ground(x), -1)), heightOf(env, x)]],
  };
  let sampled = 0;
  let wasIn = false;
  const acc = (xq: V3, vq: V3, tq: number) => add(env.gravity(xq, vq), airAccel(env, c, xq, vq, bank(tq, xq, vq)).a);
  const airH = airTop(env.atm);
  // (the air's acceleration at the step's end is the next step's k1: same t, x, v — kept, not evaluated twice;
  // aeroForces is most of the cost, and the guidance runs a whole fall at each update)
  let aEnd: V3 | null = null;
  for (let i = 0; i < 40000 && t < tMax; i++) {
    const sp = len(add(v, env.ground(x), -1));
    const h = heightOf(env, x);
    // (steps: out of the air, 5 s — or to its top; in it, ~1.5 km of the way, finer low and slow)
    const vr = dot(unit(x), v);
    let dt = h > airH ? Math.min(5, vr < 0 ? Math.max((h - airH) / -vr, 0.5) : 5) : Math.min(Math.max(1500 / Math.max(sp, 1), 0.1), 2);
    dt = Math.max(Math.min(dt, (0.1 * h) / Math.max(-vr, 1e-3) + 0.05), 0.02);
    // RK4
    const k1v = aEnd ? add(env.gravity(x, v), aEnd) : acc(x, v, t),
      k1x = v;
    const x2 = add(x, k1x, dt / 2),
      v2 = add(v, k1v, dt / 2);
    const k2v = acc(x2, v2, t + dt / 2),
      k2x = v2;
    const x3 = add(x, k2x, dt / 2),
      v3 = add(v, k2v, dt / 2);
    const k3v = acc(x3, v3, t + dt / 2),
      k3x = v3;
    const x4 = add(x, k3x, dt),
      v4 = add(v, k3v, dt);
    const k4v = acc(x4, v4, t + dt),
      k4x = v4;
    x = [0, 1, 2].map((j) => x[j]! + (dt / 6) * (k1x[j]! + 2 * k2x[j]! + 2 * k3x[j]! + k4x[j]!)) as V3;
    v = [0, 1, 2].map((j) => v[j]! + (dt / 6) * (k1v[j]! + 2 * k2v[j]! + 2 * k3v[j]! + k4v[j]!)) as V3;
    t += dt;
    const bEnd = bank(t, x, v);
    const A = airAccel(env, c, x, v, bEnd);
    aEnd = A.a;
    if (A.out) {
      wasIn = true;
      const va = add(v, env.ground(x), -1);
      const ax = attitudeFor(x, va, c.alpha, bEnd, env.normal?.(x));
      const u = unit([dot(va, ax[0]), dot(va, ax[1]), dot(va, ax[2])]);
      skin = heatStep(c.aero, skin, airAt(env.atm, A.h), A.out, u, dt);
      res.heatPeak = Math.max(res.heatPeak, A.out.heat);
      res.qPeak = Math.max(res.qPeak, A.out.q);
      res.gPeak = Math.max(res.gPeak, len(A.a) / G0);
      res.shieldPeak = Math.max(res.shieldPeak, skin.shield);
      res.hullPeak = Math.max(res.hullPeak, skin.hull);
      if (
        (o.handoverMach && A.out.mach < o.handoverMach) ||
        (o.handoverH !== undefined && A.h < o.handoverH) ||
        (o.handoverV && len(va) < o.handoverV)
      ) {
        res.handover = true;
        break;
      }
    } else if (wasIn && A.h > top) {
      res.skip = true;
      break;
    }
    o.fly?.(t, x, v, A.out, A.h);
    if (A.h <= 0) break;
    if (t - sampled > (o.sample ?? 10)) {
      sampled = t;
      res.path.push(x);
      res.track.push([len(add(v, env.ground(x), -1)), A.h]);
    }
  }
  res.path.push(x);
  res.track.push([len(add(v, env.ground(x), -1)), heightOf(env, x)]);
  res.end = { x, v };
  res.t = t;
  res.speed = len(add(v, env.ground(x), -1));
  res.h = heightOf(env, x);
  return res;
}

/**
 * The entry corridor in the height–speed plane, at the angle of attack held: above its top the lift
 * cannot hold the fall's curve (½ ρ v² C_L S / m < g − v²/r: a dive); below its floor the stagnation
 * point takes more heat than the shield radiates at its limit (εσT⁴), or the load passes the
 * structure's. For each speed [m/s]: the floor and the top [m] (the top the air's when the orbit's
 * curve alone holds it; the floor 0 where no limit bites). `carried` [m/s]: the ground's own speed along
 * the track (the body's spin under it — 330 m/s flying east at 40°): the curve the craft falls round is
 * its speed in space, not through the air — counted, the top 1–2 km higher at 6–7 km/s; without, an
 * entry flown east rode a kilometre over the corridor's top all the way down. `alphaAt`: the angle of
 * attack by the speed, for a craft that does not hold one (the Shuttle's programme).
 */
export function entryCorridor(
  env: EntryEnv,
  c: EntryCraft,
  speeds: number[],
  carried = 0,
  alphaAt: (v: number) => number = () => c.alpha,
): { v: number; lo: number; hi: number }[] {
  const A = c.aero;
  const top = airTop(env.atm);
  const skin = A.shield ?? A.hull;
  const qMax = skin.eps * 5.670374419e-8 * skin.tMax ** 4;
  const forces = (v: number, h: number) => aeroForces(A, [0, -v * Math.sin(alphaAt(v)), v * Math.cos(alphaAt(v))], airAt(env.atm, h));
  // (the height where f — growing as the craft goes deeper — reaches 0: bisection; none: the bound)
  const cross0 = (f: (h: number) => number, none: number) => {
    if (f(0) < 0) return none === top ? 0 : none;
    if (f(top) >= 0) return top;
    let a = 0,
      b = top;
    for (let i = 0; i < 40; i++) {
      const m = (a + b) / 2;
      if (f(m) >= 0) a = m;
      else b = m;
    }
    return (a + b) / 2;
  };
  return speeds.map((v) => {
    const g = (h: number) => len(env.gravity([env.R + h, 0, 0], [0, 0, 0]));
    const heat = cross0((h) => forces(v, h).heat - qMax, 0);
    const load = cross0((h) => {
      const o = forces(v, h);
      return Math.hypot(o.L, o.D) / c.mass / G0 - A.gMax;
    }, 0);
    const lift = cross0((h) => forces(v, h).L / c.mass - (g(h) - (v + carried) ** 2 / (env.R + h)), top);
    return { v, lo: Math.max(heat, load), hi: lift };
  });
}

/** The miss of an end point against a place [m], on the sphere, measured from where the craft is
 *  (`from`: its position and velocity) along its track's plane — the arcs to each forward, 0…2π (an
 *  orbit's coast and an entry: more than half a turn) —: along it (+: the end beyond the place) and
 *  across it (+: the place to the right of the track). */
export function miss(from: EntryState, end: V3, place: V3): { along: number; across: number; dist: number } {
  const R = len(place);
  const u0 = unit(from.x),
    ue = unit(end),
    p = unit(place);
  const n = unit(cross(from.x, from.v));
  const fwd = cross(n, u0);
  const arc = (q: V3) => {
    const a = Math.atan2(dot(q, fwd), dot(q, u0));
    return a < -0.05 ? a + 2 * Math.PI : a;
  };
  const right = scale(n, -1);
  // (the end and the place within half a turn of each other: a difference past it is the other way)
  let d = arc(ue) - arc(p);
  if (d > Math.PI) d -= 2 * Math.PI;
  else if (d < -Math.PI) d += 2 * Math.PI;
  return {
    along: R * d,
    across: R * Math.asin(Math.min(Math.max(dot(p, right), -1), 1)),
    dist: R * Math.acos(Math.min(Math.max(dot(ue, p), -1), 1)),
  };
}

/**
 * A capsule (the Lander: L/D ≈ 0.1): the crossrange its lift corrects — on its aim from 30 km off the
 * ground track, 15 km past it at 50 — and its reversals' deadband, tight (the Ranger's left it 20 km
 * aside). Its deorbit waits for a pass within that reach, days of orbits if need be: the first pass within
 * 150 km left it 130–330 km from Kennedy.
 */
export const CAPSULE = { reach: 30e3, band: [2e3, 2, 0.03] as [number, number, number] };

/** The Ranger's crossrange [m], and the Shuttle's: what its entry's planner flies to (shuttle/entry-law.ts), of its 1 085 nautical miles. */
export const PLANE_REACH = { ranger: 600e3, shuttle: 1300e3 };

/** Without air: the way a powered descent goes across to a site once it is slow [m] — farther, it lands where it is (lowthrust.ts). */
export const DESCENT_REACH = 30e3;
/** Without air, from a low orbit: the way across its track the braking itself makes up [m] — flown over the Moon, 50 km up: the Ranger and
 *  the Lander are on their site from 45 km aside, the Ranger no more from 70, the Lander from 100. */
export const BRAKING_REACH = 45e3;

/**
 * How far across its track a craft comes down to a site [m]: by the entry's lift where there is air, by its engines' translation where
 * there is none. The flight computer's list, the entry's plan and the powered descent all read it (the computer said « in reach » of a
 * site 148 km aside of a Lander whose entry corrects 30, 29 Dec 2026).
 */
export function siteReach(vessel: VesselId, air: boolean): number {
  if (!air) return BRAKING_REACH;
  return vessel === "shuttle" ? PLANE_REACH.shuttle : vessel === "ranger" ? PLANE_REACH.ranger : CAPSULE.reach;
}

/**
 * The entry's guidance: the bank that brings the handover over the aim point (a place, an offset
 * short of it along the track). Each update predicts the rest of the fall with the bank's size now and
 * corrects it by the secant of the downrange miss; its side follows the crossrange, reversed past a
 * deadband (≈ 0.7 % of the speed in km: 50 km at 7 km/s, 7 km at 1 km/s).
 */
export class EntryGuidance {
  /** the bank's size [rad] — the deorbit planner's nominal to start with */
  bank = 0.75;
  sign = 1;
  last: EntryResult | null = null;
  lastMiss: { along: number; across: number; dist: number } | null = null;
  prev: { b: number; e: number } | null = null;
  /** the first side chosen (towards the place, at the first update in the air) */
  sided = false;
  /** `gCap`: the load the guidance keeps under [g] (2.4 by default: the Ranger's crew's; a capsule's steeper entry its own);
   *  `band`: the reversals' deadband — at least, per m/s of speed, per metre of the way left [m] (a capsule's
   *  lift moves it a few km a minute: its own, tight, or it ends 20 km aside) */
  constructor(public o: { handoverMach: number; short: number; gCap?: number; band?: [number, number, number] }) {}

  /** The signed bank [rad] to fly now, from the state and where the place is now (the ground carries
   *  it on while the craft falls). */
  update(env: EntryEnv, c: EntryCraft, s: EntryState, placeNow: V3): number {
    // (above the air the bank does nothing: the nominal kept, no prediction run)
    if (heightOf(env, s.x) > airTop(env.atm)) return this.sign * this.bank;
    // (the rest of the fall as it will be flown: the bank now, its phugoid damped)
    const r = predictEntry(env, c, s, (_t, x, v) => this.flown(this.sign * this.bank, env, { x, v }), {
      handoverMach: this.o.handoverMach,
      tMax: 8000,
      sample: 30,
    });
    this.last = r;
    const place = env.carry(placeNow, r.t);
    const m = miss(s, r.end.x, place);
    this.lastMiss = m;
    // the downrange: the aim `short` before the place
    const e = m.along + this.o.short;
    const bank0 = this.bank;
    if (r.skip) this.bank = Math.min(this.bank + 0.2, 1.4);
    else if (
      this.prev &&
      Math.abs(this.bank - this.prev.b) > 1e-4 &&
      Math.abs(e - this.prev.e) > 1 &&
      (e - this.prev.e) / (this.bank - this.prev.b) < 0
    ) {
      // (the secant — the slope as the physics has it: more bank, less range; else the fixed step below)
      const slope = (e - this.prev.e) / (this.bank - this.prev.b);
      const nb = this.bank - e / slope;
      this.prev = { b: this.bank, e };
      this.bank = Math.min(Math.max(nb, Math.max(this.bank - 0.25, 0)), Math.min(this.bank + 0.25, 1.4));
    } else {
      this.prev = { b: this.bank, e };
      // (beyond the place: more bank; short of it: less)
      this.bank = Math.min(Math.max(this.bank + (e > 0 ? 0.08 : -0.08), 0), 1.4);
    }
    // (the load kept under its cap, 2.4 g: the bank not raised while the fall it predicts pulls more — the lift
    // turned down dives the craft into the thick air: 80° at Mach 4, 3.9 g)
    if (r.gPeak > (this.o.gCap ?? 2.4) && this.bank > bank0) this.bank = Math.max(bank0 - 0.05, 0);
    // the side: towards the place, past a deadband narrowing with the speed and the way left — a tenth
    // of it, as the Shuttle's azimuth's (7 × the speed alone reversed sixteen times)
    const v = len(add(s.v, env.ground(s.x), -1));
    const left = env.R * Math.acos(Math.min(Math.max(dot(unit(s.x), unit(place)), -1), 1));
    // (the first side the place's — the lift turned towards it from the air's top: begun on side 1 whatever the place's, the
    // Ranger turned away from Edwards 150 km to its left until the deadband's 250 km, the crossrange grew to 530 km and the
    // hand-over came 83–101 km aside, the runway out of the glide's reach — 26 Nov 2026, four flights out of four)
    if (!this.sided) {
      this.sided = true;
      if (Math.abs(m.across) > 1e3) this.sign = Math.sign(m.across);
    } else if (m.across * this.sign < -this.deadband(v, left)) this.sign = -this.sign;
    return this.sign * this.bank;
  }

  /** The reversals' deadband [m] at a speed through the air [m/s] and a way left to the place [m]. */
  deadband(v: number, left: number): number {
    const [b0, bv, bl] = this.o.band ?? [4e3, 7, 0.1];
    return Math.max(b0, bv * v, bl * left);
  }

  /**
   * The bank to fly now [rad]: the guidance's last, its phugoid damped — more of the lift down while the
   * craft climbs (0.05 rad per m/s, over 5 km/s; 0.01 under 3), more up while it dives (0.01), 0.6 at most,
   * in the air. Undamped, the
   * fall bounced from 72 to 81 km at 60 m/s; damped alike both ways (0.01), the pull-out still climbed back
   * 3 km at 55° of bank, over the corridor's top for ten minutes — harder on the climb, 0.6 km.
   */
  flown(bank: number, env: EntryEnv, s: EntryState): number {
    if (heightOf(env, s.x) > airTop(env.atm)) return bank;
    const va = add(s.v, env.ground(s.x), -1);
    const climb = dot(va, unit(s.x));
    const side = bank === 0 ? this.sign : Math.sign(bank);
    // (the harder climb's damping fast only — the pull-out's bounce is at 7 km/s; slow, at Mach 2.5, it beat
    // the bank 0.6 rad either way and the flight at 30 and at 120 steps a second parted)
    const k = climb > 0 ? 0.01 + 0.04 * Math.min(Math.max((len(va) - 3000) / 2000, 0), 1) : 0.01;
    return side * Math.min(Math.max(Math.abs(bank) + Math.min(Math.max(k * climb, -0.6), 0.6), 0), 1.4);
  }
}

/**
 * The deorbit: when and how hard to brake (against the motion over the body) so that the entry ends
 * over a place. The burn sized for a vacuum periapsis `peH` [m] above the surface. One entry flown in
 * full gives the fall's arc and time from a burn; carried along the orbit, it gives every later burn's
 * end at once — the coming `orbits` turns scanned for the downrange's zero crossings, the first pass within
 * the craft's `reach` across (else the nearest) kept, its time refined with whole entries by the secant. A
 * pass past a third of the reach: a trim burn out of the orbit's plane (`trim`: its time [s from now] and
 * size along the orbit's normal [m/s]) a quarter turn before the fall ends — where it moves the end the
 * most, 0.9 km a m/s; at the deorbit burn, half a turn before, 0.34 —, the crossrange brought to a third of
 * the reach: a capsule's lift corrects 30 km, the nearest pass in six days of orbits came 85 km aside of
 * Kennedy.
 */
export function planDeorbit(
  env: EntryEnv,
  c: EntryCraft,
  s0: EntryState,
  place: V3,
  o: {
    peH: number;
    handoverMach: number;
    short: number;
    orbits?: number;
    bank?: number;
    reach?: number;
    /** a craft's own entry in place of the constant bank's (the Shuttle's, its guidance's): from the state after a burn `tb` s on, how it
     *  ends and how far past its mark near it [m]; `nominal`: straight along its plane,
     *  the runway not looked at */
    own?: (b: EntryState, tb: number, nominal: boolean) => { res: EntryResult; e: number };
    /** the burn sized for the angle [rad, down > 0] the fall meets a height over the ground [m] at — `peH` then the highest periapsis it leaves */
    meet?: { h: number; angle: number };
  },
): {
  t: number;
  dv: number;
  trim: { t: number; dv: number } | null;
  result: EntryResult;
  miss: { along: number; across: number; dist: number };
} | null {
  const mu = len(env.gravity(s0.x, [0, 0, 0])) * dot(s0.x, s0.x);
  const bank = o.bank ?? 0.75;
  const reach = o.reach ?? 600e3;
  // the burn's size: the periapsis at peH (Kepler, a horizontal burn where it is)
  const burned = (s: EntryState): { b: EntryState; dv: number } => {
    const r = len(s.x);
    const at = (h: number) => env.radiusAtHeight?.(s.x, h) ?? env.R + h;
    let rp = at(o.peH);
    if (o.meet && r > at(o.meet.h) * 1.001) {
      // (an ellipse from here down to rp crosses rE at an angle γ: cos² γ = r rp / (rE (r + rp − rE)) — a lower orbit asks a deeper periapsis)
      const C = Math.cos(o.meet.angle) ** 2 * at(o.meet.h);
      rp = Math.min((C * (r - at(o.meet.h))) / (r - C), rp);
    }
    const up = unit(s.x);
    const vt = len(add(s.v, up, -dot(s.v, up)));
    const vWant = Math.sqrt((2 * mu * rp) / (r * (r + rp)));
    const dv = rp < r ? Math.max(vt - vWant, 0) : 0;
    const dir = unit(add(s.v, env.ground(s.x), -1));
    return { b: { x: s.x, v: add(s.v, dir, -dv) }, dv };
  };
  // the coast from a state at tb over a time, in steps: as the flight flies it (env.coast — days of orbits
  // on: the air's drag moves the pass minutes, the ground under it tens of km), else the frame's gravity (RK4)
  const coast = (s: EntryState, tb: number, T: number, steps: number): EntryState[] => {
    if (env.coast && T >= 0) {
      const out: EntryState[] = [s];
      for (let i = 1; i <= steps; i++) out.push(env.coast(out[i - 1]!, tb + (T * (i - 1)) / steps, T / steps));
      return out;
    }
    const out: EntryState[] = [s];
    let { x, v } = s;
    const sub = Math.max(1, Math.ceil(Math.abs(T) / steps / 5));
    const h = T / steps / sub;
    const a = (xq: V3, vq: V3) => env.gravity(xq, vq);
    for (let i = 0; i < steps; i++) {
      for (let k = 0; k < sub; k++) {
        const k1v = a(x, v),
          k1x = v;
        const k2v = a(add(x, k1x, h / 2), add(v, k1v, h / 2)),
          k2x = add(v, k1v, h / 2);
        const k3v = a(add(x, k2x, h / 2), add(v, k2v, h / 2)),
          k3x = add(v, k2v, h / 2);
        const k4v = a(add(x, k3x, h), add(v, k3v, h)),
          k4x = add(v, k3v, h);
        x = [0, 1, 2].map((j) => x[j]! + (h / 6) * (k1x[j]! + 2 * k2x[j]! + 2 * k3x[j]! + k4x[j]!)) as V3;
        v = [0, 1, 2].map((j) => v[j]! + (h / 6) * (k1v[j]! + 2 * k2v[j]! + 2 * k3v[j]! + k4v[j]!)) as V3;
      }
      out.push({ x, v });
    }
    return out;
  };
  const full = (s: EntryState, tb: number, side = 1, nominal = false) => {
    const { b, dv } = burned(s);
    if (o.own) {
      const { res, e } = o.own(b, tb, nominal);
      const m = miss(s, res.end.x, env.carry(place, tb + res.t));
      // (thousands of km off, the great circle no longer says which way round)
      return { dv, res, m, e: Math.abs(m.along) > 2e6 ? m.along + o.short : e };
    }
    const res = predictEntry(env, c, b, () => side * bank, { handoverMach: o.handoverMach, tMax: 8000, sample: 60 });
    const m = miss(s, res.end.x, env.carry(place, tb + res.t));
    return { dv, res, m, e: m.along + o.short };
  };
  // one entry flown in full: its arc (in the orbit's plane, from the burn) and its time
  const nom = full(s0, 0, 1, true);
  if (nom.res.skip || nom.dv <= 0) return null;
  // (the arc forward along the orbit's plane, 0…2π: a coast and an entry span more than half a turn)
  const n0 = unit(cross(s0.x, s0.v));
  const u00 = unit(s0.x),
    f00 = cross(n0, u00),
    ue0 = unit(nom.res.end.x);
  let arc = Math.atan2(dot(ue0, f00), dot(ue0, u00));
  if (arc < 0) arc += 2 * Math.PI;
  const r0 = len(s0.x);
  const period = 2 * Math.PI * Math.sqrt(r0 ** 3 / mu);
  const T = period * (o.orbits ?? 16);
  const N = Math.ceil(120 * (o.orbits ?? 16));
  const states = coast(s0, 0, T, N);
  // the scan: each burn's end, the nominal arc carried along its own orbit
  const quick = (s: EntryState, tb: number) => {
    const u = unit(s.x);
    const f = unit(add(s.v, u, -dot(s.v, u)));
    const end: V3 = add([u[0] * Math.cos(arc), u[1] * Math.cos(arc), u[2] * Math.cos(arc)], f, Math.sin(arc));
    const m = miss(s, end, env.carry(place, tb + nom.res.t));
    return { m, e: m.along + o.short };
  };
  const cands: { t: number; across: number; lo: { t: number; s: EntryState }; hi: number; slope: number }[] = [];
  let prev: { t: number; e: number; s: EntryState } | null = null;
  for (let i = 0; i <= N; i++) {
    const tb = (i * T) / N;
    const q = quick(states[i]!, tb);
    if (prev && Math.sign(prev.e) !== Math.sign(q.e) && Math.abs(prev.e - q.e) < Math.PI * env.R)
      cands.push({ t: tb, across: Math.abs(q.m.across), lo: { t: prev.t, s: prev.s }, hi: tb, slope: Math.sign(q.e - prev.e) });
    prev = { t: tb, e: q.e, s: states[i]! };
  }
  // (the first pass the lift can reach — its crossrange within the craft's reach —, else the first a trim out
  // of the plane brings within it cheaply — two reaches —, else the nearest: about Titan the nearest came 8.9 days
  // on, for a 4 m/s trim)
  const rank = (c: { t: number; across: number }) => (c.across < reach ? c.t : c.across < 2 * reach ? 1e12 + c.t : 1e15 + c.across);
  cands.sort((a, b) => rank(a) - rank(b));
  // the best two refined with whole entries: Newton's step from the candidate (the slope the quick
  // model gives: the burn later, the end that much farther), then false position within the bracket
  let best: { t: number; dv: number; res: EntryResult; m: { along: number; across: number; dist: number } } | null = null;
  for (const cd of cands.slice(0, 2)) {
    const slope = (() => {
      const a = quick(cd.lo.s, cd.lo.t),
        sh = coast(cd.lo.s, cd.lo.t, cd.hi - cd.lo.t, 1)[1]!,
        b = quick(sh, cd.hi);
      return (b.e - a.e) / Math.max(cd.hi - cd.lo.t, 1e-9);
    })();
    let p0 = { t: cd.lo.t, s: cd.lo.s, ...full(cd.lo.s, cd.lo.t) };
    if (p0.res.skip || !Number.isFinite(slope) || slope === 0) continue;
    let p1 = p0;
    for (let k = 0; k < 4; k++) {
      const tn = Math.max(p1.t - p1.e / slope, 0);
      const sn = coast(cd.lo.s, cd.lo.t, tn - cd.lo.t, Math.max(1, Math.ceil(Math.abs(tn - cd.lo.t) / 60))).at(-1)!;
      const pn = { t: tn, s: sn, ...full(sn, tn) };
      p0 = p1;
      p1 = pn;
      if (Math.abs(p1.e) < 300 || Math.sign(p1.e) !== Math.sign(p0.e)) break;
    }
    let m = Math.abs(p1.e) < Math.abs(p0.e) ? p1 : p0;
    if (Math.sign(p1.e) !== Math.sign(p0.e) && Math.abs(m.e) > 300) {
      // (false position — Illinois — between them, the coast from the earlier)
      let lo = p0.t < p1.t ? p0 : p1,
        hi = p0.t < p1.t ? p1 : p0;
      let fl = lo.e,
        fh = hi.e,
        side = 0;
      for (let k = 0; k < 10 && Math.abs(m.e) > 300; k++) {
        const tm = Math.min(Math.max(hi.t - (fh * (hi.t - lo.t)) / (fh - fl), lo.t), hi.t);
        const sm = coast(lo.s, lo.t, tm - lo.t, 1)[1]!;
        m = { t: tm, s: sm, ...full(sm, tm) };
        if (Math.sign(m.e) === Math.sign(fl)) {
          lo = m;
          fl = m.e;
          if (side === -1) fh /= 2;
          side = -1;
        } else {
          hi = m;
          fh = m.e;
          if (side === 1) fl /= 2;
          side = 1;
        }
      }
    }
    if (
      !m.res.skip &&
      Math.abs(m.e) < 30e3 &&
      (!best || rank({ t: m.t, across: Math.abs(m.m.across) }) < rank({ t: best.t, across: Math.abs(best.m.across) }))
    )
      best = { t: m.t, dv: m.dv, res: m.res, m: m.m };
    if (best && Math.abs(best.m.across) < reach) break;
  }
  if (!best) return null;
  // the pass past a third of the reach: the burn's normal part, by the secant on the crossrange (the burn's
  // time kept: the downrange barely moves)
  // the trim: where the fall ends aside of the place, the lift's side averaged (the guidance reverses it) —
  // the end's own offset from the burn's plane against the place's
  const aside = (sb: EntryState, tb: number) => {
    const e = [1, -1].map((side) => {
      const f = full(sb, tb, side);
      return { f, a: f.m.across - miss(sb, f.res.end.x, f.res.end.x).across };
    });
    return { f: e[0]!.f, across: (e[0]!.a + e[1]!.a) / 2 };
  };
  let trim: { t: number; dv: number } | null = null;
  const keep = reach / 3;
  if (!o.own && Math.abs(best.m.across) > keep) {
    // (a quarter turn before the end, a whole turn before the deorbit burn if need be; a minute on at the soonest)
    const tEnd = best.t + best.res.t;
    let tT = tEnd - period / 4;
    while (tT > best.t - 300) tT -= period;
    if (tT > 60) {
      const sT = coast(s0, 0, tT, Math.max(1, Math.ceil(tT / 60))).at(-1)!;
      const nT = unit(cross(sT.x, sT.v));
      const at = (dv: number) => {
        const s1 = { x: sT.x, v: add(sT.v, nT, dv) };
        const sb = coast(s1, tT, best!.t - tT, Math.max(1, Math.ceil((best!.t - tT) / 60))).at(-1)!;
        return { dv, ...aside(sb, best!.t) };
      };
      let a0 = at(0);
      const goal = Math.sign(a0.across) * keep;
      let a1 = at(-Math.sign(a0.across) * 20);
      const start = a0.across;
      for (let k = 0; k < 4 && Math.abs(a1.across - goal) > 0.1 * keep; k++) {
        const slope = (a1.across - a0.across) / (a1.dv - a0.dv);
        if (!(Math.abs(slope) > 1e-3)) break;
        // (150 m/s at most: past it, the pass is the nearest the orbit offers — its crossrange said)
        const n = Math.min(Math.max(a1.dv + (goal - a1.across) / slope, -150), 150);
        a0 = a1;
        a1 = at(n);
      }
      if (!a1.f.res.skip && Math.abs(a1.across) < Math.abs(start)) {
        // (the plane turned, the ground track moved along too: the burn's time found again on the trimmed
        // orbit — kept, the Lander fell 28 km short with all its lift up)
        const s1 = { x: sT.x, v: add(sT.v, nT, a1.dv) };
        const fly = (tb: number) => {
          const sb = coast(s1, tT, tb - tT, Math.max(1, Math.ceil((tb - tT) / 60))).at(-1)!;
          return { t: tb, ...full(sb, tb) };
        };
        let q0 = fly(best.t);
        let q1 = fly(best.t + 20);
        for (let k = 0; k < 6 && Math.abs(q1.e) > 300; k++) {
          const sl = (q1.e - q0.e) / (q1.t - q0.t);
          if (!(Math.abs(sl) > 1e-6)) break;
          const tn = Math.max(q1.t - q1.e / sl, tT + 60);
          q0 = q1;
          q1 = fly(tn);
        }
        const q = Math.abs(q1.e) < Math.abs(q0.e) ? q1 : q0;
        if (!q.res.skip && Math.abs(q.e) < 30e3) {
          trim = { t: tT, dv: a1.dv };
          best = { t: q.t, dv: q.dv, res: q.res, m: { ...q.m, across: a1.across } };
        }
      }
    }
  }
  return { t: best.t, dv: best.dv, trim, result: best.res, miss: best.m };
}

/** The skin as it starts an entry: cold (space's average). */
export const startSkin = (): Thermal => coldSkin();

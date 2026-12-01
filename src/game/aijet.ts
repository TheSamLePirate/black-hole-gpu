// An AI's F-35 (docs/PLAN-AVIATION-AAA.md, F3; C4 refines it): the real aircraft's forces on a craft flown by
// commands — the air's from the F-35's own tables (aero.ts: its lift and drag at its incidence, its Mach), the
// F135's thrust at its height and speed (f35/engine.ts: dry, the afterburner), its weight and fuel — and the
// control law's way of flying them: the bank reached at the roll rate the law allows, the load factor asked for
// the flight path (the incidence driven to give it, within the law's limits), the autothrottle's speed. A point
// of mass with its attitude made of its velocity, its incidence and its bank; fixed to the Earth [m, m/s]. Pure.

import { damageAero, NO_EFFECTS, type DamageEffects } from "./damage";
import { type AeroConfig, aeroForces, airAt, type Atmosphere, type V3 } from "../aero";
import { restSurfaces } from "../a320/aero";
import { CFM56_PAIR } from "../a320/engine";
import { dryThrust, F135, fuelFlow, type TurbofanDef, wetThrust } from "../f35/engine";
import { cartToGeodetic, WGS84_A, WGS84_F } from "../system/ellipsoid";
import { VESSELS } from "../vessels";
import { Autothrottle, JET } from "./jet";

const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const len = (a: readonly number[]) => Math.hypot(a[0]!, a[1]!, a[2]!);
const scale = (a: readonly number[], k: number) => [a[0]! * k, a[1]! * k, a[2]! * k];
const unit = (a: readonly number[]) => scale(a, 1 / (len(a) || 1));
const cross = (a: readonly number[], b: readonly number[]) => [
  a[1]! * b[2]! - a[2]! * b[1]!,
  a[2]! * b[0]! - a[0]! * b[2]!,
  a[0]! * b[1]! - a[1]! * b[0]!,
];
const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
const D = Math.PI / 180;
const G = 9.80665;
/** the Earth's gravity's parameter [m³/s²] */
const GM = 3.986004418e14;

export const AIJET = {
  /** the law's limits: the load [g], the incidence [rad], the roll rate [rad/s] at a dynamic pressure of 20 kPa */
  nMax: 7,
  nMin: -2,
  alphaMax: 25 * D,
  alphaMin: -6 * D,
  pMax: 150 * D,
  /** the load loop's integral gain [rad per g·s], the flight path's [1/s] */
  kN: 0.35,
  kGamma: 1.2,
  /** the bank loop's gain [1/s] */
  kPhi: 3,
  /** on the ground: the wheels under the craft's origin [m]; the rolling and the braking friction; the nose wheel's
   *  turn [rad/s]; the rotation's incidence [rad] and rate [rad/s]; a touchdown's sink at most [m/s] */
  gear: 1.17,
  muRoll: 0.025,
  muBrake: 0.4,
  steer: 6 * D,
  alphaRot: 10 * D,
  rotRate: 3 * D,
  sinkMax: 4,
} as const;

/**
 * An AI craft's type (docs/PLAN-GUERRE-AAA.md, W1): the law's limits, its wheels, its engine — the F-35's (AIJET) or the
 * A320's (Airbus's normal law: +2.5 / −1 g, 33° of bank held, 15°/s of roll; its CFM56s; its own JSBSim aerodynamics —
 * a320/aero.ts). An airliner of another family flies the A320's, scaled to its mass (Sam, 1 Dec 2026).
 */
export interface AiProfile {
  id: "f35" | "a320";
  nMax: number;
  nMin: number;
  alphaMax: number;
  alphaMin: number;
  pMax: number;
  /** the bank it is flown to at most by the holds [rad] */
  bankMax: number;
  kN: number;
  kGamma: number;
  kPhi: number;
  gear: number;
  muRoll: number;
  muBrake: number;
  steer: number;
  alphaRot: number;
  rotRate: number;
  sinkMax: number;
  engine: TurbofanDef;
  /** an afterburner */
  ab: boolean;
  /** its cruise and approach speeds [m/s] (the holds') */
  cruise: number;
  approach: number;
}

export const AI_PROFILES: Record<AiProfile["id"], AiProfile> = {
  f35: { id: "f35", ...AIJET, bankMax: 75 * D, engine: F135, ab: true, cruise: 230, approach: 75 },
  a320: {
    id: "a320",
    nMax: 2.5,
    nMin: -1,
    alphaMax: 14 * D,
    // (its flaps lift: at 100 m/s in CONF 2 its 1 g needs −3° — at −4° the law had no room to descend, it climbed on its arrival
    // from 870 to 2 380 m, 1 Dec 2026)
    alphaMin: -8 * D,
    pMax: 15 * D,
    bankMax: 33 * D,
    kN: 0.25,
    kGamma: 0.8,
    kPhi: 1.5,
    // (the wheels 1.74 m under its belly — the craft's origin: vessels.ts)
    gear: 1.74,
    muRoll: 0.02,
    muBrake: 0.35,
    steer: 4 * D,
    alphaRot: 8 * D,
    rotRate: 3 * D,
    sinkMax: 3,
    engine: CFM56_PAIR,
    ab: false,
    cruise: 230,
    approach: 70,
  },
};

/** The commands: the bank [rad], the flight path angle [rad], the speed [m/s] (the autothrottle's), the
 *  afterburner wanted. */
export interface AiCmd {
  bank: number;
  gamma: number;
  spd: number;
  ab?: boolean;
  /** on the ground: the heading to steer [rad], the brakes, the rotation (the nose up for the lift-off) */
  gHdg?: number;
  brake?: boolean;
  rotate?: boolean;
  /** the load asked [g] — a fight's (game/bfm.ts: the lift vector's — the bank and the pull, as a fighter pilot flies); its law's limits
   *  still hold. None: the flight path angle's law */
  n?: number;
}

export class AiJet {
  /** fixed to the Earth: place [m], velocity [m/s] */
  p: number[];
  v: number[];
  /** the bank [rad] (right wing down +), the incidence [rad], the throttle 0…1, the afterburner lit 0…1 */
  phi = 0;
  alpha = 3 * D;
  throttle = 0.6;
  ab = 0;
  fuel: number;
  /** the load now [g], the Mach number, the dynamic pressure [Pa] */
  n = 1;
  mach = 0;
  q = 0;
  /** on the ground (its heading [rad]; null: flying); touched the ground too hard or off a runway: crashed */
  gnd: { hdg: number } | null = null;
  crashed = false;
  /** its type's law, wheels and engine; its mass's scale (an airliner of another family on the A320's — W1: its wing's lift and its
   *  engines' thrust scaled with it — the thrust left at the A320's, an A380 could not hold 200 m/s, 1 Dec 2026) */
  readonly prof: AiProfile;
  massScale = 1;
  /** its configuration: the gear down, the flaps 0…1 (the A320's slats and flaps — its approach's) */
  gearDown = false;
  flap = 0;
  /** the thrust's share each engine still gives (W4's damage: an engine out → 0); the A320's two, the F-35's one */
  thrustShare = 1;
  /** its damage's effects (game/damage.ts, W4 — set by its owner each step): the lift each half wing lost — the roll it can no longer
   *  hold past its ailerons' authority —, the drag, the load its structure bears */
  damage: DamageEffects = NO_EFFECTS;
  private athr = new Autothrottle();

  constructor(p: readonly number[], v: readonly number[], fuel?: number, profile: AiProfile = AI_PROFILES.f35) {
    this.p = [...p];
    this.v = [...v];
    this.prof = profile;
    this.fuel = fuel ?? VESSELS[profile.id].fuelKg ?? 6000;
  }

  get mass() {
    const V = VESSELS[this.prof.id];
    return (V.mass - (V.fuelKg ?? 0)) * this.massScale + Math.max(this.fuel, 0);
  }

  /** the air's forces on it (ship frame: x its left, y its top, z its nose) — its own type's aerodynamics */
  private forces(vs: V3, air: ReturnType<typeof airAt>, agl?: number) {
    const cfg: AeroConfig = { gear: this.gearDown || !!this.gnd, flaps: this.flap, agl };
    if (this.prof.id === "a320") {
      const S = restSurfaces();
      S.gear = this.gearDown || this.gnd ? 1 : 0;
      S.slat = 22 * Math.min(this.flap * 2, 1) + 5 * Math.max(this.flap * 2 - 1, 0);
      S.flap = 40 * this.flap;
      cfg.a320 = S;
    }
    const AV = VESSELS[this.prof.id].aero;
    const out = aeroForces(AV, vs, air, [0, 0, 0], cfg);
    const sp = Math.hypot(vs[0], vs[1], vs[2]);
    if (this.damage !== NO_EFFECTS && AV.wing && sp > 0)
      damageAero(out, [vs[0] / sp, vs[1] / sp, vs[2] / sp], this.damage, { S: AV.wing.S, span: Math.sqrt(AV.wing.AR * AV.wing.S) });
    // (a heavier airliner on the A320's: its wing as much bigger — its loading, its speeds the same)
    if (this.massScale !== 1) for (let k = 0; k < 3; k++) out.F[k] = out.F[k]! * this.massScale;
    return out;
  }

  /** its altitude over the sea [m] (the WGS84 ellipsoid's — CLAUDE.md) */
  get h() {
    return cartToGeodetic(WGS84_A, WGS84_F, this.p as V3).h;
  }

  /** its speed [m/s] */
  get V() {
    return len(this.v);
  }

  /** its axes (fixed to the Earth): its nose, its top, its right — the velocity turned up by the incidence, rolled
   *  by the bank about it */
  axes(): { fwd: number[]; up: number[]; right: number[] } {
    const up0 = unit(this.p);
    const L = enu(this.p);
    const u = this.gnd
      ? [0, 1, 2].map((k) => L.E[k]! * Math.sin(this.gnd!.hdg) + L.N[k]! * Math.cos(this.gnd!.hdg))
      : this.V > 1
        ? unit(this.v)
        : unit(cross(up0, [0, 0, 1]));
    const r0 = unit(cross(u, up0));
    const l0 = cross(r0, u);
    const c = Math.cos(this.phi),
      s = Math.sin(this.phi);
    const lift = [0, 1, 2].map((k) => l0[k]! * c - r0[k]! * s * -1);
    const right = [0, 1, 2].map((k) => r0[k]! * c - l0[k]! * s);
    const ca = Math.cos(this.alpha),
      sa = Math.sin(this.alpha);
    const fwd = [0, 1, 2].map((k) => u[k]! * ca + lift[k]! * sa);
    const top = [0, 1, 2].map((k) => lift[k]! * ca - u[k]! * sa);
    return { fwd, up: top, right };
  }

  /** Its flight path angle [rad] and heading [rad, clockwise from north — `north` the local north]. */
  gamma(): number {
    return Math.asin(clamp(dot(unit(this.v), unit(this.p)), -1, 1));
  }

  /**
   * A step of `dt` [s] flying the commands in the Earth's air `atm`: sub-stepped at 60 Hz at most.
   */
  step(dt: number, cmd: AiCmd, atm: Atmosphere | null | undefined, ground?: Ground) {
    const n = Math.max(1, Math.ceil(dt * 60));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      if (this.crashed) return;
      if (this.gnd) this.roll(h, cmd, atm, ground);
      else this.sub(h, cmd, atm, ground);
    }
  }

  /** On its wheels: steered to its heading, its thrust against the drag and the wheels' friction (the brakes'),
   *  rotated past its speed; airborne once its lift carries it. */
  private roll(dt: number, cmd: AiCmd, atm: Atmosphere | null | undefined, ground?: Ground) {
    const P = this.prof;
    const G0 = this.gnd!;
    const L = enu(this.p);
    const air = airAt(atm, ground ? ground(this.p).alt : this.h);
    const V = this.V;
    this.mach = V / air.a;
    this.q = 0.5 * air.rho * V * V;
    const m = this.mass;
    G0.hdg += clamp(wrap((cmd.gHdg ?? G0.hdg) - G0.hdg), -P.steer * dt, P.steer * dt);
    this.phi = 0;
    this.alpha = cmd.rotate ? Math.min(this.alpha + P.rotRate * dt, P.alphaRot) : Math.max(this.alpha - P.rotRate * dt, 0);
    const d = [0, 1, 2].map((k) => L.E[k]! * Math.sin(G0.hdg) + L.N[k]! * Math.cos(G0.hdg));
    this.v = scale(d, V);
    const A = this.axes();
    const left = scale(A.right, -1);
    const out = this.forces([dot(this.v, left), dot(this.v, A.up), dot(this.v, A.fwd)] as V3, air);
    const Fw = [0, 1, 2].map((k) => left[k]! * out.F[0] + A.up[k]! * out.F[1] + A.fwd[k]! * out.F[2]);
    const lift = dot(Fw, L.U);
    const drag = -dot(Fw, d);
    const sigma = air.rho / 1.225;
    const dry = this.thrustShare * this.damage.thrust * this.massScale * dryThrust(P.engine, this.mach, sigma);
    const wet = this.thrustShare * this.damage.thrust * this.massScale * wetThrust(P.engine, this.mach, sigma);
    // (the take-off's run: full power at once — the autothrottle's eased acceleration is a cruise's)
    this.throttle = cmd.brake
      ? 0
      : cmd.spd > V + 60
        ? Math.min(1, this.throttle + dt / P.engine.spool)
        : this.athr.step(this.throttle, V, cmd.spd, dry / m, dt);
    const wantAb = P.ab && !cmd.brake && (cmd.ab ?? false);
    this.ab = clamp(this.ab + (wantAb ? 1 : -1) * (dt / (P.engine.light || 1)), 0, 1);
    const T = this.fuel > 0 ? this.throttle * dry + this.ab * (wet - dry) : 0;
    this.fuel -= fuelFlow(P.engine, T, dry, sigma, this.mach) * dt;
    const W = m * G;
    const fric = (cmd.brake ? P.muBrake : P.muRoll) * Math.max(W - lift, 0);
    const Vn = Math.max(0, V + ((T * Math.cos(this.alpha) - drag - (V > 0.1 ? fric : 0)) / m) * dt);
    this.v = scale(d, Vn);
    for (let k = 0; k < 3; k++) this.p[k] = this.p[k]! + this.v[k]! * dt;
    // (kept on its wheels over the ground)
    if (ground) {
      const r = len(this.p) - (ground(this.p).agl - P.gear);
      this.p = scale(unit(this.p), r);
    }
    // (its lift past its weight, rotated: airborne)
    if (lift > W * 1.02 && this.alpha > P.alphaRot * 0.6) {
      this.gnd = null;
      this.v = [0, 1, 2].map((k) => this.v[k]! + L.U[k]! * 1);
    }
  }

  private sub(dt: number, cmd: AiCmd, atm: Atmosphere | null | undefined, ground?: Ground) {
    const P = this.prof;
    const air = airAt(atm, ground ? ground(this.p).alt : this.h);
    const V = this.V;
    this.mach = V / air.a;
    this.q = 0.5 * air.rho * V * V;
    const m = this.mass;
    // the bank: towards its command at the roll rate the law allows (less in thin, slow air)
    const pMax = P.pMax * clamp(this.q / 20_000, 0.15, 1);
    // (damaged — W4 —: its ailerons' authority what is left of them; a half wing's lost lift rolls it towards that side, at a rate its
    // wings' own damping settles — the difference over the lift's half, a full half's 1.5 rad/s —; what the ailerons cannot hold
    // back, it rolls on — a wing gone, it goes down spinning)
    const Dm = this.damage;
    // (the ailerons' physical reach, not the law's 15°/s: an airliner's against a holed wing, half a radian a second at most)
    const pAuth = Math.max(pMax, Dm === NO_EFFECTS ? 0 : 0.5 * clamp(this.q / 20_000, 0.15, 1)) * Dm.auth[2];
    const drift = Dm === NO_EFFECTS ? 0 : 1.5 * (Dm.liftLossR - Dm.liftLossL) * clamp(this.q / 20_000, 0.15, 1);
    // (the law's own rate asked; the ailerons give what makes it with the drift, within their reach — the drift they cannot hold
    // back rolls it on)
    const asked = clamp(P.kPhi * wrap(cmd.bank - this.phi), -pMax, pMax);
    const ail = clamp(asked - drift, -pAuth, pAuth);
    this.phi += (ail + drift) * dt;
    // (within ±180°: a fight's rolls go on through the inverted — game/bfm.ts)
    this.phi = wrap(this.phi);
    // the load asked: the flight path's (its turn in the vertical, the weight's share) over the bank's cosine
    const g = this.gamma();
    const nCmd = clamp(
      cmd.n ?? (Math.cos(g) + (V / G) * P.kGamma * (cmd.gamma - g)) / Math.max(Math.cos(this.phi), 0.15),
      P.nMin * Dm.gScale,
      P.nMax * Dm.gScale,
    );
    // the air's forces at the incidence now (the ship's frame: x its left, y its top, z its nose)
    const A = this.axes();
    const left = scale(A.right, -1);
    const vs = [dot(this.v, left), dot(this.v, A.up), dot(this.v, A.fwd)] as V3;
    const out = this.forces(vs, air);
    const Fw = [0, 1, 2].map((k) => left[k]! * out.F[0] + A.up[k]! * out.F[1] + A.fwd[k]! * out.F[2]);
    // (the load: the force across the flight path, upwards in the wings' frame)
    const u = unit(this.v);
    const lift = unit(cross(cross(u, A.up), u));
    this.n = dot(Fw, lift) / (m * G);
    // the incidence driven to give the load asked
    this.alpha = clamp(this.alpha + P.kN * (nCmd - this.n) * dt, P.alphaMin, P.alphaMax);
    // the engine: the autothrottle's throttle, the afterburner past the dry engine's full
    const sigma = air.rho / 1.225;
    const dry = this.thrustShare * this.damage.thrust * this.massScale * dryThrust(P.engine, this.mach, sigma);
    const wet = this.thrustShare * this.damage.thrust * this.massScale * wetThrust(P.engine, this.mach, sigma);
    const aFull = dry / m;
    this.throttle = this.athr.step(this.throttle, V, cmd.spd, aFull, dt);
    const wantAb = P.ab && (cmd.ab ?? (this.throttle >= 0.98 && cmd.spd - V > 8));
    this.ab = clamp(this.ab + (wantAb ? 1 : -1) * (dt / (P.engine.light || 1)), 0, 1);
    const T = this.fuel > 0 ? this.throttle * dry + this.ab * (wet - dry) : 0;
    this.fuel -= fuelFlow(P.engine, T, dry, sigma, this.mach) * dt;
    // gravity (toward the centre, by the distance)
    const r = len(this.p);
    const gv = scale(unit(this.p), -GM / (r * r));
    const a = [0, 1, 2].map((k) => Fw[k]! / m + (A.fwd[k]! * T) / m + gv[k]!);
    for (let k = 0; k < 3; k++) {
      this.v[k] = this.v[k]! + a[k]! * dt;
      this.p[k] = this.p[k]! + this.v[k]! * dt;
    }
    // (the ground reached: on its wheels if gently — a landing —, else crashed)
    if (ground) {
      const above = ground(this.p).agl - P.gear;
      if (above < 0) {
        const U = unit(this.p);
        const sink = -dot(this.v, U);
        if (sink < P.sinkMax && Math.abs(this.phi) < 15 * D) {
          this.gnd = { hdg: headingOf(this.p, this.v) };
          this.p = scale(U, len(this.p) - above);
          this.v = [0, 1, 2].map((k) => this.v[k]! + U[k]! * sink);
        } else this.crashed = true;
      }
    }
  }
}

/** The ground under a place (fixed to the Earth [m]): the place's altitude over the sea (the ellipsoid) and its
 *  height over the ground [m]. */
export type Ground = (p: readonly number[]) => { alt: number; agl: number };

/** The local east, north, up at a place (fixed to the Earth). */
function enu(p: readonly number[]) {
  const U = unit(p);
  const E = unit([-U[1]!, U[0]!, 0]);
  const N = cross(U, E);
  return { E, N, U };
}

const wrap = (a: number) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));

/** A heading [rad] at a place, of a velocity (fixed to the Earth): clockwise from the local north. */
export function headingOf(p: readonly number[], v: readonly number[]): number {
  const up = unit(p);
  const east = unit(cross([0, 0, 1], up));
  const north = cross(up, east);
  return (Math.atan2(dot(v, east), dot(v, north)) + 2 * Math.PI) % (2 * Math.PI);
}

export { JET };

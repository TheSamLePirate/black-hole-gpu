// The fleet: where each spacecraft is (vessels.ts). One is flown — the camera rides it: its place is the
// camera's (controls.ts gives it here each frame). The others either coast on a Kepler orbit around the
// body they were left near (the Earth: two-body, their attitude held still), or are docked: to the flown
// one, to each other, to the space station. Docked craft form a rigid assembly; its pieces' places follow
// from one of them — the flown one, else the station, else the one the assembly coasts as.
//
// Home frame, M units (lengths, times), velocities in c; the docking links in metres.

import type { M3 } from "./mounts";
import { massLeft } from "./engine";
import { secularSpin, secularZonal } from "./system/geopotential";
import type { Vec3 } from "./physics";
import { keplerProp } from "./system/our-plan";
import { ourState, referenceBody } from "./system/our-side";
import { coastHome, stableOrbitOf } from "./system/our-coast";
import { airDensity, fromBodyFixed, gearHeight, groundVelocity, railsDecay, solidBody, toBodyFixed } from "./system/our-surface";
import { bodyAxes, M_METRES, M_SECONDS, solarBody } from "./system/solar";
import { issAxes, issOrbit, issTrack } from "./system/iss";
import { dockedFrame, VESSELS, VESSEL_IDS, type SpacecraftId, type VesselId } from "./vessels";
import { cross, dot, lin, sub } from "./math/vec3";
import { GEARS } from "./gear";
import { setGear } from "./landing";
import { fullTanks, FWD_TANK, PROP_FULL, propLeft } from "./shuttle/propulsion";
import { LOADS } from "./shuttle/rcs-data";
import { type Piece, type Stack, withStack } from "./shuttle/stack";
import { propellantKg, spentFor } from "./game/propellant";

/** A craft's place: centre (the ship frame's origin), velocity, its axes (x left, y up, z nose; unit, home). */
export interface Pose {
  X: Vec3;
  V: Vec3;
  ax: [Vec3, Vec3, Vec3];
  /** how it turns: its angular velocity (home frame) [rad per M of time] */
  w?: Vec3;
  /** its assembly's centre of mass velocity, when it differs from the origin's (a turning assembly) */
  Vc?: Vec3;
}

/**
 * Coasting: its state at a time, around a body — its assembly's centre of mass on a Kepler orbit (`V` its
 * velocity), the assembly turning about it at a steady rate (`w`: no torque, its moment of inertia a
 * scalar), `com` that centre in this craft's frame [m].
 */
export interface FreeState extends Pose {
  t: number;
  ref: string;
  com?: Vec3;
  /** left on a ground (the F-35 on a runway, a craft landed): its place and its axes in the body's turning
   *  frame — carried by the body, not coasting through it */
  ground?: { body: string; q: Vec3; ax: [Vec3, Vec3, Vec3] };
}

/** A craft of the fleet left on Gargantua's side (controller/holeendurance.ts): its geodesic's state (geodesic.ts), its
 *  axes on the hole's map (left, top, nose), the time its axes were last turned to, its turn [per M of time]. */
export interface HoleFree {
  st: import("./geodesic").Massive;
  ax: [Vec3, Vec3, Vec3];
  t?: number;
  w?: Vec3;
}

/** A step off a grounded craft's place along an axis [M] — its axes kept in the body's frame (some 150 m). */
const GROUND_EPS = 1e-9;

/** v turned by the rotation vector r (Rodrigues) */
function rotate(v: Vec3, r: Vec3): Vec3 {
  const th = Math.hypot(...r);
  if (th < 1e-15) return v;
  const k = lin(r, 1 / th, r, 0);
  const c = Math.cos(th),
    s = Math.sin(th);
  return lin(lin(v, c, cross(k, v), s), 1, k, dot(k, v) * (1 - c));
}

/**
 * A docking: b held on a (a craft, or the station) — b's frame in a's: its centre [m] and its axes
 * (columns: b's x, y, z on a's axes); the ports met (indices in VESSELS[…].ports, or the station's).
 */
export interface DockLink {
  a: VesselId | "iss";
  b: VesselId;
  pa: number;
  pb: number;
  c: Vec3;
  ax: [Vec3, Vec3, Vec3];
}

const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** a frame's vector (its components) on the axes A (home) */
const onAxes = (A: [Vec3, Vec3, Vec3], v: Vec3): Vec3 => lin(lin(A[0], v[0], A[1], v[1]), 1, A[2], v[2]);
/** a home vector's components on the axes A */
const inAxes = (A: [Vec3, Vec3, Vec3], v: Vec3): Vec3 => [dot(v, A[0]), dot(v, A[1]), dot(v, A[2])];

/** The world a craft let go would fall on, not orbit (null: it orbits, or is high enough to be left to its arc): within 100 km of its ground, its
 *  orbit's lowest point under that ground or in air that slows it. */
export function fallsOn(f: FreeState): string | null {
  const ref = referenceBody(f.X, f.t);
  if (!solidBody(ref)) return null;
  const h = gearHeight(ref, f.X, f.t);
  if (!(h < 1e5)) return null;
  const st = ourState(ref, f.t);
  const mu = solarBody(ref)!.mass;
  const r = sub(f.X, st.pos),
    v = sub(f.V, st.vel);
  const R = Math.hypot(...r);
  const L = Math.hypot(...cross(r, v));
  const e = Math.sqrt(Math.max(0, 1 + (2 * (dot(v, v) / 2 - mu / R) * L * L) / (mu * mu)));
  const low = h + ((L * L) / (mu * (1 + e)) - R) * M_METRES;
  return low < 0 || airDensity(ref, low) > SLOWING ? ref : null;
}
/** The air's density that slows an orbit for good [kg/m³]: the Earth's at some 95 km */
const SLOWING = 1e-6;

/**
 * A craft left where it could only fall — in the air, over a ground —: held there, as it was, carried by its world (nobody flies it, and it is
 * not lost for that); its velocity that of the ground under it and its own over it, turned with it: flown again, it goes on as it was left.
 */
function heldOver(body: string, f: FreeState, t: number): Pose {
  const X = fromBodyFixed(body, toBodyFixed(body, f.X, f.t), t);
  // (a direction from one instant's axes of that world to the other's)
  const A = bodyAxes(solarBody(body)!, f.t),
    B = bodyAxes(solarBody(body)!, t);
  const turn = (a: Vec3): Vec3 => onAxes(B, inAxes(A, a));
  const own = sub(f.V, groundVelocity(body, f.X, f.t));
  return { X, V: lin(groundVelocity(body, X, t), 1, turn(own), 1), ax: f.ax.map(turn) as [Vec3, Vec3, Vec3] };
}

/** How far ahead a coasting craft in the air's reach is flown by the integrator for its pose [s]. */
const AIR_EXACT_S = 600;

export class Fleet {
  /** the craft flown — its gear's height the flight's (landing.ts GEAR) */
  private flown: VesselId = "ranger";
  get active(): VesselId {
    return this.flown;
  }
  set active(id: VesselId) {
    this.flown = id;
    setGear(GEARS[id]?.height ?? 6);
  }
  /** the coasting ones (not flown, not docked to something that carries them) */
  free: Partial<Record<VesselId, FreeState>> = {};
  /** the crafts not flown: their own gear, flaps, brakes (controller/craftsave.ts — audit FX-14), given back when flown */
  config: Partial<Record<VesselId, import("./controller/craftsave").CraftConfig>> = {};
  /** each spacecraft's systems — its consumables, its failures (game/systems.ts, controller/systems.ts) */
  systems: Partial<Record<VesselId, import("./game/systems").SystemsState>> = {};
  /** the craft left on Gargantua's side, coasting on their geodesics (controller/holeendurance.ts) */
  hole: Partial<Record<VesselId, HoleFree>> = {};
  links: DockLink[] = [];
  /** the flown craft's place now (controls.ts) */
  activePose: (() => (Pose & { t: number }) | null) | null = null;
  /** the rapidity each craft's engines have spent since its tank was filled (the propellant gauge) */
  spent: Partial<Record<VesselId, number>> = {};
  /** an aircraft's fuel left [kg] (VESSELS[…].fuelKg: the F-35's) — none: full */
  fuel: Partial<Record<VesselId, number>> = {};
  /** an aircraft's stores [kg] — the F-35's missiles, bombs, gun pod (controller/combat.ts) */
  payload: Partial<Record<VesselId, number>> = {};
  /** the tanks' model (the scene's exhaust speed and mass ratio); null: no propellant counted */
  tanks: { exhaust: number; massRatio: number } | null = null;
  /** the Space Shuttle's propellant, tank by tank (shuttle/propulsion.ts): its own, in the place of the scene's model */
  shuttle = fullTanks();
  /** what still hangs under it in its ascent (shuttle/stack.ts; controller/ascent.ts): its tank, its boosters. Null: nothing */
  stack: Stack | null = null;
  /** what its payload bay carries, or its arm holds (controller/arm.ts): Hubble. Null: nothing */
  cargo: Piece | null = null;

  /** A craft's mass now over its full mass: its propellant burnt (engine.ts). */
  massLeft(id: VesselId): number {
    // (an aircraft: its fuel burnt, not a rocket's propellant)
    const V = VESSELS[id];
    if (V.fuelKg) return (V.mass - V.fuelKg + Math.max(this.fuel[id] ?? V.fuelKg, 0) + (this.payload[id] ?? 0)) / V.mass;
    if (id === "shuttle") return this.tanks ? (V.mass - PROP_FULL + propLeft(this.shuttle)) / V.mass : 1;
    return this.tanks ? massLeft(this.tanks, this.spent[id] ?? 0) : 1;
  }

  /** A rocket's propellant now and full [kg] (null: an aircraft, or none counted). */
  propellant(id: VesselId): { kg: number; full: number } | null {
    if (!this.tanks || VESSELS[id].fuelKg) return null;
    if (id === "shuttle") return { kg: propLeft(this.shuttle), full: PROP_FULL };
    return propellantKg(VESSELS[id].mass, this.tanks, this.spent[id] ?? 0);
  }
  /** Its tanks set to so much [kg] (given, received): the Shuttle's each by its share of what is missing, or of what there is. */
  setPropellant(id: VesselId, kg: number) {
    if (!this.tanks) return;
    if (id !== "shuttle") {
      this.spent[id] = spentFor(VESSELS[id].mass, this.tanks, Math.max(kg, 0));
      return;
    }
    const T = this.shuttle;
    const F = fullTanks();
    const now = propLeft(T);
    const want = Math.min(Math.max(kg, 0), PROP_FULL);
    for (const k of Object.keys(T.kg) as (keyof typeof T.kg)[])
      T.kg[k] =
        want <= now
          ? now > 0
            ? (T.kg[k] * want) / now
            : 0
          : T.kg[k] + ((F.kg[k] - T.kg[k]) * (want - now)) / Math.max(PROP_FULL - now, 1e-9);
  }

  /** The craft (and the station) docked together with id, id included. */
  assembly(id: VesselId | "iss"): (VesselId | "iss")[] {
    const out = new Set<VesselId | "iss">([id]);
    for (let grew = true; grew; ) {
      grew = false;
      for (const l of this.links) {
        if (out.has(l.a) !== out.has(l.b)) {
          out.add(l.a);
          out.add(l.b);
          grew = true;
        }
      }
    }
    return [...out];
  }

  /** The flown craft's assembly (the station left out): its craft. */
  flownAssembly(): VesselId[] {
    return this.assembly(this.active).filter((v): v is VesselId => v !== "iss");
  }

  /** Whether the flown craft's assembly is held by the station. */
  heldByStation() {
    return this.assembly(this.active).includes("iss");
  }

  /** The station's pose at t (its centre, velocity and axes; LVLH), or null. */
  private stationPose(t: number): Pose | null {
    const st = issTrack.peek(t) ?? issOrbit(t);
    if (!st) return null;
    return { X: st.X, V: st.V, ax: issAxes(st.X, st.V, t) };
  }

  /** A coasting craft's pose at t: Kepler around its body, its attitude held (`exact`: as the flight flies it beyond a few seconds). */
  private coast(f: FreeState, t: number, exact = true): Pose {
    const body = f.ground ? null : fallsOn(f);
    if (body) return heldOver(body, f, t);
    const P = this.coastRaw(f, t, exact);
    // (a coast that cannot be reckoned — a craft left low in the air, its arc through the ground —: where it
    // was left, carried by nothing, rather than NaN in every display and the contacts)
    // (and one finite but absurd — V6's camera explorer, 8 Dec 2026: the A320 left at 3 km in the air for half a second came
    //  back at 1e170 with a velocity of 1e172 c, the thin air's decay of a « rails » orbit run in the low air; the camera then
    //  NaN: what the NaN check let through. Plausible: no faster than three times its own speed (heliocentric: its body's
    //  orbit included) plus 300 km/s, nor farther than that speed allows in the time gone — geometric units, c = 1)
    const vMax = 3 * Math.hypot(...f.V) + 1e-3;
    const plausible =
      Math.hypot(...P.V) <= vMax && Math.hypot(P.X[0] - f.X[0], P.X[1] - f.X[1], P.X[2] - f.X[2]) <= vMax * Math.abs(t - f.t) + 1e-6;
    if (plausible && P.X.every(Number.isFinite) && P.V.every(Number.isFinite) && P.ax.every((a) => a.every(Number.isFinite))) return P;
    // (with the world it was left near: fixed in the home frame until 29 Dec 2026, that world went on without it — the Earth at 25 km/s)
    const ref = referenceBody(f.X, f.t);
    return ref === "sun" ? { X: f.X, V: f.V, ax: f.ax } : heldOver(ref, f, t);
  }

  private coastRaw(f: FreeState, t: number, exact = true): Pose {
    // (left on a ground: where the body has carried it)
    if (f.ground) {
      const G = f.ground;
      const X = fromBodyFixed(G.body, G.q, t);
      const ax = G.ax.map((a) => {
        const d = sub(fromBodyFixed(G.body, lin(G.q, 1, a, GROUND_EPS), t), X);
        const l = Math.hypot(...d) || 1;
        return lin(d, 1 / l, d, 0);
      }) as [Vec3, Vec3, Vec3];
      return { X, V: groundVelocity(G.body, X, t), ax };
    }
    const mu = solarBody(f.ref)?.mass ?? solarBody("earth")!.mass;
    const B0 = ourState(f.ref, f.t),
      B1 = ourState(f.ref, t);
    const w = f.w ?? [0, 0, 0];
    const com = f.com ?? [0, 0, 0];
    // the centre of mass on its orbit; the axes turned about it
    const C0 = lin(f.X, 1, onAxes(f.ax, com), 1 / M_METRES);
    // (its velocity is the place's own rate — the oblateness's drift turns the orbit, and that turn moves
    // the craft too, some 2–5 m/s in a low orbit: the Kepler arc is flown at the velocity less that turn's
    // share, and the share given back below — set free at its velocity, it keeps it; coasting, the docking
    // autopilot no longer chases a point that goes elsewhere)
    // (ahead by more than a few seconds — a rendezvous planned on where it will be: as the flight flies
    // it, the integrator and the rails' mean orbit, as stepFree moves it frame by frame; the two-body arc
    // with the J2's drift once put the Endurance 48 km off where it came to, a rendezvous with it missed)
    // (on rails, where it is cheap, always; in the air's reach — no rails, every step flown — within ten
    // minutes, and not for a drawing: beyond, the analytic coast — the scene's clock set 40 years past the
    // tumbling Endurance's state at 220 km once made each pose a million steps, the page frozen)
    const span = (t - f.t) * M_SECONDS;
    const onRails = span > 5 && !!stableOrbitOf(C0, f.V, f.t);
    if ((onRails || (exact && span <= AIR_EXACT_S)) && span > 5 && !(solidBody(f.ref) && gearHeight(f.ref, C0, f.t) < 1e5)) {
      let S = { X: C0, V: f.V },
        tt = f.t;
      for (let k = 0; k < 1000 && tt < t - 1e-12; k++) {
        const c = coastHome(S.X, S.V, tt, t - tt);
        S = c;
        tt = c.t;
      }
      const w = f.w ?? [0, 0, 0];
      const ax = f.ax.map((a) => rotate(a, lin(w, t - f.t, w, 0))) as [Vec3, Vec3, Vec3];
      const X = lin(S.X, 1, onAxes(ax, com), -1 / M_METRES);
      return { X, V: lin(S.V, 1, cross(w, sub(X, S.X)), 1), ax, w, Vc: S.V };
    }
    const r0 = sub(C0, B0.pos),
      v0 = sub(f.V, B0.vel);
    const spin0 = secularSpin(f.ref, mu, r0, v0, 0, f.t);
    const kp = keplerProp(mu, r0, spin0 ? sub(v0, cross(spin0, r0)) : v0, t - f.t);
    // (the body's oblateness: the orbit's node and periapsis drift, as the flown craft's on rails)
    const kz = secularZonal(f.ref, mu, kp.r as Vec3, kp.v as Vec3, t - f.t, f.t);
    // (its orbit's decay in the thin air)
    const k = railsDecay(f.ref, mu, kz.r, kz.v, t - f.t);
    const spin = secularSpin(f.ref, mu, r0, v0, t - f.t, f.t);
    const C = lin(B1.pos, 1, k.r, 1),
      Vc = lin(lin(B1.vel, 1, k.v, 1), 1, spin ? cross(spin, k.r) : [0, 0, 0], 1);
    const r = lin(w, t - f.t, w, 0);
    const ax = f.ax.map((a) => rotate(a, r)) as [Vec3, Vec3, Vec3];
    const X = lin(C, 1, onAxes(ax, com), -1 / M_METRES);
    return { X, V: lin(Vc, 1, cross(w, sub(X, C)), 1), ax, w, Vc };
  }

  /**
   * A craft's pose at t (null: unknown — the flown one's before the controller gave it, the station's
   * when it is not known). The flown one's own is the controller's, at its time.
   * `exact` false — a drawing's (the map's paths, hundreds of samples a path) —: in the air's reach (below
   * ~300 km, no rails), the analytic coast however near — the flight's integrator ran from now to each
   * sample, minutes of a frozen page for the tumbling Endurance's at 220 km; on rails, exact still (cheap).
   */
  pose(id: VesselId, t: number, fromStation = false, exact = true): Pose | null {
    const group = this.assembly(id);
    // the root: the flown craft, else the station, else the one the assembly coasts as (fromStation: the
    // station even with the flown craft in the assembly — where the station carries it)
    let root: VesselId | "iss" | null = null;
    let P: Pose | null = null;
    // (the flown craft's place: the camera's — while it is flown; left, it coasts as the others)
    const flown = group.includes(this.active) && !(fromStation && group.includes("iss")) ? (this.activePose?.() ?? null) : null;
    if (flown) {
      root = this.active;
      P = flown;
    } else if (group.includes("iss")) {
      root = "iss";
      P = this.stationPose(t);
    } else {
      const anchor = group.find((g) => g !== "iss" && this.free[g as VesselId]) as VesselId | undefined;
      if (anchor) {
        root = anchor;
        P = this.coast(this.free[anchor]!, t, exact);
      }
    }
    if (!root || !P) return null;
    return (this.posesFrom(root, P, t).get(id) as Pose | undefined) ?? null;
  }

  /**
   * The places of an assembly's pieces from one of them (its pose at t): the links walked from it — the
   * station's frame turning (a point of it moves with ω × r), the craft's held still against each other.
   */
  posesFrom(root: VesselId | "iss", P: Pose, t: number): Map<VesselId | "iss", Pose> {
    const seen = new Set<VesselId | "iss">([root]);
    const poses = new Map<VesselId | "iss", Pose>([[root, P]]);
    const queue: (VesselId | "iss")[] = [root];
    let om: Vec3 | null = null;
    if (root === "iss") {
      const E = ourState("earth", t);
      const r = sub(P.X, E.pos),
        v = sub(P.V, E.vel);
      om = lin(cross(r, v), 1 / dot(r, r), r, 0);
    }
    while (queue.length) {
      const u = queue.shift()!;
      const Pu = poses.get(u)!;
      for (const l of this.links) {
        const fwd = l.a === u && !seen.has(l.b);
        const back = l.b === u && !seen.has(l.a);
        if (!fwd && !back) continue;
        const w = fwd ? l.b : l.a;
        let X: Vec3, ax: [Vec3, Vec3, Vec3];
        if (fwd) {
          X = lin(Pu.X, 1, onAxes(Pu.ax, l.c), 1 / M_METRES);
          ax = l.ax.map((c) => onAxes(Pu.ax, c)) as [Vec3, Vec3, Vec3];
        } else {
          // (a's frame in b's: the inverse — the axes transposed, the centre −Rᵀ c)
          const Rt: [Vec3, Vec3, Vec3] = [0, 1, 2].map((i) => [l.ax[0][i]!, l.ax[1][i]!, l.ax[2][i]!]) as [Vec3, Vec3, Vec3];
          const c = lin(onAxes(Rt, l.c), -1, l.c, 0);
          X = lin(Pu.X, 1, onAxes(Pu.ax, c), 1 / M_METRES);
          ax = Rt.map((col) => onAxes(Pu.ax, col)) as [Vec3, Vec3, Vec3];
        }
        // (a rigid assembly: each point's velocity the root's plus the turn's, ω × r)
        const spin = om ?? P.w ?? null;
        const V = spin ? lin(P.V, 1, cross(spin, sub(X, P.X)), 1) : Pu.V;
        poses.set(w, { X, V, ax: ax.map(unit) as [Vec3, Vec3, Vec3], w: om ?? P.w, Vc: P.Vc });
        seen.add(w);
        queue.push(w);
      }
    }
    return poses;
  }

  /** The ports a craft's links hold (their indices). */
  usedPorts(id: VesselId | "iss"): Set<number> {
    const used = new Set<number>();
    for (const l of this.links) {
      if (l.a === id) used.add(l.pa);
      if (l.b === id) used.add(l.pb);
    }
    return used;
  }

  /** Every craft but the flown one (or, none flown, all of them), where it is at t. */
  others(t: number, all = false): { id: VesselId; pose: Pose }[] {
    const out: { id: VesselId; pose: Pose }[] = [];
    for (const id of VESSEL_IDS) {
      if (id === this.active && !all) continue;
      const p = this.pose(id, t);
      if (p) out.push({ id, pose: p });
    }
    return out;
  }

  /** An assembly's mass [kg], its centre of mass and moment of inertia (a scalar: Σ m (k² + d²)) in one
   *  of its craft's frame [m] (the flown one's by default). */
  massProps(root: VesselId = this.active): {
    mass: number;
    com: Vec3;
    /** the mean moment of inertia (the tensor's trace / 3) [kg m²] — and the flown craft's own */
    inertia: number;
    own: number;
    /** the inertia tensor about the centre of mass, on the flown craft's axes [kg m²] */
    I: M3;
  } {
    // (each craft as heavy as its propellant left — the dry mass when its tank is empty —, its centre of
    // mass between its dry one and its tank's, its moments m k² scaled with its mass)
    const piece = (id: VesselId) => {
      const v = VESSELS[id];
      const left = this.massLeft(id);
      const m = v.mass * left;
      const prop = v.fuelKg ?? (this.tanks ? (id === "shuttle" ? PROP_FULL : v.mass * (1 - 1 / Math.max(this.tanks.massRatio, 1))) : 0);
      const dry = v.mass - prop;
      // (full: com; the tank's share burnt: the dry centre plus what is left at the tank)
      const comDry = prop > 0 ? lin(v.com, v.mass / dry, v.tank, -prop / dry) : v.com;
      const inTank = Math.max(m - dry, 0);
      let com = prop > 0 ? lin(comDry, dry / m, v.tank, inTank / m) : v.com;
      // (the Shuttle's forward module, seventeen metres before the others: its own place, full where the whole's centre is told)
      if (id === "shuttle" && prop > 0) {
        const full = LOADS.rcsF;
        com = lin(com, 1, sub(FWD_TANK, v.tank), (this.shuttle.kg.rcsF - full) / m);
      }
      return { m, com, k2: v.rg.map((r) => r * r) as Vec3 };
    };
    const me = piece(root);
    const own = (me.m * (me.k2[0] + me.k2[1] + me.k2[2])) / 3;
    const group = this.assembly(root).filter((v) => v !== "iss");
    if (group.length < 2) {
      const I: M3 = [
        [me.m * me.k2[0], 0, 0],
        [0, me.m * me.k2[1], 0],
        [0, 0, me.m * me.k2[2]],
      ];
      if (root === "shuttle" && (this.stack || this.cargo)) {
        const more = this.cargo ? [this.cargo] : [];
        const W = withStack({ mass: me.m, com: me.com as [number, number, number], I }, this.stack, more);
        return { ...W, inertia: (W.I[0][0] + W.I[1][1] + W.I[2][2]) / 3, own };
      }
      return { mass: me.m, com: me.com, inertia: own, own, I };
    }
    // each piece's frame in the flown one's (the links walked from it)
    const frames = new Map<VesselId, { c: Vec3; ax: [Vec3, Vec3, Vec3] }>([
      [
        root,
        {
          c: [0, 0, 0],
          ax: [
            [1, 0, 0],
            [0, 1, 0],
            [0, 0, 1],
          ],
        },
      ],
    ]);
    const queue: VesselId[] = [root];
    while (queue.length) {
      const u = queue.shift()!;
      const F = frames.get(u)!;
      for (const l of this.links) {
        if (l.a === "iss") continue;
        const fwd = l.a === u && !frames.has(l.b);
        const back = l.b === u && !frames.has(l.a as VesselId);
        if (!fwd && !back) continue;
        const w = (fwd ? l.b : l.a) as VesselId;
        let c: Vec3, ax: [Vec3, Vec3, Vec3];
        if (fwd) {
          c = l.c;
          ax = l.ax;
        } else {
          const Rt: [Vec3, Vec3, Vec3] = [0, 1, 2].map((i) => [l.ax[0][i]!, l.ax[1][i]!, l.ax[2][i]!]) as [Vec3, Vec3, Vec3];
          c = lin(onAxes(Rt, l.c), -1, l.c, 0);
          ax = Rt;
        }
        frames.set(w, { c: lin(F.c, 1, onAxes(F.ax, c), 1), ax: ax.map((v) => onAxes(F.ax, v)) as [Vec3, Vec3, Vec3] });
        queue.push(w);
      }
    }
    let mass = 0;
    let com: Vec3 = [0, 0, 0];
    for (const [id, F] of frames) {
      const p = piece(id);
      mass += p.m;
      com = lin(com, 1, lin(F.c, 1, onAxes(F.ax, p.com), 1), p.m);
    }
    com = lin(com, 1 / mass, com, 0);
    // (the tensor: each piece's own turned onto the flown craft's axes, R diag(m k²) Rᵀ, and Steiner's
    // m (|d|² E − d dᵀ) for its centre off the assembly's)
    const I: M3 = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ];
    for (const [id, F] of frames) {
      const p = piece(id);
      const d = sub(lin(F.c, 1, onAxes(F.ax, p.com), 1), com);
      const dd = dot(d, d);
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 3; j++) {
          let own = 0;
          for (let k = 0; k < 3; k++) own += F.ax[k]![i]! * p.m * p.k2[k]! * F.ax[k]![j]!;
          I[i]![j]! += own + p.m * ((i === j ? dd : 0) - d[i]! * d[j]!);
        }
    }
    return { mass, com, inertia: (I[0]![0]! + I[1]![1]! + I[2]![2]!) / 3, own, I };
  }

  /**
   * The craft coasting on their own, flown to t as the flown craft falls (our-coast.ts coastHome: the same
   * integrator, frame by frame — called at each frame's start): a rendezvous with them is exact, the
   * analytic coast (Kepler, the J2's mean drift) left to the moments between frames and to the plans' far
   * looks. Their centre of mass moved, their turn kept. A craft near a ground (within 100 km of it: set
   * down, or on its way down) is left to the analytic coast — no ground of its own in that fall.
   */
  stepFree(t: number) {
    for (const id of VESSEL_IDS) {
      const f = this.free[id];
      if (!f || !(t > f.t) || f.ground) continue;
      const com = f.com ?? [0, 0, 0];
      const C0 = lin(f.X, 1, onAxes(f.ax, com), 1 / M_METRES);
      const ref = referenceBody(C0, f.t);
      if (solidBody(ref) && gearHeight(ref, C0, f.t) < 1e5) continue;
      const c = coastHome(C0, f.V, f.t, t - f.t);
      const w = f.w ?? [0, 0, 0];
      const ax = f.ax.map((a) => rotate(a, lin(w, c.t - f.t, w, 0))) as [Vec3, Vec3, Vec3];
      const E = ourState("earth", c.t);
      const near = Math.hypot(...sub(c.X, E.pos)) * M_METRES < 1.5e9;
      this.free[id] = { ...f, X: lin(c.X, 1, onAxes(ax, com), -1 / M_METRES), V: c.V, ax, t: c.t, ref: near ? "earth" : "sun" };
    }
  }

  /** Sets a craft coasting from a pose (the body it coasts around: the Earth near it, else the Sun). */
  /** Sets a craft coasting: its pose, its assembly's centre-of-mass velocity `Vc` (default: its own
   *  velocity), the assembly's turn and that centre in its frame [m]. */
  setFree(id: VesselId, p: Pose, t: number, com: Vec3 = [0, 0, 0], ground?: string) {
    const E = ourState("earth", t);
    const near = Math.hypot(...sub(p.X, E.pos)) * M_METRES < 1.5e9;
    const w = p.w && Math.hypot(...p.w) > 0 ? p.w : undefined;
    // (on a ground: held to it in its turning frame — its axes as points a little off its place)
    let g: FreeState["ground"];
    if (ground) {
      const q = toBodyFixed(ground, p.X, t);
      const ax = p.ax.map((a) => {
        const d = sub(toBodyFixed(ground, lin(p.X, 1, a, GROUND_EPS), t), q);
        return lin(d, 1 / GROUND_EPS, d, 0);
      }) as [Vec3, Vec3, Vec3];
      g = { body: ground, q, ax };
    }
    this.free[id] = { X: p.X, V: p.Vc ?? p.V, ax: p.ax, w: g ? undefined : w, com, t, ref: near ? "earth" : "sun", ground: g };
  }

  /** A link's other craft frame relative to one: b's centre and axes in a's frame, from their poses. */
  static relative(a: Pose, b: Pose): { c: Vec3; ax: [Vec3, Vec3, Vec3] } {
    return { c: inAxes(a.ax, lin(sub(b.X, a.X), M_METRES, b.X, 0)), ax: b.ax.map((v) => inAxes(a.ax, v)) as [Vec3, Vec3, Vec3] };
  }

  /** Serialised for the URL / a saved scene. */
  toJSON() {
    return { free: this.free, links: this.links };
  }
}

export const fleet = new Fleet();
// (its gear the flight's from the start)
setGear(GEARS[fleet.active]!.height);

/**
 * The fleet's start near the Earth (a scene's): the Endurance on a circular orbit 800 km up, the Lander
 * on one 500 km up, both in the space station's plane (a rendezvous needs no change of plane) — the
 * Lander 25° ahead of the station, the Endurance 40° behind it; flying along their velocity, their top
 * to the zenith. The craft flown keeps its own place; the Ranger, when it is not flown, docked on the
 * Endurance's fore port (as in the film).
 */
export function fleetStart(t: number, active: VesselId): Record<SpacecraftId, Pose> {
  fleet.active = active;
  fleet.free = {};
  fleet.config = {};
  fleet.hole = {};
  fleet.systems = {};
  fleet.links = [];
  const mu = solarBody("earth")!.mass;
  const E = ourState("earth", t);
  const iss = issOrbit(t);
  // (the station's plane, or 51.6° from the equator)
  let e1: Vec3, h: Vec3;
  if (iss) {
    e1 = unit(sub(iss.X, E.pos));
    h = unit(cross(sub(iss.X, E.pos), sub(iss.V, E.vel)));
  } else {
    const i = (51.6 * Math.PI) / 180;
    e1 = [1, 0, 0];
    h = [0, -Math.sin(i), Math.cos(i)];
  }
  const e2 = cross(h, e1);
  const R = solarBody("earth")!.radius;
  const circ = (altKm: number, du: number): Pose => {
    const r = R + (altKm * 1e3) / M_METRES;
    const u = (du * Math.PI) / 180;
    const rh = lin(e1, Math.cos(u), e2, Math.sin(u));
    const vh = lin(e1, -Math.sin(u), e2, Math.cos(u));
    const z = vh,
      y = rh,
      x = cross(y, z);
    return { X: lin(E.pos, 1, rh, r), V: lin(E.vel, 1, vh, Math.sqrt(mu / r)), ax: [x, y, z] };
  };
  // (the Shuttle: on its way to the station, 340 km up, 12° behind it)
  const end = circ(800, -40),
    lan = circ(500, 25),
    sht = circ(340, -12);
  if (active !== "endurance") fleet.setFree("endurance", end, t);
  if (active !== "lander") fleet.setFree("lander", lan, t);
  if (active !== "shuttle") fleet.setFree("shuttle", sht, t);
  // (the Ranger on the Endurance's fore port, its rear hatch in, its top along the Endurance's)
  const host = VESSELS.endurance.ports[0]!,
    guest = VESSELS.ranger.ports[0]!;
  const { c, ax } = dockedFrame(guest, host, [0, 1, 0]);
  if (active !== "ranger") fleet.links.push({ a: "endurance", b: "ranger", pa: 0, pb: 0, c, ax });
  const ran: Pose = {
    X: lin(end.X, 1, onAxes(end.ax, c), 1 / M_METRES),
    V: end.V,
    ax: ax.map((v) => onAxes(end.ax, v)) as [Vec3, Vec3, Vec3],
  };
  return { endurance: end, lander: lan, ranger: ran, shuttle: sht };
}

/** The tumbling Endurance's start (fleetSpinStart): its height [km], its turn about its axis [rpm], the Ranger out on its fore port's axis [m]. */
export const SPIN_START = { altKm: 300, rpm: 3, rangerM: 150 };

/**
 * The film's docking near the Earth: the Endurance in a low orbit (300 km, in the station's plane — clear of the air: on rails, its hull cold), turning
 * about its long axis — its hub's — at 3 rpm, the Lander docked on its hub's aft port; the Ranger flown,
 * 150 m out on the fore port's axis, its rear hatch to it, at rest against the Endurance's centre of mass
 * and not turning: to dock it must match the turn (dockCheck: the turn's too), then the assembly's turn is
 * stopped (the SAS, against the assembly's inertia), then the Endurance flown up to 400 km.
 */
export function fleetSpinStart(t: number, o: Partial<typeof SPIN_START> = {}): Record<SpacecraftId, Pose> {
  const S = { ...SPIN_START, ...o };
  const { shuttle } = fleetStart(t, "ranger");
  fleet.free = {};
  fleet.setFree("shuttle", shuttle, t);
  fleet.links = [];
  const mu = solarBody("earth")!.mass;
  const E = ourState("earth", t);
  const iss = issOrbit(t);
  let e1: Vec3, h: Vec3;
  if (iss) {
    e1 = unit(sub(iss.X, E.pos));
    h = unit(cross(sub(iss.X, E.pos), sub(iss.V, E.vel)));
  } else {
    const i = (51.6 * Math.PI) / 180;
    e1 = [1, 0, 0];
    h = [0, -Math.sin(i), Math.cos(i)];
  }
  const e2 = cross(h, e1);
  const r = solarBody("earth")!.radius + (S.altKm * 1e3) / M_METRES;
  // (its long axis along its motion, its top to the zenith; the turn about that axis, right-handed)
  const z = e2,
    y = e1,
    x = cross(y, z);
  const end: Pose = { X: lin(E.pos, 1, e1, r), V: lin(E.vel, 1, e2, Math.sqrt(mu / r)), ax: [x, y, z] };
  const w = lin(z, (S.rpm * 2 * Math.PI * M_SECONDS) / 60, z, 0);
  // (the Lander on the hub's aft port, its dorsal hatch in)
  const aft = dockedFrame(VESSELS.lander.ports[0]!, VESSELS.endurance.ports[1]!, [1, 0, 0]);
  fleet.links.push({ a: "endurance", b: "lander", pa: 1, pb: 0, c: aft.c, ax: aft.ax });
  // (the assembly's centre of mass on the axis: the hub's ports are on it)
  const com = fleet.massProps("endurance").com;
  fleet.setFree("endurance", { ...end, w }, t, com);
  const lan: Pose = {
    X: lin(end.X, 1, onAxes(end.ax, aft.c), 1 / M_METRES),
    V: end.V,
    ax: aft.ax.map((v) => onAxes(end.ax, v)) as [Vec3, Vec3, Vec3],
    w,
  };
  // (the Ranger docked on the fore port, then backed out along its axis — not turning)
  const host = VESSELS.endurance.ports[0]!;
  const fore = dockedFrame(VESSELS.ranger.ports[0]!, host, [0, 1, 0]);
  const c = lin(fore.c, 1, host.axis, S.rangerM);
  const ran: Pose = {
    X: lin(end.X, 1, onAxes(end.ax, c), 1 / M_METRES),
    V: end.V,
    ax: fore.ax.map((v) => onAxes(end.ax, v)) as [Vec3, Vec3, Vec3],
  };
  return { endurance: { ...end, w }, lander: lan, ranger: ran, shuttle };
}

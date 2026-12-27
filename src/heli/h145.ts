import { freshRotor, type RotorSpec, type RotorState, stepRotor } from "./rotor";

// The Airbus H145 (MBB-BK117 D-3) as it flies (docs/PLAN-NAVETTE-HELICOPTERES.md, H0): its bearingless main rotor of five blades, its shrouded
// tail rotor (the Fenestron), its two Arriel 2E, its hull in the wind, its fins. Its figures: EASA's type certificate data sheet R.010, section
// 11 (diameters, blades, torque and rotor speed limits, masses, centre of gravity, speeds) and Airbus's own technical page (667 kW an engine at
// take-off; a hover at 3 800 kg up to 2 729 m out of the ground effect, 3 807 m in it; a cruise of 241 km/h). What neither gives — the blade's
// chord, its twist, its flapping frequency, the inertias, the hull's drag — is taken from the BK117's family and said so on its line.
//
// Craft axes: x to the nose, y to the left, z up; from the centre of gravity. SI, radians. Pure but for its own state, stepped.

export type V3 = [number, number, number];

export const H145_MAIN: RotorSpec = {
  R: 5.4,
  // (0.325 m on the BK117's four blades; the five are narrower at the same lifting area)
  chord: 0.29,
  blades: 5,
  // (383 turns a minute on the 11 m rotor, the same tip speed: 221 m/s)
  omega: 40.9,
  root: 0.18,
  twist: (-10 * Math.PI) / 180,
  // (a blade of some 38 kg)
  flapInertia: 300,
  // (bearingless: stiffer than a hinged blade, the family's 1.1)
  nu: 1.1,
  slope: 5.9,
  clMax: 1.45,
  cd0: 0.0094,
  cdA2: 0.42,
  machDd: 0.78,
  inertia: 1550,
};

/** the Fenestron: ten blades of 1.15 m of diameter in a duct through the fin */
export const FENESTRON = {
  R: 0.575,
  blades: 10,
  /** behind and over the centre of gravity [m] */
  arm: 6.35,
  up: 0.55,
  /** its speed at 100 % of the main rotor's [rad/s] (a tip speed of 215 m/s) */
  omega: 374,
  /** what the duct saves on an open rotor's induced power: the air leaves it as wide as it came, σ = A∞/A (Leishman 6.10: 1 to 1.25) */
  duct: 1.12,
  /** the power its blades take at no thrust, 100 % [W], its growth with the thrust */
  idle: 9_000,
  /** the most it pushes [N]: a hover's anticouple with a third to spare for the turns */
  most: 4_600,
  least: -2_300,
} as const;

/** an engine: Arriel 2E. The transmission's 100 % of torque is one engine's continuous rating with the other out. Two engines' 95 % at take-off
 *  is 2 × 528 kW at 100 % of the rotor's speed, their continuous 74 % 2 × 411 kW. */
export const TORQUE_100 = 555_800;
export const LIMITS = {
  /** the torque an engine may give [share]: both running, for take-off (30 min) and continuous; one alone, 30 s, 2 min, continuous */
  takeoff: 0.95,
  continuous: 0.74,
  oei30s: 1.5,
  oei2min: 1.43,
  oeiContinuous: 1,
  /** the rotor's speed [share]: engines on, engines off (heavier than 2 250 kg) */
  nrMin: 0.94,
  nrMax: 1.075,
  nrOffMin: 0.85,
  nrOffMax: 1.09,
  /** never exceeded [m/s]: at the sea, power on; one engine out; none */
  vne: 77.17,
  vneOei: 56.6,
  vneOff: 46.3,
  mass: 3800,
  ceiling: 6095,
} as const;
/** what an engine's gas can give at the sea, 15 °C [W]: for take-off, 30 s with the other out (Safran: 894, 1 072 hp) */
const GAS = { takeoff: 667_000, oei30s: 800_000 };
/** the power left at a density `sigma` of the sea's, the inlets, the exhausts and the air bled taking their part */
export const gasPower = (rating: keyof typeof GAS, sigma: number) => GAS[rating] * 0.92 * sigma;

/** the hull's drag areas [m²]: head on (its skids, its mast), from the side, from above; the wake's own load on it is a share of the lift */
const HULL = { front: 2.1, side: 7, top: 7.5 };
/** the mast's tilt to the nose [rad]: a hover with the hull near level, a fast flight not nose down */
const MAST = 0.087;
const HUB: V3 = [0.09, 0, 1.75];
/** the tailplane [m²], its place, its set angle; the fins (the shroud's own, the two at the plane's ends) */
const PLANE = { area: 1.15, x: -5.35, z: 0.35, slope: 3.7, set: -0.035, max: 1.1 };
const FIN = { area: 1.9, x: -6.1, z: 0.8, slope: 2.9, set: 0.075, max: 1.1 };

export interface HeliState {
  rotor: RotorState;
  /** the engines' torque now, share of 100 % each; the power turbines drive the rotor through a freewheel */
  torque: [number, number];
}
export const freshHeli = (on = true): HeliState => ({ rotor: freshRotor(H145_MAIN, on), torque: [0, 0] });

export interface HeliIn {
  dt: number;
  rho: number;
  a: number;
  mass: number;
  /** the craft's velocity through the air, its turn rates, craft axes */
  vel: V3;
  rate: V3;
  /** the controls, −1 … 1; the collective 0 … 1; the pedals: + turns the nose to the left */
  collective: number;
  fore: number;
  left: number;
  pedal: number;
  /** the centre of gravity over the ground [m] */
  height: number;
  /** each engine turning, its governor holding the rotor's speed */
  engines: readonly [boolean, boolean];
  /** each engine's main switch on « idle »: it turns, it carries nothing while the other is on « flight » */
  idle?: readonly [boolean, boolean];
  /** the rotor's speed asked [share] */
  nr?: number;
  /** the tail fan driven (1, when not given), or not (0: its shaft broken) */
  fan?: number;
}
export interface HeliOut {
  /** on the craft but its weight, craft axes, about the centre of gravity */
  force: V3;
  moment: V3;
  /** the rotor's speed, each engine's torque (shares) */
  nr: number;
  torque: [number, number];
  /** the powers [W]: what the main rotor takes, the tail's, the engines' */
  main: number;
  tail: number;
  shaft: number;
  /** what all of it takes at the shaft: over `shaft`, the rotor slows */
  need: number;
  thrust: number;
  tailThrust: number;
  stall: number;
  ring: number;
  down: number;
}

/** the controls' travel at the blades [rad] */
export const PITCH = { low: 0.035, high: 0.32, fore: 0.21, aft: 0.13, side: 0.105 };
/** the gearbox, the hydraulics, the generators [W] and their share of what goes through */
const LOSS = { fixed: 14_000, share: 0.025 };

const RHO0 = 1.225;
const soft = (x: number, max: number) => max * Math.tanh(x / max);
/** a flat lifting surface: `v` along the nose, `w` across it, to its lift's side [N] */
const surface = (s: { area: number; slope: number; set: number; max: number }, rho: number, along: number, across: number) => {
  const v2 = along * along + across * across;
  const angle = Math.atan2(across, Math.max(Math.abs(along), 1e-3)) + s.set;
  return 0.5 * rho * v2 * s.area * soft(s.slope * angle, s.max);
};

/** The Fenestron pushing `T` [N] (+ : the tail to the right, the nose to the left) in air of `rho`: its power [W] */
export function fenestronPower(T: number, rho: number, omega = 1, blow = 0): number {
  const F = FENESTRON;
  const area = Math.PI * F.R ** 2;
  // (ducted: half the wake's speed is not lost; the craft's way across the fin feeds it or fights it)
  const vi = Math.sqrt(Math.abs(T) / (2 * rho * area * 2 * F.duct)) * 1.18;
  return (F.idle * omega ** 3 * rho) / RHO0 + Math.abs(T) * vi * 1.15 + Math.max(0, T * blow) * 0.5;
}

export function stepHeli(X: HeliState, i: HeliIn): HeliOut {
  const S = H145_MAIN;
  const R = X.rotor;
  const [vx, vy, vz] = i.vel;
  const [p, q, r] = i.rate;
  const cm = Math.cos(MAST),
    sm = Math.sin(MAST);
  // ---- the main rotor, in its mast's axes (tilted to the nose)
  const hv: V3 = [vx + q * HUB[2], vy - p * HUB[2] + r * HUB[0], vz - q * HUB[0]];
  const m = stepRotor(S, R, {
    dt: i.dt,
    rho: i.rho,
    a: i.a,
    vel: [hv[0] * cm - hv[2] * sm, hv[1], hv[0] * sm + hv[2] * cm],
    rate: [p * cm - r * sm, q, p * sm + r * cm],
    collective: PITCH.low + (PITCH.high - PITCH.low) * i.collective,
    fore: i.fore * (i.fore > 0 ? PITCH.fore : PITCH.aft),
    left: i.left * PITCH.side,
    height: i.height + HUB[2],
  });
  const F: V3 = [m.force[0] * cm + m.force[2] * sm, m.force[1], -m.force[0] * sm + m.force[2] * cm];
  // (its torque: the air holds the blades back clockwise; what turns them turns the hull the other way)
  const M: V3 = [
    HUB[1] * F[2] - HUB[2] * F[1] + m.moment[0] * cm - 0 * sm,
    HUB[2] * F[0] - HUB[0] * F[2] + m.moment[1],
    HUB[0] * F[1] - m.moment[0] * sm,
  ];

  // ---- the engines: a governor for the rotor's speed, a freewheel
  const share = R.omega / S.omega;
  const sigma = i.rho / RHO0;
  const n = (i.engines[0] ? 1 : 0) + (i.engines[1] ? 1 : 0);
  const omF = FENESTRON.omega * share;

  // ---- the Fenestron: a pitch, a thrust by its speed squared, less by the wind it is already blown with
  const across = vy - r * FENESTRON.arm - p * FENESTRON.up;
  const ask = i.pedal >= 0 ? i.pedal * FENESTRON.most : -i.pedal * FENESTRON.least;
  // (its axis: + pushes the tail to the right, the air to the left; the tail going right already, it finds less)
  const driven = i.fan ?? 1;
  const tailThrust = driven * sigma * share * share * (ask + across * 28 * (omF / FENESTRON.omega));
  const tail = driven * fenestronPower(tailThrust, i.rho, share, -across);
  F[1] -= tailThrust;
  M[0] += tailThrust * FENESTRON.up;
  M[2] += tailThrust * FENESTRON.arm;

  // ---- the hull, its tailplane, its fins (in the wake's shade in a hover)
  const V = Math.hypot(vx, vy, vz);
  const half = 0.5 * i.rho;
  F[0] -= half * V * vx * HULL.front;
  F[1] -= half * V * vy * HULL.side;
  F[2] -= half * V * vz * HULL.top;
  // (the wake on the hull's top)
  F[2] -= 0.035 * m.thrust * Math.max(0, 1 - Math.hypot(vx, vy) / 25);
  // (a bare hull goes nose about in the wind)
  M[1] += half * V * vz * 2.2;
  M[2] += half * V * vy * 2.4 * -1;
  const wz = vz - q * PLANE.x - 0.9 * m.down * Math.min(1, Math.abs(vx) / 35) * 0.5;
  const lift = surface(PLANE, i.rho, vx, -wz);
  F[2] += lift;
  M[1] -= PLANE.x * lift;
  const wy = vy + r * FIN.x - p * FIN.z;
  // (its set angle eases the Fenestron in cruise: the tail pushed to the right)
  const push = surface(FIN, i.rho, vx, wy);
  F[1] -= push;
  M[0] += FIN.z * push;
  M[2] -= FIN.x * push;

  // ---- the shaft
  const need = m.power + tail + LOSS.fixed * share;
  const idle = [0, 1].map((k) => i.engines[k]! && !!i.idle?.[k]) as [boolean, boolean];
  // (those that carry: on « flight »; both on « idle », the rotor held at three quarters of its speed)
  const carry = [0, 1].filter((k) => i.engines[k] && !idle[k]).length;
  const all = carry === 0 && n > 0;
  const want = (i.nr ?? 1) * (all ? 0.75 : 1);
  const share2 = all ? n : carry;
  let shaft = 0;
  for (const k of [0, 1] as const) {
    let t = 0;
    if (idle[k] && !all) t = 0.02;
    else if (i.engines[k]) {
      const most =
        share2 === 2
          ? Math.min(LIMITS.takeoff * 1.095, gasPower("takeoff", sigma) / TORQUE_100)
          : Math.min(LIMITS.oei30s, gasPower("oei30s", sigma) / TORQUE_100);
      // (what is needed, more the slower the rotor turns)
      t = Math.min(Math.max(need / (1 - LOSS.share) / share2 / TORQUE_100 / Math.max(share, 0.3) + (want - share) * 9, 0), most);
    }
    // (the gas follows in half a second)
    X.torque[k] += (t - X.torque[k]) * (1 - Math.exp(-i.dt / (i.engines[k] ? 0.35 : 0.8)));
    if (i.engines[k]) shaft += X.torque[k] * TORQUE_100 * share;
  }
  const net = shaft * (1 - LOSS.share) - need;
  R.omega = Math.min(Math.max(R.omega + ((net / Math.max(R.omega, 4)) * i.dt) / S.inertia, 0), 1.25 * S.omega);
  M[2] -= (shaft * (1 - LOSS.share) - tail) / Math.max(R.omega, 4);

  return {
    force: F,
    moment: M,
    nr: R.omega / S.omega,
    torque: [X.torque[0], X.torque[1]],
    main: m.power,
    tail,
    shaft,
    need: need / (1 - LOSS.share),
    thrust: m.thrust,
    tailThrust,
    stall: m.stall,
    ring: m.ring,
    down: m.down,
  };
}

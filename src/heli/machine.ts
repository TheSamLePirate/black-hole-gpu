import { freshRotor, type RotorSpec, type RotorState, stepRotor } from "./rotor";

// A helicopter as it flies (docs/PLAN-NAVETTE-HELICOPTERES.md, H0, H8): its main rotor, its shrouded tail rotor (the Fenestron), its engine or
// its two, its hull in the wind, its fins. What it is — its figures — is a machine's sheet: the H145's (h145.ts), the EC130's (ec130.ts).
//
// Craft axes: x to the nose, y to the left, z up; from the centre of gravity. SI, radians. Pure but for its own state, stepped.

export type V3 = [number, number, number];
export type HeliId = "h145" | "ec130";

export interface Surface {
  area: number;
  x: number;
  z: number;
  slope: number;
  set: number;
  max: number;
}
export interface HeliMachine {
  id: HeliId;
  main: RotorSpec;
  /** which way its rotor turns, seen from above: 1 counter-clockwise (the H145), −1 clockwise (the French ones) */
  turn: 1 | -1;
  /** the Fenestron: its radius, its blades; behind and over the centre of gravity [m]; its speed at 100 % of the main rotor's [rad/s]; what
   *  the duct saves on an open rotor's induced power (σ = A∞/A, Leishman 6.10: 1 to 1.25); the power its blades take at no thrust [W]; the
   *  most it pushes against the main rotor's torque [N], the other way */
  fan: { R: number; blades: number; arm: number; up: number; omega: number; duct: number; idle: number; most: number; least: number };
  /** how many engines it has; the second of an only one's is never there */
  engines: 1 | 2;
  /** an engine's 100 % of torque at 100 % of the rotor's speed [W] */
  torque100: number;
  limits: {
    /** the torque an engine may give [share]: all running, for take-off (30 min) and continuous; one alone of two, 30 s, 2 min, continuous */
    takeoff: number;
    continuous: number;
    /** (what the governor lets it reach for a moment, over the take-off's) */
    transient: number;
    oei30s: number;
    oei2min: number;
    oeiContinuous: number;
    /** the rotor's speed [share]: engines on, engines off */
    nrMin: number;
    nrMax: number;
    nrOffMin: number;
    nrOffMax: number;
    /** never exceeded [m/s]: at the sea, power on; one engine out; none */
    vne: number;
    vneOei: number;
    vneOff: number;
    mass: number;
    /** with a load on its hook, the load counted [kg] */
    slung: number;
    ceiling: number;
  };
  /** what an engine's gas can give at the sea, 15 °C [W]: for take-off, 30 s with the other out */
  gas: { takeoff: number; oei30s: number };
  /** the hull's drag areas [m²]: head on (its skids, its mast), from the side, from above */
  hull: { front: number; side: number; top: number };
  /** the mast's tilt to the nose [rad]; the rotor's centre, from the centre of gravity [m] */
  mast: number;
  hub: V3;
  /** the tailplane [m²], its place, its set angle; the fins */
  plane: Surface;
  fin: Surface;
  /** the controls' travel at the blades [rad] */
  pitch: { low: number; high: number; fore: number; aft: number; side: number };
  /** the gearbox, the hydraulics, the generators [W] and their share of what goes through */
  loss: { fixed: number; share: number };
  /** the belly hook: where, the most it bears [kg]; whether it has a hoist (line.ts HOIST: the H145's); its four floats along its skids */
  hook: { at: V3; most: number };
  hoist: boolean;
  floats: readonly V3[];
  /** the moments of inertia at a middling load [kg m²] */
  inertia: V3;
  /** its empty mass with its crew, a full tank, what it takes off with [kg] */
  empty: number;
  tank: number;
  fuel: number;
  /** where it touches, from its centre of gravity; what is not made to */
  skids: readonly V3[];
  frail: readonly { at: V3; what: "hull" | "tail" | "rotor" }[];
}
/** the rotor's tips at eight of its turn's places, for `frail` */
export const tips = (hub: V3, R: number) =>
  Array.from({ length: 8 }, (_, k) => ({
    at: [hub[0] + R * Math.cos((k * Math.PI) / 4), hub[1] + R * Math.sin((k * Math.PI) / 4), hub[2]] as V3,
    what: "rotor" as const,
  }));

export interface HeliState {
  rotor: RotorState;
  /** the engines' torque now, share of 100 % each; the power turbines drive the rotor through a freewheel */
  torque: [number, number];
}
export const freshHeli = (M: HeliMachine, on = true): HeliState => ({ rotor: freshRotor(M.main, on), torque: [0, 0] });
/** the power left of an engine's gas at a density `sigma` of the sea's [W], the inlets, the exhausts and the air bled taking their part */
export const gasPower = (M: HeliMachine, rating: keyof HeliMachine["gas"], sigma: number) => M.gas[rating] * 0.92 * sigma;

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

const RHO0 = 1.225;
const soft = (x: number, max: number) => max * Math.tanh(x / max);
/** a flat lifting surface: `v` along the nose, `w` across it, to its lift's side [N] */
const surface = (s: Surface, rho: number, along: number, across: number) => {
  const v2 = along * along + across * across;
  const angle = Math.atan2(across, Math.max(Math.abs(along), 1e-3)) + s.set;
  return 0.5 * rho * v2 * s.area * soft(s.slope * angle, s.max);
};

/** The Fenestron pushing `T` [N] (+ : the tail to the right, the nose to the left) in air of `rho`: its power [W] */
export function fenestronPower(M: HeliMachine, T: number, rho: number, omega = 1, blow = 0): number {
  const F = M.fan;
  const area = Math.PI * F.R ** 2;
  // (ducted: half the wake's speed is not lost; the craft's way across the fin feeds it or fights it)
  const vi = Math.sqrt(Math.abs(T) / (2 * rho * area * 2 * F.duct)) * 1.18;
  return (F.idle * omega ** 3 * rho) / RHO0 + Math.abs(T) * vi * 1.15 + Math.max(0, T * blow) * 0.5;
}

/** A step of the machine `K`. One whose rotor turns clockwise is worked out in a mirror — its left for its right —, its answer turned back. */
export function stepHeli(X: HeliState, i: HeliIn, K: HeliMachine): HeliOut {
  if (K.turn === 1) return stepLeft(X, i, K);
  const o = stepLeft(
    X,
    { ...i, vel: [i.vel[0], -i.vel[1], i.vel[2]], rate: [-i.rate[0], i.rate[1], -i.rate[2]], left: -i.left, pedal: -i.pedal },
    K,
  );
  const [f, m] = [o.force, o.moment];
  return { ...o, force: [f[0], -f[1], f[2]], moment: [-m[0], m[1], -m[2]], tailThrust: -o.tailThrust };
}
function stepLeft(X: HeliState, i: HeliIn, K: HeliMachine): HeliOut {
  const S = K.main,
    { fan: FAN, hub: HUB, plane: PLANE, fin: FIN, hull: HULL, pitch: PITCH, loss: LOSS, limits: LIMITS, torque100 } = K;
  const R = X.rotor;
  const [vx, vy, vz] = i.vel;
  const [p, q, r] = i.rate;
  const cm = Math.cos(K.mast),
    sm = Math.sin(K.mast);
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
  // (an only engine: the second is not there)
  const runs = [i.engines[0], K.engines === 2 && i.engines[1]] as const;
  const n = (runs[0] ? 1 : 0) + (runs[1] ? 1 : 0);
  const omF = FAN.omega * share;

  // ---- the Fenestron: a pitch, a thrust by its speed squared, less by the wind it is already blown with
  const across = vy - r * FAN.arm - p * FAN.up;
  const ask = i.pedal >= 0 ? i.pedal * FAN.most : -i.pedal * FAN.least;
  // (its axis: + pushes the tail to the right, the air to the left; the tail going right already, it finds less)
  const driven = i.fan ?? 1;
  const tailThrust = driven * sigma * share * share * (ask + across * 28 * (omF / FAN.omega));
  const tail = driven * fenestronPower(K, tailThrust, i.rho, share, -across);
  F[1] -= tailThrust;
  M[0] += tailThrust * FAN.up;
  M[2] += tailThrust * FAN.arm;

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
  const idle = [0, 1].map((k) => runs[k]! && !!i.idle?.[k]) as [boolean, boolean];
  // (those that carry: on « flight »; both on « idle », the rotor held at three quarters of its speed)
  const carry = [0, 1].filter((k) => runs[k] && !idle[k]).length;
  const all = carry === 0 && n > 0;
  const want = (i.nr ?? 1) * (all ? 0.75 : 1);
  const share2 = all ? n : carry;
  let shaft = 0;
  for (const k of [0, 1] as const) {
    let t = 0;
    if (idle[k] && !all) t = 0.02;
    else if (runs[k]) {
      const most =
        share2 === K.engines
          ? Math.min(LIMITS.transient, gasPower(K, "takeoff", sigma) / torque100)
          : Math.min(LIMITS.oei30s, gasPower(K, "oei30s", sigma) / torque100);
      // (what is needed, more the slower the rotor turns)
      t = Math.min(Math.max(need / (1 - LOSS.share) / share2 / torque100 / Math.max(share, 0.3) + (want - share) * 9, 0), most);
    }
    // (the gas follows in half a second)
    X.torque[k] += (t - X.torque[k]) * (1 - Math.exp(-i.dt / (runs[k] ? 0.35 : 0.8)));
    if (runs[k]) shaft += X.torque[k] * torque100 * share;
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

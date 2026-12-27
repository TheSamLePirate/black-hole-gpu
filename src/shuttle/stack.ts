// The Space Shuttle's stack in flight (docs/PLAN-NAVETTE-HELICOPTERES.md, N6b): the tank and the two boosters as the craft carries them —
// their masses where they are, on the orbiter's axes (x its left, y its top, z its nose) —, the push of the engines and the boosters through
// the whole's centre of mass and the turn their nozzles give it, the air on it. Pure; src/controller/ascent.ts flies it.
import type { AeroOut, Air as FlightAir, V3 } from "../aero";
import { heatFlux } from "../aero";
import { BOOSTERS } from "./ascent-data";
import { boosters, ENGINE, mainEngines, MASS, SREF, stackDrag } from "./ascent";

/** What is still hung under the orbiter: the propellant left in the tank [kg], the time since the boosters' ignition [s]; null: gone. */
export interface Stack {
  tank: number | null;
  boost: number | null;
}
export const fullStack = (): Stack => ({ tank: MASS.propellant, boost: 0 });

/** the tank's axis under the orbiter's origin [m]; the boosters' either side of it (the meshes': launch/parts.ts STACK) */
const AXIS_Y = -5.3;
const SIDE = 6.35;
/** along the nose [m]: the oxygen tank's bottom and height, the hydrogen's, the tank's shell, the boosters' middle */
const LOX = { z: 18.2, h: 15 },
  LH2 = { z: -12, h: 29 },
  SHELL = 9,
  BOOSTER_Z = 5.2;
/** six parts of oxygen for one of hydrogen */
const LOX_SHARE = 6 / 7;
/** the engines' gimbals: the three's middle [m]; how far a nozzle turns to steer [rad], a part of it kept for the trim */
export const GIMBAL: V3 = [0, 2.85, -12.3];
const SWING = (4 * Math.PI) / 180;

/** the boosters' propellant left [kg], both, `t` seconds after their ignition (the flow's integral) */
export function boosterLeft(t: number): number {
  const last = BOOSTERS.at(-1)![0];
  let kg = 0;
  for (let i = 1; i < BOOSTERS.length; i++) {
    const [a, , fa] = BOOSTERS[i - 1]!,
      [b, , fb] = BOOSTERS[i]!;
    if (b <= t) continue;
    const from = Math.max(a, t),
      f0 = fa + ((fb - fa) * (from - a)) / (b - a);
    kg += ((f0 + fb) / 2) * (b - from);
  }
  return t >= last ? 0 : kg;
}

export interface Piece {
  m: number;
  com: V3;
  /** its own radii of gyration, squared [m²], about x, y, z */
  k2: V3;
}
/** A cylinder's, along z. */
const rod = (r: number, l: number): V3 => [(3 * r * r + l * l) / 12, (3 * r * r + l * l) / 12, (r * r) / 2];

/** The stack's pieces: the tank's shell, its oxygen, its hydrogen, each booster. */
export function stackPieces(s: Stack): Piece[] {
  const out: Piece[] = [];
  if (s.tank !== null) {
    const share = Math.max(0, Math.min(1, s.tank / MASS.propellant));
    out.push({ m: MASS.tank, com: [0, AXIS_Y, SHELL], k2: rod(4.2, 46.9) });
    if (s.tank > 0) {
      out.push({ m: s.tank * LOX_SHARE, com: [0, AXIS_Y, LOX.z + (LOX.h * share) / 2], k2: rod(3.6, LOX.h * share) });
      out.push({ m: s.tank * (1 - LOX_SHARE), com: [0, AXIS_Y, LH2.z + (LH2.h * share) / 2], k2: rod(4, LH2.h * share) });
    }
  }
  if (s.boost !== null) {
    const m = MASS.booster + boosterLeft(s.boost) / 2;
    for (const x of [SIDE, -SIDE]) out.push({ m, com: [x, AXIS_Y, BOOSTER_Z], k2: rod(1.8, 44) });
  }
  return out;
}

/** The pieces' mass, centre and inertia tensor about it, with the orbiter's (`own`: its mass, centre, tensor about its own centre). */
export function withStack(
  own: { mass: number; com: V3; I: readonly (readonly number[])[] },
  s: Stack | null,
  more: readonly Piece[] = [],
): { mass: number; com: V3; I: [V3, V3, V3] } {
  const P = [...(s ? stackPieces(s) : []), ...more];
  const mass = own.mass + P.reduce((a, p) => a + p.m, 0);
  const com = [0, 1, 2].map((i) => (own.mass * own.com[i]! + P.reduce((a, p) => a + p.m * p.com[i]!, 0)) / mass) as V3;
  const I = own.I.map((r) => [...r]) as [V3, V3, V3];
  const steiner = (m: number, c: V3) => {
    const d = [0, 1, 2].map((i) => c[i]! - com[i]!);
    const dd = d[0]! ** 2 + d[1]! ** 2 + d[2]! ** 2;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) I[i]![j] = I[i]![j]! + m * ((i === j ? dd : 0) - d[i]! * d[j]!);
  };
  steiner(own.mass, own.com);
  for (const p of P) {
    steiner(p.m, p.com);
    for (let i = 0; i < 3; i++) I[i]![i] = I[i]![i]! + p.m * p.k2[i]!;
  }
  return { mass, com, I };
}

export interface Push {
  /** the whole push [N], its direction, the tank's flow [kg/s] */
  F: number;
  dir: V3;
  flow: number;
  /** the torque the nozzles can give about x, y, z [N m] */
  torque: V3;
}
/** What the engines (`n` of them at `power` %) and the boosters give, against the pressure outside [Pa]: the engines gimballed through the
 *  centre of mass, the boosters along their axis — their nozzles take up the rest. */
export function stackPush(s: Stack, n: number, power: number, p: number, com: V3): Push {
  const E = s.tank !== null && s.tank > 0 ? mainEngines(power, p, n) : { F: 0, flow: 0 };
  const B = s.boost !== null ? boosters(s.boost, p) : { F: 0, flow: 0 };
  const arm = [0, 1, 2].map((i) => com[i]! - GIMBAL[i]!) as V3;
  const l = Math.hypot(...arm);
  const v: V3 = [(E.F * arm[0]) / l, (E.F * arm[1]) / l, (E.F * arm[2]) / l + B.F];
  const F = Math.hypot(...v);
  const k = Math.sin(SWING);
  const back = E.F * l + B.F * (com[2] + 16);
  return {
    F,
    dir: F > 0 ? (v.map((x) => x / F) as V3) : [0, 0, 1],
    flow: E.flow,
    // (roll: the boosters' two nozzles against each other, the lower engines' — 1.5 m apart)
    torque: [back * k, back * k, (B.F * SIDE + E.F * 1.2) * k],
  };
}
/** One engine's level at a power: for its flame, its sound. */
export const engineLevel = (power: number) => Math.max(0, power / ENGINE.max);

/** How hard the stack is pushed sideways when it does not fly straight: the normal force's slope over SREF [1/rad] (estimated: a slender
 *  body's 2 per radian on the tank's and the boosters' sections, the wing's own beside). */
const CN = 3.2;
/** The air on the stack: its drag, the force across it when it flies askew. The nozzles hold its moment. */
export function stackForces(v: V3, air: FlightAir): AeroOut {
  const speed = Math.hypot(...v);
  const u: V3 = speed > 0 ? [v[0] / speed, v[1] / speed, v[2] / speed] : [0, 0, 1];
  const a = Math.max(air.a, 1);
  const q = 0.5 * air.rho * speed * speed;
  const D = air.rho > 0 ? stackDrag(speed, { p: 0, rho: air.rho, a }) : 0;
  const N = q * SREF * CN;
  const F: V3 = [-u[0] * (D + N), -u[1] * (D + N), -u[2] * D];
  return {
    F,
    M: [0, 0, 0],
    q,
    mach: speed / a,
    alpha: Math.atan2(-u[1], u[2]),
    beta: Math.asin(Math.max(-1, Math.min(1, u[0]))),
    L: N * Math.hypot(u[0], u[1]),
    D,
    cl: 0,
    stalled: false,
    ...stagnation(speed, air),
    buffet: 0,
  };
}
/** the heat where the air stops, as the orbiter's own aerodynamics count it */
function stagnation(speed: number, air: FlightAir): { heat: number; Tr: number } {
  const m = speed / Math.max(air.a, 1);
  return { heat: heatFlux(air, speed, 0.72), Tr: air.T * (1 + 0.18 * m * m) };
}

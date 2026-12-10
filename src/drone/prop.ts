// The flown drone's propellers (PLAN-DRONE-SIM-AAA §4.1, §5, DS0): thrust and torque by the coefficients of the propeller
// literature (the UIUC propeller database's convention), as functions of the advance ratio J.
//
//   n = ω / 2π [rev/s], J = V_axial / (n·D), V_axial the air's speed through the disk along the rotor's axis (positive in climb)
//   T = C_T(J)·ρ·n²·D⁴,  Q = C_P(J)/(2π)·ρ·n²·D⁵   (P = C_P ρ n³ D⁵ = Q·ω)
//   C_T(J) = C_T0 + C_T1·J + C_T2·J², C_P(J) likewise, held ≥ 0 — the thrust lost in fast forward climb, the « perte de poussée
//   en vol rapide » the research ranks third (annex §3); fitted per prop on the cited bench data (CONSTANTES-5POUCES).
//
// DS0 holds the coefficients at J = 0 below zero (descent, J < 0): the vortex ring state and the wake belong to the air (DS5,
// aero.ts), never to a switch. Pure.

/** A propeller's constants. */
export interface PropSpec {
  /** diameter [m] */
  diameter: number;
  /** C_T(J) = ct[0] + ct[1]·J + ct[2]·J² */
  ct: readonly [number, number, number];
  /** C_P(J) = cp[0] + cp[1]·J + cp[2]·J² */
  cp: readonly [number, number, number];
  /** spun backwards (DShot's reversed direction: the turtle mode), the share of thrust and torque the prop keeps — its
   *  cambered blades then run trailing edge first */
  reverse: number;
}

const TWO_PI = 2 * Math.PI;

/** One step's result for one prop (reused). */
export interface PropOut {
  /** thrust along the rotor's axis [N] */
  thrust: number;
  /** the aerodynamic torque resisting the rotor [N·m] */
  torque: number;
  /** dQ/dω at this point [N·m·s/rad] (for the motor's implicit step) */
  dqdw: number;
  /** the advance ratio used */
  j: number;
}

const poly = (c: readonly [number, number, number], j: number) => c[0] + j * (c[1] + j * c[2]);

/** Thrust and torque of a prop spinning at `omega` [rad/s] with an axial inflow `vAxial` [m/s] in air of density `rho`. */
export function propForces(p: PropSpec, omega: number, vAxial: number, rho: number, out: PropOut): PropOut {
  const n = omega > 0 ? omega / TWO_PI : 0;
  if (n <= 0) {
    out.thrust = 0;
    out.torque = 0;
    out.dqdw = 0;
    out.j = 0;
    return out;
  }
  const d = p.diameter;
  let j = vAxial / (n * d);
  if (j < 0) j = 0;
  const ct = Math.max(0, poly(p.ct, j));
  const cp = Math.max(0, poly(p.cp, j));
  const n2 = n * n;
  const d4 = d * d * d * d;
  out.thrust = ct * rho * n2 * d4;
  out.torque = (cp / TWO_PI) * rho * n2 * d4 * d;
  out.dqdw = (2 * out.torque) / omega;
  out.j = j;
  return out;
}

/** The static thrust constant k_T [N·s²/rad²] (T = k_T ω² at J = 0). */
export const staticKt = (p: PropSpec, rho: number) => (p.ct[0] * rho * p.diameter ** 4) / (TWO_PI * TWO_PI);
/** The static torque constant k_Q [N·m·s²/rad²] (Q = k_Q ω² at J = 0). */
export const staticKq = (p: PropSpec, rho: number) => (p.cp[0] * rho * p.diameter ** 5) / (TWO_PI * TWO_PI * TWO_PI);

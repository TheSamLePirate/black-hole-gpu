// The flown drone's motors (PLAN-DRONE-SIM-AAA §4.1, §5, DS0): a brushless motor and its ESC as a DC motor — the model of the
// multirotor literature (RotorS, Bauersfeld & Scaramuzza) and of Liftoff 6.0's « power-capped » motors.
//
//   KV [rpm/V] → the torque constant Kt = Ke = 60 / (2π·KV) [N·m/A = V·s/rad]
//   the ESC's duty u ∈ [0, 1] puts u·V_bat across the winding: I = (u·V_bat − Ke·ω) / Rm  (negative: active braking, the
//   « damped light » / complementary PWM of today's ESCs — the motor slows as fast as the load and the winding allow)
//   the shaft torque τ = Kt·(I − I0·sgn ω), the rotor J·dω/dt = τ − Q_prop(ω)
//   the battery draws u·I (power conserved across the ESC)
//
// Nothing here sets « a time constant »: the spool-up time comes out of J, Rm, Kt, the prop's load and the ESC's limits. The
// motor alone is fast (≈ 7 ms for a 5″, CONSTANTES-5POUCES M23); the bench's response is the ESC's: its rotor acceleration is
// bounded (M19, measured: +8.2·10⁴ / −3.6·10⁴ rad/s² for a 2207 on a 5″ triblade, 6S), which `accelMax`/`decelMax` hold —
// the current then follows from the torque that acceleration needs. The bench's apparent dead time (M15–M18, 12–39 ms) is not
// modelled: it cannot be told from the bench's own command timing; a lever to measure (DS1).
//
// The winding's back-EMF term is integrated implicitly (unconditionally stable whatever the step), the rest explicitly.
// Pure: no state outside its arguments.

/** A motor's constants. */
export interface MotorSpec {
  /** [rpm/V] */
  kv: number;
  /** winding resistance, phase to phase [Ω] */
  rm: number;
  /** no-load current [A] */
  i0: number;
  /** the rotor's inertia, bell + prop [kg·m²] */
  jRotor: number;
  /** the ESC's current limit [A] (0: none) */
  iMax: number;
  /** the ESC's bounds on the rotor's acceleration and deceleration [rad/s²] (0: none) */
  accelMax: number;
  decelMax: number;
}

/** The torque/back-EMF constant [N·m/A] from KV [rpm/V]. */
export const ktOf = (kv: number) => 60 / (2 * Math.PI * Math.max(1e-6, kv));

/** One step's result for one motor (reused, never allocated in the loop). */
export interface MotorOut {
  /** the new rotor speed [rad/s], ≥ 0 */
  omega: number;
  /** the winding's current [A] (may be negative: braking) */
  current: number;
  /** the shaft's electromagnetic torque on the rotor [N·m] (its reaction acts on the frame) */
  torque: number;
}

/**
 * Advances one rotor by `dt` [s]: duty `u` ∈ [0, 1], battery voltage `vBat` [V], the prop's load torque at the current speed
 * `qLoad` [N·m] (≥ 0 when it resists) and its derivative `dqdw` [N·m·s/rad] (for the implicit part).
 */
export function stepMotor(
  m: MotorSpec,
  omega: number,
  u: number,
  vBat: number,
  qLoad: number,
  dqdw: number,
  dt: number,
  out: MotorOut,
): MotorOut {
  const kt = ktOf(m.kv);
  const duty = u > 0 ? (u < 1 ? u : 1) : 0;
  const w = omega > 0 ? omega : 0;
  const v = duty * Math.max(0, vBat);
  // Implicit in ω for the back-EMF (Kt²/Rm) and the load's slope: J(ω' − ω)/dt = Kt(v − Ke ω')/Rm − Kt I0 − Q(ω) − dQ/dω (ω' − ω)
  const iLim = m.iMax > 0 ? m.iMax : Number.POSITIVE_INFINITY;
  const damp = (kt * kt) / m.rm;
  let next = (m.jRotor * w + dt * ((kt * v) / m.rm - (w > 0 ? kt * m.i0 : 0) - qLoad + dqdw * w)) / (m.jRotor + dt * (damp + dqdw));
  let current = (v - kt * next) / m.rm;
  if (current > iLim || current < -iLim) {
    // the ESC limits the current: the torque is then fixed, the step explicit
    current = current > 0 ? iLim : -iLim;
    next = w + (dt * (kt * (current - (w > 0 ? m.i0 : 0)) - qLoad)) / m.jRotor;
  }
  // the ESC's ramp: the rotor's speed changes no faster than it allows; the winding's current is then the one that torque needs
  const up = m.accelMax > 0 ? m.accelMax * dt : Number.POSITIVE_INFINITY;
  const down = m.decelMax > 0 ? m.decelMax * dt : Number.POSITIVE_INFINITY;
  if (next - w > up || w - next > down) {
    next = next - w > up ? w + up : w - down;
    current = ((m.jRotor * (next - w)) / dt + qLoad + dqdw * (next - w)) / kt + (w > 0 ? m.i0 : 0);
  }
  if (!(next > 0)) next = 0;
  out.omega = next;
  out.current = current;
  out.torque = kt * (current - (next > 0 ? m.i0 : 0));
  return out;
}

/** The steady speed [rad/s] a motor reaches under a constant duty and a load Q(ω) = kq·ω² (for tests and the hover solve). */
export function steadyOmega(m: MotorSpec, u: number, vBat: number, kq: number): number {
  // kq ω² + (Kt²/Rm) ω + Kt I0 − Kt u V/Rm = 0
  const kt = ktOf(m.kv);
  const a = kq;
  const b = (kt * kt) / m.rm;
  const c = kt * m.i0 - (kt * u * vBat) / m.rm;
  if (c >= 0) return 0;
  return a > 0 ? (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a) : -c / b;
}

/** The duty that holds a steady speed ω under a load kq·ω² [0, ∞): above 1, the motor cannot. */
export function dutyFor(m: MotorSpec, omega: number, vBat: number, kq: number): number {
  const kt = ktOf(m.kv);
  // u V/Rm = (kq ω² + Kt I0)/Kt + Kt ω/Rm
  return ((kq * omega * omega + kt * m.i0) / kt + (kt * omega) / m.rm) * (m.rm / Math.max(1e-6, vBat));
}

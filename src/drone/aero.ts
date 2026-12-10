// The flown drone's air (PLAN-DRONE-SIM-AAA §4.1, §5): DS0's drags. DS5 adds the ground effect, the wake, the vortex ring state
// and the propwash that comes out of them (never a switch, §1 point 4).
//
//  · the body's drag: −½ρ·CdA(v̂)·|v|·v, the drag area by direction interpolated between the three body axes' — the frame seen
//    from the front, the side and above (Liftoff samples 42 incidences; three axes and their blend are the first step, §5);
//  · the rotors' drag: each rotor dragged against the air's in-plane speed at its hub, in proportion to its speed — the blade
//    flapping and induced drag of Faessler, Franchi & Scaramuzza (RA-L 2018) and Kai et al. (2017), linear in speed, which
//    dominates when the drone goes fast; the hub's speed includes ω × r, so a rolling drone is damped by it.
//
// Everything in the body frame FLU (x forward, y left, z up: the rotors' axis). Pure, no allocation.

/** The body's drag areas Cd·A along its three axes [m²]: forward, side, top. */
export type DragAreas = readonly [number, number, number];

/** Adds the body's drag force [N] for an air-relative body velocity (vx, vy, vz) [m/s] into `f` (body frame). */
export function addBodyDrag(cda: DragAreas, vx: number, vy: number, vz: number, rho: number, f: Float64Array): void {
  const s2 = vx * vx + vy * vy + vz * vz;
  if (s2 <= 0) return;
  const s = Math.sqrt(s2);
  const area = (cda[0] * Math.abs(vx) + cda[1] * Math.abs(vy) + cda[2] * Math.abs(vz)) / s;
  const k = -0.5 * rho * area * s;
  f[0]! += k * vx;
  f[1]! += k * vy;
  f[2]! += k * vz;
}

/**
 * Adds one rotor's drag [N] into `f`: −k·ω·v_⊥, v_⊥ the in-plane part (x, y) of the air-relative velocity at the hub (vx, vy).
 * Returns nothing; the caller adds its moment r × F.
 */
export function addRotorDrag(k: number, omega: number, vx: number, vy: number, f: Float64Array): void {
  const c = -k * (omega > 0 ? omega : 0);
  f[0]! += c * vx;
  f[1]! += c * vy;
}

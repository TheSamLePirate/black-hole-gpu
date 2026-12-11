// The air at each rotor (PLAN-DRONE-SIM-AAA DS5, §5; the sources: docs/analyse-drone-sim/AIR-DS5-SOURCES-2026-12-11.md). What the
// air does to one rotor's thrust beyond its prop's C_T(J) (prop.ts) — never a switch (plan §1 point 4): each effect comes out of the
// rotor's own state, its own height over a surface and its own air, so a drone half over a roof's edge is levelled by it, a
// drone sinking through its own wake shakes and loses lift unevenly.
//
//  · the ground effect (§4): T_IGE/T_OGE = 1 / (1 − (3R/25z) / (1 + (V⊥/vh)²)). Kan et al. (RA-L 2019) « model 1 » at rest —
//    fitted on multirotors, its effect visible up to 5R (1,14 at z = R, 1,025 at 5R) — with Cheeseman & Bennett's fading by the
//    in-plane speed (ESTIMATED: Kan's own speed term is not used). z clamped at 0,5R (no measure below; the formulas diverge);
//    the term tapered to nothing from 5R to 10R (ESTIMATED: the sources leave the far field at the noise of their measures);
//  · the vortex ring state (§5): the thrust lost at the rotor's own descent through its wake, a share of the J = 0 thrust (the
//    reference of Veismann et al., NASA 2021): loss = 0,20 · sin²(π (x − 0,45)/1,55) for x = −V_axial/vh in Johnson's band
//    0,45…2,0 (NASA/TP-2005-213477, Table 4) — its peak at x ≈ 1,2 where Veismann measured his 20 % —, faded out by the in-plane
//    speed as 1 − (V⊥/0,95vh)² (Johnson's VxM = 0,95: the ring blown away). The rotor's inflow follows it with Johnson's lag,
//    τ = (0,7/λh)·2π/ω = 1,4πR/vh (≈ 39 ms at the 5″'s hover; a helicopter's law at a 5″'s scale: ESTIMATED);
//  · the propwash's fluctuation (§6): the rotor's thrust ×(1 + σ·n), n a seeded Ornstein–Uhlenbeck noise of unit variance with its
//    corner at 15 Hz (Bogaerts 2023: the oscillations centred at 13–15 Hz in roll and pitch; ESTIMATED shape), σ from 0 — in hover
//    and climb — up to 0,10 at the ring's core (Veismann: 0,025 → 0,10), σ = 0,10 · sin²(π (x − 0,1)/2,2) · the same fade. The
//    gyro's propwash comes out of the four rotors' unequal noise and loss under the flight controller (plan §6 DS5's criterion).
//
// vh, the rotor's own hover induced velocity at its present thrust: √(T / 2ρA). Pure but for each rotor's state (its lagged
// factor and its noise, AirState — in SimState), stepped in place; seeded: a flight is the same each time it is flown.

/** the ring's loss at its peak, a share of the J = 0 thrust (Veismann et al. 2021, p. 10: 20 %) */
export const VRS_LOSS_MAX = 0.2;
/** the propwash's thrust fluctuation at the ring's core, its standard deviation as a share (Veismann: 0,10) */
export const WASH_SIGMA_MAX = 0.1;
/** the noise's corner [Hz] (ESTIMATED from Bogaerts' 13–15 Hz oscillations) */
export const WASH_HZ = 15;
/** the ground effect's reach and its taper [rotor radii]: full to 5R (Kan), nothing past 10R (ESTIMATED) */
export const GROUND_REACH_R = 5;
export const GROUND_END_R = 10;

/** One rotor-set's air: per rotor, its lagged ring factor and its noise; the noise's generator. */
export interface AirState {
  /** each rotor's ring factor (1: none), lagged */
  ring: Float64Array;
  /** each rotor's noise (unit variance) */
  noise: Float64Array;
  /** the generator's state (mulberry32) */
  seed: number;
}

export function newAirState(n: number, seed = 1): AirState {
  return { ring: new Float64Array(n).fill(1), noise: new Float64Array(n), seed: seed >>> 0 };
}

/** The ground effect's gain on one rotor's thrust at a height z [m] over the surface along its axis, its radius R [m], the air's
 *  in-plane speed at its hub and its hover induced velocity [m/s]. 1 out of reach. */
export function groundGain(z: number, R: number, vPlane: number, vh: number): number {
  if (!(z < GROUND_END_R * R) || !(R > 0)) return 1;
  const zc = Math.max(z, 0.5 * R);
  let term = (3 * R) / (25 * zc);
  if (z > GROUND_REACH_R * R) term *= (GROUND_END_R * R - z) / ((GROUND_END_R - GROUND_REACH_R) * R);
  const s = vh > 0 ? vPlane / vh : 0;
  return 1 / (1 - term / (1 + s * s));
}

/** The in-plane speed's fade of the ring (and its noise): 1 at rest, 0 from 0,95 vh (Johnson's VxM). */
function fade(y: number): number {
  if (!(y < 0.95)) return 0;
  return 1 - (y / 0.95) ** 2;
}

/** The ring's quasi-steady factor on the thrust (1: none) for a descent x = −V_axial/vh and an in-plane speed y = V⊥/vh. */
export function ringFactor(x: number, y: number): number {
  if (!(x > 0.45 && x < 2)) return 1;
  const b = Math.sin((Math.PI * (x - 0.45)) / 1.55);
  return 1 - VRS_LOSS_MAX * b * b * fade(y);
}

/** The propwash's fluctuation σ (a share of the thrust) for the same x, y: none in hover and climb. */
export function washSigma(x: number, y: number): number {
  if (!(x > 0.1 && x < 2.3)) return 0;
  const b = Math.sin((Math.PI * (x - 0.1)) / 2.2);
  return WASH_SIGMA_MAX * b * b * fade(y);
}

/** The rotor's inflow lag [s]: Johnson's τ_rev = 0,7/λh turns, 1,4πR/vh; bounded (a rotor near idle: half a second — vh = 0
 *  too, its quotient infinite). */
export function ringLag(R: number, vh: number): number {
  return Math.min(0.5, (1.4 * Math.PI * R) / vh);
}

/** The rotor's hover induced velocity at a thrust T [N] (≥ 0,3 m/s: a rotor at idle). */
export function inducedVh(T: number, R: number, rho: number): number {
  return Math.max(0.3, Math.sqrt(Math.max(T, 0) / (2 * rho * Math.PI * R * R)));
}

/** A uniform draw in (0, 1] from the state's generator. */
function uniform(a: AirState): number {
  a.seed = (a.seed + 0x6d2b79f5) >>> 0;
  let t = a.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (((t ^ (t >>> 14)) >>> 0) + 1) / 4294967297;
}

/**
 * One rotor's air for one step: its thrust's factor (ground × lagged ring × the propwash's 1 + σn). `vAxial` the air through its
 * disk along its axis (+ in climb), `vPlane` the in-plane air speed at its hub, `gap` its height over the surface along its axis
 * (Infinity: none), `thrust` its J-law thrust [N] (prop.ts), R its radius, `rho` the air's density. Steps `a`'s rotor i.
 */
export function rotorAir(
  a: AirState,
  i: number,
  vAxial: number,
  vPlane: number,
  gap: number,
  thrust: number,
  R: number,
  rho: number,
  dt: number,
): number {
  const vh = inducedVh(thrust, R, rho);
  const x = -vAxial / vh;
  const y = vPlane / vh;
  // the ring, lagged
  const k = 1 - Math.exp(-dt / ringLag(R, vh));
  const ring = a.ring[i]! + (ringFactor(x, y) - a.ring[i]!) * k;
  a.ring[i] = Number.isFinite(ring) ? ring : 1;
  // the propwash's noise: Ornstein–Uhlenbeck, unit variance, corner WASH_HZ
  const sig = washSigma(x, y);
  let n = a.noise[i]!;
  if (sig > 0) {
    const c = Math.exp(-2 * Math.PI * WASH_HZ * dt);
    const g = Math.sqrt(-2 * Math.log(uniform(a))) * Math.cos(2 * Math.PI * uniform(a));
    n = c * n + Math.sqrt(1 - c * c) * g;
    a.noise[i] = n;
  }
  return groundGain(gap, R, vPlane, vh) * a.ring[i]! * (1 + sig * n);
}

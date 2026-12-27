// A helicopter's rotor (docs/PLAN-NAVETTE-HELICOPTERES.md, H0), blade element by blade element: the lift and the drag of each piece of a blade
// at each place of its turn, the flapping they make, the wind the rotor itself blows down through its disc, the ground under it, the ring it
// falls into when it comes down in its own wake, the air that turns it when no engine does. After Leishman, « Principles of Helicopter
// Aerodynamics » (2nd ed.: momentum theory 2.14, vortex ring 2.13.4, ground effect 5.8.1, White and Blake's inflow 3.5.2) and Johnson,
// « Helicopter Theory » (flapping in the fixed frame, 5.5).
//
// Hub axes: x to the nose, y to the left, z up along the mast. It turns from the nose to the left (counter-clockwise from above, as the H145):
// its advancing side is the right one. SI units, radians. Pure but for its own state, stepped.

export interface RotorSpec {
  /** its radius, a blade's chord [m], how many */
  R: number;
  chord: number;
  blades: number;
  /** its speed at 100 % [rad/s] */
  omega: number;
  /** where the lifting blade begins (share of the radius); its twist from the root to the tip, straight [rad] */
  root: number;
  twist: number;
  /** a blade's inertia about its flapping [kg m²]; its flapping frequency, turning (1: hinged at the mast; 1.1 hingeless) */
  flapInertia: number;
  nu: number;
  /** its aerofoil: the lift's slope [1/rad], the lift where it stalls, the drag at none, its growth with the angle squared, the Mach
   *  number where the drag rises */
  slope: number;
  clMax: number;
  cd0: number;
  cdA2: number;
  machDd: number;
  /** the whole rotor's inertia about its mast [kg m²] */
  inertia: number;
}

export interface RotorState {
  /** its speed [rad/s] */
  omega: number;
  /** the blades' cone and the tilt of their disc: up at the nose, up at the left [rad] */
  b0: number;
  bx: number;
  by: number;
  /** the wind it blows down through its disc, its mean [m/s] */
  v: number;
}
export const freshRotor = (S: RotorSpec, on = true): RotorState => ({ omega: on ? S.omega : 0, b0: 0, bx: 0, by: 0, v: 0 });

export interface RotorIn {
  dt: number;
  /** the air's density [kg/m³], the speed of sound [m/s] */
  rho: number;
  a: number;
  /** the hub's velocity through the air [m/s] and the craft's turn rates [rad/s], hub axes */
  vel: readonly [number, number, number];
  rate: readonly [number, number, number];
  /** the blades' pitch [rad]: the mean at 70 % of the radius; `fore` tilts the disc to the nose, more of it where the blade is on the left;
   *  `left` tilts it to the left, more of it at the tail — each a quarter of a turn before what it does */
  collective: number;
  fore: number;
  left: number;
  /** the hub over the ground [m]; none: Infinity */
  height: number;
}
export interface RotorOut {
  /** on the hub, hub axes [N], [N m]: the torque the air holds it back with is `torque` (about the mast), not among the moments */
  force: [number, number, number];
  moment: [number, number, number];
  torque: number;
  /** the thrust along the mast [N], the power the air takes [W] */
  thrust: number;
  power: number;
  /** the share of its blades past their stall; how deep in its own ring (0 … 1) */
  stall: number;
  ring: number;
  /** the wake's speed through the disc [m/s] */
  down: number;
}

/** the wake of a real rotor against an even one's: what its unevenness and its swirl cost (Leishman 2.4: 1.1 to 1.2) */
const UNEVEN = 1.13;
/** the most the disc tilts on its mast [rad] */
const STOPS = 0.3;
const AZ = 16;
const RAD = 8;
const COS = Array.from({ length: AZ }, (_, i) => Math.cos((2 * Math.PI * i) / AZ));
const SIN = Array.from({ length: AZ }, (_, i) => Math.sin((2 * Math.PI * i) / AZ));

/** The mean wind through a disc of `area` that lifts `T`: moving `flat` along itself and `climb` up its axis [m/s]. In a descent the
 *  momentum has no answer: measured values (Leishman 2.13.4), as much as the wake is not swept aside. `ring`: how deep in it. */
export function inflow(T: number, rho: number, area: number, flat: number, climb: number): { v: number; ring: number } {
  if (T <= 0) return { v: 0, ring: 0 };
  const vh = Math.sqrt(T / (2 * rho * area));
  // (v·√(flat² + (climb + v)²) = vh², by Newton from the hover's or the fast flight's value)
  let v = Math.min(vh, (vh * vh) / Math.max(flat, 1e-3));
  for (let i = 0; i < 12; i++) {
    const u = Math.hypot(flat, climb + v) || 1e-6;
    const f = v * u - vh * vh;
    const g = u + (v * (climb + v)) / u;
    const n = v - f / (Math.abs(g) < 1e-3 ? 1e-3 : g);
    v = Math.min(Math.max(n, 0), 3 * vh);
  }
  const x = climb / vh;
  // (beyond twice the hover's wind the momentum answers again: a windmill)
  if (x >= 0 || x <= -2) return { v, ring: 0 };
  // (straight down at x of its hover's own wind)
  const w = 1 - 1.125 * x - 1.372 * x ** 2 - 1.718 * x ** 3 - 0.655 * x ** 4;
  const swept = flat / vh;
  const held = Math.max(0, 1 - (swept / 1.1) ** 2);
  return {
    v: v + (w * vh - v) * held,
    ring: held * Math.min(Math.max((-x - 0.45) / 0.45, 0), 1) * Math.min(Math.max((2 + x) / 0.5, 0), 1),
  };
}
/** What the ground under a hub at `height` leaves of its wind (Hayden's fit of flight tests, Leishman 5.8.1; the wake swept back by its way:
 *  less) */
export const groundShare = (R: number, height: number, flat: number, v: number): number => {
  const z = Math.max(height, 0.45 * R);
  const still = Math.min(1, 1 / (0.9926 + 0.0379 * ((2 * R) / z) ** 2));
  return 1 - (1 - still) / (1 + (flat / Math.max(v, 1)) ** 2);
};

export function stepRotor(S: RotorSpec, X: RotorState, i: RotorIn): RotorOut {
  const { R } = S;
  const area = Math.PI * R * R;
  const [vx, vy, vz] = i.vel;
  const [p, q] = i.rate;
  const om = Math.max(X.omega, 1);
  const flat = Math.hypot(vx, vy);
  // the wake, skewed by the way it goes: stronger behind (White and Blake)
  const skew = Math.atan2(flat, Math.max(X.v + vz, 0.1));
  const kx = Math.SQRT2 * Math.sin(skew) * (flat / (flat + 2));
  const [ax, ay] = flat > 0.01 ? [-vx / flat, -vy / flat] : [0, 0];
  let Fx = 0,
    Fy = 0,
    T = 0,
    Q = 0,
    M0 = 0,
    Mx = 0,
    My = 0,
    past = 0,
    n = 0;
  const dr = (R * (1 - S.root)) / RAD;
  const share = S.blades / AZ;
  for (let k = 0; k < AZ; k++) {
    const c = COS[k]!,
      s = SIN[k]!;
    const beta = X.b0 + X.bx * c + X.by * s;
    // (how fast it rises, going round)
    const betaDot = om * (-X.bx * s + X.by * c);
    // (the blade's way here: (−s, c); on the right side, s = −1, it goes to the nose)
    const along = -vx * s + vy * c;
    const out = vx * c + vy * s;
    const pitch0 = i.collective + i.fore * s - i.left * c;
    for (let j = 0; j < RAD; j++) {
      const r = S.root * R + (j + 0.5) * dr;
      const x = r / R;
      const ut = om * r + along;
      const wake = X.v * UNEVEN * (1 + kx * x * (c * ax + s * ay));
      // (what meets it from above: its own rise, the wind down through the disc, less what blows in under a blade held up)
      const up = vz + betaDot * r + r * (p * s - q * c) + wake - out * beta;
      const V2 = ut * ut + up * up;
      const V = Math.sqrt(V2) || 1e-6;
      const theta = pitch0 + S.twist * (x - 0.7);
      const phi = Math.atan2(up, Math.abs(ut));
      let alpha = theta - phi;
      if (ut < 0) alpha = -theta - phi;
      const mach = V / i.a;
      const pg = 1 / Math.sqrt(1 - Math.min(mach, 0.8) ** 2);
      // (its lift: straight, then rounded off at its stall and falling to a plate's)
      const lin = S.slope * pg * alpha;
      const max = S.clMax * (1 - 0.55 * Math.max(0, mach - 0.35));
      const over = Math.abs(lin) / max;
      const plate = Math.sin(2 * alpha);
      const cl = over < 1 ? lin * (1 - 0.12 * over ** 4) : Math.sign(lin) * Math.max(0.88 * max * (1 - 0.5 * (over - 1)), Math.abs(plate));
      const cd =
        S.cd0 +
        S.cdA2 * Math.min(alpha * alpha, 0.09) +
        (over > 1 ? Math.min(0.25 * (over - 1), 1.4) : 0) +
        18 * Math.max(0, mach - S.machDd) ** 2;
      if (over > 1 && x > 0.35) past++;
      n++;
      // (the lift leaks round the tip: Prandtl's loss)
      const leak = (S.blades * (1 - x)) / (2 * x * Math.max(Math.abs(Math.sin(phi)), 0.02));
      const q2 = 0.5 * i.rho * V2 * S.chord * dr;
      const L = q2 * cl * (leak > 6 ? 1 : (2 / Math.PI) * Math.acos(Math.exp(-leak)));
      const D = q2 * cd;
      const cp = Math.cos(phi),
        sp = Math.sin(phi);
      const dn = L * cp - D * sp;
      const dt = (L * sp + D * cp) * (ut < 0 ? -1 : 1);
      T += dn * share;
      Q += dt * r * share;
      Fx += (dt * s - dn * beta * c) * share;
      Fy += (-dt * c - dn * beta * s) * share;
      const m = dn * r;
      M0 += m;
      Mx += m * c;
      My += m * s;
    }
  }
  M0 /= AZ;
  Mx *= 2 / AZ;
  My *= 2 / AZ;

  // ---- the flapping, in the craft's frame. For each blade β'' + ν²Ω²β = M/I − 2Ω(p·cos + q·sin); of the disc's tilt only the slow root is
  // kept (its second derivatives, a nutation of two turns a second and more, dropped):
  //    2Ω·by' + d·bx' = Mx/I − k·bx − 2Ωp        −2Ω·bx' + d·by' = My/I − k·by − 2Ωq
  // k = (ν² − 1)Ω² what the stiff root holds it with, d = γΩ/8 what the air damps it with; one implicit step, stable at any length.
  const I = S.flapInertia;
  const damp = ((i.rho * S.slope * S.chord * R ** 4) / (8 * I)) * om;
  const spring = (S.nu * S.nu - 1) * om * om;
  const stiff = S.nu * S.nu * om * om;
  X.b0 += (i.dt * (M0 / I - stiff * X.b0)) / (damp + i.dt * stiff);
  const ex = Mx / I - spring * X.bx - 2 * om * p;
  const ey = My / I - spring * X.by - 2 * om * q;
  const A = damp + spring * i.dt;
  const B = 2 * om + damp * om * i.dt;
  const det = A * A + B * B;
  X.bx += ((A * ex - B * ey) / det) * i.dt;
  X.by += ((B * ex + A * ey) / det) * i.dt;
  // (its stops)
  const tilt = Math.hypot(X.bx, X.by);
  if (tilt > STOPS) {
    X.bx *= STOPS / tilt;
    X.by *= STOPS / tilt;
  }

  // ---- the wind through it, that takes the time of the air it moves
  const w = inflow(Math.max(T, 0), i.rho, area, flat, vz);
  const want = w.v * groundShare(R, i.height, flat, w.v);
  const tau = (0.85 * 0.543 * R) / Math.max(2 * Math.hypot(flat, X.v + vz), 4);
  X.v += (want - X.v) * (1 - Math.exp(-i.dt / tau));

  const K = (S.blades / 2) * I * spring;
  return {
    force: [Fx, Fy, T],
    // (a disc up at the nose holds the nose up; up at the left, the left)
    moment: [K * X.by, -K * X.bx, 0],
    torque: Q,
    thrust: T,
    power: Q * om,
    stall: past / n,
    ring: w.ring,
    down: X.v,
  };
}

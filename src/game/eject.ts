// The F-35's ejection (docs/PLAN-GUERRE-AAA.md, W5 — Sam, 1 Dec 2026: « éjection du F-35 » ; his decision: the parachute, then the
// wheel). Its Martin-Baker US16E as its sequence goes — the handle pulled: the canopy thrown off (0.2 s), the seat's catapult and its
// rocket under the pilot (some 16 g for a third of a second, along the seat's back — tilted back off the craft's top), the drogue opened
// half a second out holding the seat steady, the seat let go and the main canopy out once slow enough and low enough (above 4 500 m the
// drogue held on, the pilot falling to where the air carries breath — the seat's barostat), the canopy filling over two and a half
// seconds, then the descent at some 7 m/s down to the ground or the sea — the wind drifting him. A point (the pilot, his kit, the seat
// while he has it) in the Earth's own coordinates [m] (fixed to it, as the network's and the wreck's — game/wreckfall.ts), down along the
// WGS84 normal; the air's density given by height. Pure: the caller gives the vertical, the ground's height, the water, the air.

type Vec3 = [number, number, number];

/** The ejection's meshes (scripts/build-eject.ts — ship.ts draws them as the missiles' kind, a flat paint): the pilot in his seat under
 *  its drogue, the seat let go, the pilot under his canopy, landed on the ground, in his raft at sea. */
export type EjectMeshId = "ej-seat" | "ej-seat0" | "ej-chute" | "ej-ground" | "ej-water" | BailMeshId;
/** the Space Shuttle's crew's, in their orange suits: falling, under a canopy, landed, in a raft; the pole and the hatch */
export const BAIL_MESHES = ["bo-fall", "bo-chute", "bo-ground", "bo-water", "bo-pole", "bo-hatch"] as const;
export type BailMeshId = (typeof BAIL_MESHES)[number];

const G = 9.80665;

/** The sequence's figures (the US16E's, and a parachute's). */
export const EJECT = {
  /** the canopy thrown off, the seat's catapult fired [s after the pull] */
  canopy: 0.2,
  /** the rocket's burn [s] and its push [m/s²] (16 g — the catapult's and the rocket's together) */
  rocket: 0.3,
  push: 16 * G,
  /** the seat's back tilted from the craft's top [rad] (towards its tail) */
  tilt: (18 * Math.PI) / 180,
  /** the drogue out [s after the pull] */
  drogue: 0.5,
  /** the main canopy let out no sooner than [s], no higher than [m over the sea], no faster than [m/s] */
  mainAfter: 1.5,
  mainBelow: 4500,
  mainSlower: 110,
  /** the canopy filling [s] */
  fill: 2.5,
  /** the masses [kg]: the pilot and his kit, the seat */
  pilot: 105,
  seat: 75,
  /** the drag areas [m²]: the seat tumbling, the seat under its drogue, a falling man, the main canopy filled (Cd 0.8 × 36 m²) */
  cdaSeat: 0.9,
  cdaDrogue: 1.6,
  cdaMan: 0.7,
  cdaMain: 28.8,
  /** a crew bailing out (src/shuttle/bailout.ts): no seat — the canopy by itself no sooner than [s], no higher than [m] (14 000 ft) */
  bailAfter: 3,
  bailBelow: 4270,
} as const;

export type EjectPhase = "aboard" | "fall" | "canopy" | "rocket" | "seat" | "drogue" | "main" | "chute" | "landed";

export interface Ejection {
  /** one of a crew bailing out: no seat, no rocket — « aboard » until gone, then the fall */
  bail?: true;
  /** its place [m] and velocity [m/s], the Earth's coordinates; the way it faces (its nose: the pilot's, the seat's) and its top */
  p: Vec3;
  v: Vec3;
  fwd: Vec3;
  up: Vec3;
  /** since the pull [s] */
  t: number;
  phase: EjectPhase;
  /** the seat let go at [s] (null: still in it); the main canopy out at [s] (null: not yet) */
  seatOffAt: number | null;
  mainAt: number | null;
  /** where it landed, on the water or the ground; at [s] */
  landedAt: number | null;
  water: boolean;
  /** the seat let go: its own fall (drawn, falling to the ground) */
  seat: Tumbling | null;
  /** the most it pulled [g] (the rocket's, the canopy's opening shock) */
  gPeak: number;
}

/** A thing let go, falling on its own: a seat, a hatch. */
export interface Tumbling {
  p: Vec3;
  v: Vec3;
  fwd: Vec3;
  up: Vec3;
  down: boolean;
}

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => mul(a, 1 / (Math.hypot(...a) || 1));

/** The handle pulled in a craft at `s` (its place, velocity, nose and top: the Earth's coordinates). */
export function startEject(s: { p: readonly number[]; v: readonly number[]; fwd: readonly number[]; up: readonly number[] }): Ejection {
  return {
    p: [s.p[0]!, s.p[1]!, s.p[2]!],
    v: [s.v[0]!, s.v[1]!, s.v[2]!],
    fwd: unit([s.fwd[0]!, s.fwd[1]!, s.fwd[2]!]),
    up: unit([s.up[0]!, s.up[1]!, s.up[2]!]),
    t: 0,
    phase: "canopy",
    seatOffAt: null,
    mainAt: null,
    landedAt: null,
    water: false,
    seat: null,
    gPeak: 0,
  };
}

/** What the air's drag area is now [m²] and the mass flying [kg]. */
function dragOf(E: Ejection): { cda: number; m: number } {
  const inSeat = E.seatOffAt === null;
  const m = EJECT.pilot + (inSeat ? EJECT.seat : 0);
  if (E.mainAt !== null) {
    // (the canopy filling: its area grows as the square of the time — the opening's shock near its end, as a real one's)
    const f = Math.min(1, (E.t - E.mainAt) / EJECT.fill);
    return { cda: EJECT.cdaMan + (EJECT.cdaMain - EJECT.cdaMan) * f * f, m };
  }
  if (inSeat) return { cda: E.t >= EJECT.drogue ? EJECT.cdaDrogue : EJECT.cdaSeat, m };
  return { cda: EJECT.cdaMan, m };
}

/**
 * The ejection stepped by dt [s]: `normal` the local vertical (WGS84), `height` the height over the ground or the sea [m], `alt` the
 * height over the sea [m] (the barostat's), `rho` the air's density there [kg/m³], `wind` its velocity [m/s] (the Earth's coordinates),
 * `water` whether a point is over the sea. What happened this step (the phases entered).
 */
export function ejectStep(
  E: Ejection,
  dt: number,
  env: {
    normal: (p: Vec3) => Vec3;
    height: (p: Vec3) => number;
    alt: (p: Vec3) => number;
    rho: (alt: number) => number;
    water: (p: Vec3) => boolean;
    wind?: (p: Vec3) => Vec3;
  },
): EjectPhase[] {
  if (!(dt > 0) || E.phase === "aboard") return [];
  const entered: EjectPhase[] = [];
  const enter = (ph: EjectPhase) => {
    if (E.phase !== ph) {
      E.phase = ph;
      entered.push(ph);
    }
  };
  const n = Math.max(1, Math.ceil(dt / 0.02));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    if (E.landedAt !== null) {
      stepSeat(E, h, env);
      continue;
    }
    E.t += h;
    const U = env.normal(E.p);
    const alt = env.alt(E.p);
    const rho = env.rho(alt);
    const wind = env.wind ? env.wind(E.p) : ([0, 0, 0] as Vec3);
    // (the phases: the canopy off, the rocket burning, the drogue, the seat let go and the main canopy out when the barostat allows)
    if (E.bail && E.mainAt === null) {
      enter("fall");
      const air = add(E.v, mul(wind, -1));
      if (E.t >= EJECT.bailAfter && alt <= EJECT.bailBelow && Math.hypot(...air) <= EJECT.mainSlower) {
        E.mainAt = E.t;
        enter("main");
      }
    } else if (E.bail) {
      if (E.t - E.mainAt! >= EJECT.fill) enter("chute");
    } else if (E.t < EJECT.canopy) enter("canopy");
    else if (E.t < EJECT.canopy + EJECT.rocket) enter("rocket");
    else if (E.t < EJECT.drogue) enter("seat");
    else if (E.mainAt === null) {
      enter("drogue");
      const air = add(E.v, mul(wind, -1));
      if (E.t >= EJECT.mainAfter && alt <= EJECT.mainBelow && Math.hypot(...air) <= EJECT.mainSlower) {
        // (the seat let go — its own fall —, the main canopy out)
        E.seatOffAt = E.t;
        E.mainAt = E.t;
        E.seat = { p: [...E.p], v: [...E.v], fwd: [...E.fwd], up: [...E.up], down: false };
        enter("main");
      }
    } else if (E.t - E.mainAt >= EJECT.fill) enter("chute");
    // the forces: the weight, the rocket along the seat's back, the drag against the air
    const back = unit(add(mul(E.up, Math.cos(EJECT.tilt)), mul(E.fwd, -Math.sin(EJECT.tilt))));
    const thrust = E.phase === "rocket" ? mul(back, EJECT.push) : ([0, 0, 0] as Vec3);
    const { cda, m } = dragOf(E);
    const air = add(E.v, mul(wind, -1));
    const sp = Math.hypot(...air);
    const drag = mul(air, (-0.5 * rho * cda * sp) / m);
    const a = add(add(mul(U, -G), thrust), drag);
    E.gPeak = Math.max(E.gPeak, Math.hypot(...add(thrust, drag)) / G);
    E.v = add(E.v, mul(a, h));
    E.p = add(E.p, mul(E.v, h));
    // (the way it faces: in the seat, its own tumbling damped by the drogue towards its way; under the canopy, upright, facing its drift)
    if (E.mainAt === null) {
      if (E.t >= EJECT.drogue) {
        const k = Math.min(h / 0.8, 1);
        const vd = sp > 1 ? unit(mul(air, -1)) : U;
        // (the drogue behind: the seat's back to the way it falls from — its top against the air)
        E.up = unit(add(mul(E.up, 1 - k), mul(vd, k)));
        E.fwd = unit(add(E.fwd, mul(E.up, -dot(E.fwd, E.up))));
      }
    } else {
      const k = Math.min(h / 1.5, 1);
      E.up = unit(add(mul(E.up, 1 - k), mul(U, k)));
      const hz = add(air, mul(U, -dot(air, U)));
      const f0 = Math.hypot(...hz) > 0.5 ? unit(hz) : unit(add(E.fwd, mul(U, -dot(E.fwd, U))));
      E.fwd = unit(add(mul(E.fwd, 1 - k), mul(f0, k)));
      E.fwd = unit(add(E.fwd, mul(E.up, -dot(E.fwd, E.up))));
    }
    const hg = env.height(E.p);
    if (hg <= 0) {
      E.p = add(E.p, mul(U, -hg));
      E.v = [0, 0, 0];
      E.landedAt = E.t;
      E.water = env.water(E.p);
      // (standing: upright; a man in the sea floats, his canopy on the water by him)
      E.up = U;
      E.fwd = unit(add(E.fwd, mul(U, -dot(E.fwd, U))));
      enter("landed");
    }
    stepSeat(E, h, env);
  }
  return entered;
}

/** The seat let go: falling on its own to the ground (its drag a tumbling seat's), its turn as it goes. */
function stepSeat(
  E: Pick<Ejection, "seat">,
  h: number,
  env: { normal: (p: Vec3) => Vec3; height: (p: Vec3) => number; alt: (p: Vec3) => number; rho: (alt: number) => number },
) {
  const S = E.seat;
  if (!S || S.down) return;
  const U = env.normal(S.p);
  const rho = env.rho(env.alt(S.p));
  const sp = Math.hypot(...S.v);
  S.v = add(S.v, add(mul(U, -G * h), mul(S.v, (-0.5 * rho * EJECT.cdaSeat * sp * h) / EJECT.seat)));
  S.p = add(S.p, mul(S.v, h));
  const a = 2.3 * h;
  const r = cross(S.fwd, S.up);
  S.fwd = unit(add(mul(S.fwd, Math.cos(a)), mul(S.up, Math.sin(a))));
  S.up = unit(cross(r, S.fwd));
  const hg = env.height(S.p);
  if (hg <= 0) {
    S.p = add(S.p, mul(U, -hg));
    S.v = [0, 0, 0];
    S.down = true;
  }
}

/** The same for a hatch thrown off, over a frame. */
export function freeFall(S: Tumbling, dt: number, env: Parameters<typeof stepSeat>[2]) {
  const n = Math.max(1, Math.ceil(dt / 0.05));
  for (let i = 0; i < n; i++) stepSeat({ seat: S }, dt / n, env);
}

/** The descent's speed a canopy settles to at `rho` [m/s] (its terminal velocity). */
export function chuteRate(rho: number): number {
  return Math.sqrt((2 * EJECT.pilot * G) / (rho * EJECT.cdaMain));
}

// The flown drone's flight (PLAN-DRONE-SIM-AAA §4.1–4.3, DS2): the one owner of its flight — it reads the radio, steps the
// flight controller and the physics at the loop's rate under each frame, holds the drone on the ground, and publishes its pose on
// the WGS84 Earth. Pure: the world is spoken to through one callback (the ground's height), the clock is the frames' dt.
//
// Frames and units:
//   - the physics (dynamics.ts) runs in a local east-north-up frame tangent to the WGS84 ellipsoid at an anchor, metres, body
//     FLU; gravity along −up, its magnitude the normal gravity at the anchor (Somigliana, with the free-air gradient);
//   - the anchor follows the drone: past REANCHOR_M from it, a new anchor under the drone, the state carried over exactly
//     (position, velocity, attitude rotated into the new frame) — the flat frame never strays far enough to bend (2 cm of
//     curvature at 500 m);
//   - the pose given out is body-fixed Earth (ECEF) metres and a body → ECEF rotation; heights over the ellipsoid. The ground's
//     height the callback gives is over the ellipsoid too (the game's `max(H, 0) + N`), never over the sea.
//
// The ground: once a frame, three probes of the ground under the drone fit a plane (its height and slope in the local frame);
// at every step each contact point of the frame below that plane is pushed out by a stiff spring and a damper along the plane's
// normal and held along it by Coulomb friction: a tangential spring to the point where it first touched (it sticks), whose pull
// is capped at μ·N — past it the point slides and its sticking point follows it. The frame rests on its contact points, takes off when the
// thrust lifts it, lands on any slope the friction holds. A hard landing is recorded (its speed into the ground).
//
// The world (DS4, §4.5): once a frame the world's local collision set is gathered round the drone (`collect` — drone/
// world-colliders.ts: trees, buildings, bridge decks — colliders.ts), as far as it may fly before the next; at every step five
// spheres — the body's and each prop's, round its hub — are tested against that set only. A sphere in a shape is pushed out
// along the contact's normal by a spring and a damper of the shape's material, held by its friction; a prop's sphere striking
// faster than its material's damage speed chips the prop (its thrust and torque scaled, its imbalance in the gyro), twice that
// breaks it off (none). A roof or a deck under it holds it as the ground does. The relaunch puts new props on.
//
// The ground revised (DS12): the game's relief comes in finer tiles, and the ground may not be known yet where the drone is set
// down. A change of the ground under it is the world's, not a flight: set down before its ground is known, it waits where it is
// (its controller runs, nothing moves) and is set on the ground the frame it is known; standing on it, it follows its height up or
// down; in the air, a ground come up through it sets it on top. Before 11 Dec 2026 the spring threw it 44 m up, a 0.3 m revision
// chipped its four props, and a ground known late broke them all (e2e drone-journey).
//
// Time: steps of the loop's period (8 kHz by default) taken under each frame by an accumulator; at most MAX_FRAME_S of flight
// per frame (a long frame is not caught up: the time dropped is counted).

import type { Vec3 } from "../physics";
import { cartToGeodetic, geodeticToCart, WGS84_A, WGS84_F } from "../system/ellipsoid";
import { type Airframe, hasBaro } from "./airframe";
import { AltitudeEstimator } from "./altitude";
import { boxHit, type Collider, deepestContact, floorUnder, MATERIALS, type Material, newContact } from "./colliders";
import { defaultEnv, escSense, newSimState, type SimEnv, type SimState, stepDynamics } from "./dynamics";
import { type FcConfig, FlightController, gameFcConfig, hoverPwmOf, idleRadio, type Radio } from "./fc/controller";
import { PHOTO_NAV_HZ, type PhotoPilot } from "./photo";
import { GyroSensor } from "./sensors";

/** The ground's height over the WGS84 ellipsoid [m] at a geodetic latitude and longitude [rad] (null: not known yet). */
export type GroundProbe = (lat: number, lon: number) => number | null;

/** Where the drone is put: a geodetic place [rad], its heading [rad, clockwise from north]; on the ground there. */
export interface Placement {
  lat: number;
  lon: number;
  heading: number;
}

/** The steepest ground a drone is set down on [rad]: on 30° it slides, on 50° it rolls over before it is armed (measured, 29 Dec 2026). */
const STEEP = (20 * Math.PI) / 180;
/** The ground's slope at a place [rad]; null: not known. */
function slopeAt(probe: GroundProbe, lat: number, lon: number): number | null {
  const cl = Math.max(Math.cos(lat), 1e-6);
  const h = [0, 1, 2].map((k) => probe(lat + (k === 1 ? PROBE_M : 0) / WGS84_A, lon + (k === 2 ? PROBE_M : 0) / (WGS84_A * cl)));
  return h.some((x) => x === null) ? null : Math.atan(Math.hypot(h[1]! - h[0]!, h[2]! - h[0]!) / PROBE_M);
}
/** Too steep to set a drone down there (a ground not known is not). */
export const tooSteep = (probe: GroundProbe, p: Placement): boolean => (slopeAt(probe, p.lat, p.lon) ?? 0) > STEEP;
/** The nearest place gentle enough to set a drone down on, itself if it is: rings out to 64 m. Exactly level ground is passed over — a
 *  lake's face, among mountains. None: the gentlest of them, if it is gentler than the place asked. */
export function gentlePlace(probe: GroundProbe, p: Placement): Placement {
  const cl = Math.max(Math.cos(p.lat), 1e-6);
  const here = slopeAt(probe, p.lat, p.lon);
  if (here === null || here <= STEEP) return p;
  let [least, best] = [0.9 * here, p];
  for (const r of [3, 6, 12, 20, 32, 48, 64])
    for (let k = 0; k < 12; k++) {
      const a = p.heading + (k * Math.PI) / 6;
      const [lat, lon] = [p.lat + (r * Math.cos(a)) / WGS84_A, p.lon + (r * Math.sin(a)) / (WGS84_A * cl)];
      const s = slopeAt(probe, lat, lon);
      if (s === null || s <= 1e-4) continue;
      if (s <= 0.75 * STEEP) return { ...p, lat, lon };
      if (s < least) [least, best] = [s, { ...p, lat, lon }];
    }
  return best;
}

export const REANCHOR_M = 500;
export const MAX_FRAME_S = 0.1;
/** the probes' spread around the drone to fit the ground's plane [m] */
const PROBE_M = 1;
/** the contact's stiffness per point [N/m] as a share of the weight: 2 mm of sag under the whole weight on one point */
const SAG_M = 0.002;
const ZETA = 0.7;
const MU = 0.6;
/** a collision's stiffness for a stiffness-1 material [N/m]: a 5″ at 30 m/s into a wall sinks ~3 cm before it rebounds, and at
 *  1 kHz (the lowest loop) the contact's ω·dt stays under 1 — ESTIMATED (a game's choice: a stiffer wall needs a finer step) */
export const COLLIDE_K = 5e5;
/** a touch slower than this into a shape or the ground is not a strike (a prop's rim settling on the ground, a graze) [m/s] */
export const STRIKE_MIN_MS = 0.5;
/** a sphere found this deep in a shape at its first step in was not flown into (a step moves it |v|·dt) [m] */
export const PLACED_DEPTH_M = 0.005;
/** a chipped prop's health (its blades' share left) — ESTIMATED: one blade's tip gone of two */
export const PROP_CHIPPED = 0.6;

/** WGS84's normal gravity (Somigliana) at a latitude [rad], with the free-air gradient for the height [m]. */
export function normalGravity(lat: number, h: number): number {
  const s2 = Math.sin(lat) ** 2;
  // γe 9.7803253359 m/s², k 0.00193185265241, e² 0.00669437999013 (NIMA TR8350.2, WGS84 §4.2)
  const g0 = (9.7803253359 * (1 + 0.00193185265241 * s2)) / Math.sqrt(1 - 0.00669437999013 * s2);
  return g0 - 3.086e-6 * h;
}

/** The body → local rotation matrix (row-major) of a unit quaternion (w, x, y, z). */
function rotation(q: ArrayLike<number>, R: Float64Array): void {
  const [w, x, y, z] = [q[0]!, q[1]!, q[2]!, q[3]!];
  R[0] = 1 - 2 * (y * y + z * z);
  R[1] = 2 * (x * y - w * z);
  R[2] = 2 * (x * z + w * y);
  R[3] = 2 * (x * y + w * z);
  R[4] = 1 - 2 * (x * x + z * z);
  R[5] = 2 * (y * z - w * x);
  R[6] = 2 * (x * z - w * y);
  R[7] = 2 * (y * z + w * x);
  R[8] = 1 - 2 * (x * x + y * y);
}

/** The local frame: its origin (ECEF) and the east, north, up axes as ECEF vectors. */
export interface Anchor {
  lat: number;
  lon: number;
  h: number;
  origin: Vec3;
  e: Vec3;
  n: Vec3;
  u: Vec3;
}

export function anchorAt(lat: number, lon: number, h: number): Anchor {
  const sl = Math.sin(lat);
  const cl = Math.cos(lat);
  const so = Math.sin(lon);
  const co = Math.cos(lon);
  return {
    lat,
    lon,
    h,
    origin: geodeticToCart(WGS84_A, WGS84_F, lat, lon, h),
    e: [-so, co, 0],
    n: [-sl * co, -sl * so, cl],
    u: [cl * co, cl * so, sl],
  };
}

/** local ENU → ECEF */
export function toEcef(a: Anchor, p: ArrayLike<number>): Vec3 {
  return [
    a.origin[0] + a.e[0] * p[0]! + a.n[0] * p[1]! + a.u[0] * p[2]!,
    a.origin[1] + a.e[1] * p[0]! + a.n[1] * p[1]! + a.u[1] * p[2]!,
    a.origin[2] + a.e[2] * p[0]! + a.n[2] * p[1]! + a.u[2] * p[2]!,
  ];
}
/** a direction ECEF → local ENU */
export const dirToLocal = (a: Anchor, d: ArrayLike<number>): Vec3 => [
  a.e[0] * d[0]! + a.e[1] * d[1]! + a.e[2] * d[2]!,
  a.n[0] * d[0]! + a.n[1] * d[1]! + a.n[2] * d[2]!,
  a.u[0] * d[0]! + a.u[1] * d[1]! + a.u[2] * d[2]!,
];
export const dirToEcef = (a: Anchor, d: ArrayLike<number>): Vec3 => [
  a.e[0] * d[0]! + a.n[0] * d[1]! + a.u[0] * d[2]!,
  a.e[1] * d[0]! + a.n[1] * d[1]! + a.u[1] * d[2]!,
  a.e[2] * d[0]! + a.n[2] * d[1]! + a.u[2] * d[2]!,
];

/** Hamilton product a ⊗ b (w, x, y, z) */
export function qmul(a: ArrayLike<number>, b: ArrayLike<number>, out: Float64Array): Float64Array {
  const [aw, ax, ay, az] = [a[0]!, a[1]!, a[2]!, a[3]!];
  const [bw, bx, by, bz] = [b[0]!, b[1]!, b[2]!, b[3]!];
  out[0] = aw * bw - ax * bx - ay * by - az * bz;
  out[1] = aw * bx + ax * bw + ay * bz - az * by;
  out[2] = aw * by - ax * bz + ay * bw + az * bx;
  out[3] = aw * bz + ax * by - ay * bx + az * bw;
  return out;
}

/** The rotation between two anchors' local frames as a quaternion (old local → new local). */
export function frameChange(from: Anchor, to: Anchor): Float64Array {
  // columns: the old axes expressed in the new frame
  const ex = dirToLocal(to, from.e);
  const ny = dirToLocal(to, from.n);
  const uz = dirToLocal(to, from.u);
  const m00 = ex[0],
    m01 = ny[0],
    m02 = uz[0];
  const m10 = ex[1],
    m11 = ny[1],
    m12 = uz[1];
  const m20 = ex[2],
    m21 = ny[2],
    m22 = uz[2];
  const tr = m00 + m11 + m22;
  const q = new Float64Array(4);
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    q[0] = 0.25 * s;
    q[1] = (m21 - m12) / s;
    q[2] = (m02 - m20) / s;
    q[3] = (m10 - m01) / s;
  } else {
    // (frames a few hundred metres apart differ by a fraction of a degree: never this branch in practice)
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    q[0] = (m21 - m12) / s;
    q[1] = 0.25 * s;
    q[2] = (m01 + m10) / s;
    q[3] = (m02 + m20) / s;
  }
  return q;
}

/** The ground under the drone as a plane in the local frame: z = h + gx·x + gy·y. */
interface GroundPlane {
  h: number;
  gx: number;
  gy: number;
  known: boolean;
}

/** The collision spheres of an airframe (body FLU [m]): the body's at the centre (prop −1), then each prop's round its hub. */
export function collisionSpheres(af: Airframe): { c: Vec3; r: number; prop: number }[] {
  const pr = af.prop.diameter / 2;
  // (the body: the stack and the camera within the props' ring — the frame's own half-diagonal less a prop, at least 4 cm)
  const body = Math.max(0.04, af.radius - 2 * pr);
  return [{ c: [0, 0, 0], r: body, prop: -1 }, ...af.rotors.map((r, i) => ({ c: [r.x, r.y, r.z] as Vec3, r: pr, prop: i }))];
}

/** What struck: its material, its speed into it [m/s], the prop that took it (−1: the body), what it did to that prop. */
export interface Hit {
  mat: Material;
  speed: number;
  prop: number;
  result: "none" | "chipped" | "broken";
}

/** the top of the drone above its centre (the pack strapped on: what it lies on upside down) [m] — ESTIMATED for a 5″ (« à établir »:
 *  the 3D model), DS4; the families' own with DS8 */
export const FRAME_ABOVE_M = 0.045;

/** The contact points of an airframe (body FLU [m]): under each rotor's hub and under the centre — its feet —, then its top (DS4),
 *  then a place for each prop's rim (its lowest point, set at each step: `rimPoints`). */
export function contactPoints(af: Airframe): Vec3[] {
  const below = af.frameBelow;
  return [
    ...af.rotors.map((r): Vec3 => [r.x, r.y, -below]),
    [0, 0, -below],
    [0, 0, FRAME_ABOVE_M],
    ...af.rotors.map((r): Vec3 => [r.x, r.y, r.z]),
  ];
}

/** Each prop's rim point nearest the ground (body frame), its disc's (radius rp, in the body's x–y plane at its hub) lowest along
 *  `down` (the ground's normal, downwards, in the body frame): the hub itself when the disc lies flat. Written into `pts` from `at`. */
export function rimPoints(af: Airframe, down: ArrayLike<number>, pts: Vec3[], at: number): void {
  const rp = af.prop.diameter / 2;
  const L = Math.hypot(down[0]!, down[1]!);
  const ux = L > 1e-3 ? down[0]! / L : 0,
    uy = L > 1e-3 ? down[1]! / L : 0;
  for (let i = 0; i < af.rotors.length; i++) {
    const r = af.rotors[i]!;
    const p = pts[at + i]!;
    p[0] = r.x + rp * ux;
    p[1] = r.y + rp * uy;
    p[2] = r.z;
  }
}

export interface FlightEvents {
  /** the largest speed into the ground at a contact since the last read [m/s] */
  impact: number;
  /** the flight time dropped by capped frames [s] */
  dropped: number;
}

/** A drone flown on the Earth: physics, flight controller, ground, anchor. */
export class DroneFlight {
  readonly af: Airframe;
  readonly fc: FlightController;
  /** the gyro as its chip and frame make it */
  readonly sensor: GyroSensor;
  /** (DS13) its barometer fused with the accelerometer — the controller's altitude (ALT HOLD); null: a board without one */
  readonly baro: AltitudeEstimator | null;
  readonly state: SimState;
  readonly env: SimEnv;
  readonly dt: number;
  anchor: Anchor;
  /** the ground's plane under the drone, refreshed each frame */
  readonly ground: GroundPlane = { h: 0, gx: 0, gy: 0, known: false };
  /** on the ground: a contact point touches */
  onGround = false;
  readonly events: FlightEvents = { impact: 0, dropped: 0 };
  /** where the last placement put it (the restart's place) */
  home: Placement;
  /** what it may touch this frame besides the ground (DS4), local frame — the last `collect`'s */
  colliders: readonly Collider[] = [];
  /** the world's collision set round the drone for a frame, as far as `reach` [m] (null: the ground only) */
  collect: ((f: DroneFlight, reach: number) => readonly Collider[]) | null = null;
  /** its strikes since its placing: how many, the last, the props chipped and broken by them */
  readonly hits: {
    count: number;
    last: Hit | null;
    chipped: number;
    broken: number;
    byMat: Record<Material, number>;
    /** the strikes on a shape's underside (its normal downwards: an intrados, a ceiling) */
    ceiling: number;
  } = {
    count: 0,
    last: null,
    chipped: 0,
    broken: 0,
    byMat: { concrete: 0, wood: 0, foliage: 0, ground: 0 },
    ceiling: 0,
  };

  private readonly probe: GroundProbe;
  private readonly contacts: Vec3[];
  /** each contact point's sticking point on the ground (local frame), while it touches */
  private readonly stick: (Float64Array | null)[];
  private readonly k: number;
  private readonly c: number;
  private readonly spheres: { c: Vec3; r: number; prop: number }[];
  /** each sphere in a shape at the last step (a strike is its first step in) */
  private readonly inside: boolean[];
  private readonly hit = newContact();
  private readonly down = new Float64Array(3);
  private acc = 0;
  private readonly fW = new Float64Array(3);
  private readonly tB = new Float64Array(3);
  private readonly R = new Float64Array(9);
  /** (DS5) each rotor's height over the surface below it along its axis this step [m] (Infinity: none) — the ground effect's */
  readonly gap: Float64Array;
  /** (DS5) the highest roof or deck under each rotor's hub this frame (local frame's height; −Infinity: none) */
  private readonly floors: Float64Array;
  /** (DS7) a photo drone's pilot (drone/photo.ts): the sticks read as speeds, its controller flown in Angle by the radio it
   *  writes — at PHOTO_NAV_HZ, its last radio held between —; null: the sticks are the controller's own (FPV) */
  nav: PhotoPilot | null = null;
  /** the radio the pilot wrote */
  readonly navRadio: Radio = idleRadio();
  private navK = 0;
  /** (DS12) on a known ground since its placing: before, it waits where it was set down */
  private seated = false;

  constructor(af: Airframe, probe: GroundProbe, place: Placement, config: FcConfig = gameFcConfig()) {
    this.af = af;
    this.probe = probe;
    // (DS13: ALT HOLD's hover throttle set for this airframe — a centred stick engaged it at half throttle and climbed on)
    const baro = hasBaro(af);
    const cfg =
      baro && !config.altHold.hoverThrottle ? { ...config, altHold: { ...config.altHold, hoverThrottle: hoverPwmOf(af, config) } } : config;
    this.fc = new FlightController(cfg);
    this.sensor = new GyroSensor(af.imu, 1e6 / config.looptimeUs);
    this.baro = baro ? new AltitudeEstimator() : null;
    this.state = newSimState(af);
    this.env = defaultEnv();
    this.env.extForce = this.fW;
    this.env.extTorque = this.tB;
    this.gap = new Float64Array(af.rotors.length).fill(Number.POSITIVE_INFINITY);
    this.floors = new Float64Array(af.rotors.length).fill(Number.NEGATIVE_INFINITY);
    this.env.groundGap = this.gap;
    this.dt = config.looptimeUs * 1e-6;
    this.contacts = contactPoints(af);
    this.stick = this.contacts.map(() => null);
    this.spheres = collisionSpheres(af);
    this.inside = this.spheres.map(() => false);
    const w = af.mass * 9.81;
    // (the stiffness set on its feet: the weight shared by them, sunk by SAG_M — its top and its rims as stiff)
    const feet = af.rotors.length + 1;
    this.k = w / SAG_M / feet;
    this.c = 2 * ZETA * Math.sqrt((this.k * af.mass) / feet);
    this.home = place;
    this.anchor = anchorAt(place.lat, place.lon, 0);
    this.place(place);
  }

  /** Put the drone on the ground at a place, at rest, level with the ground's slope ignored (DS4: on any slope), its motors
   *  stopped; the flight controller keeps its state (armed stays as its switch says — the restart disarms by its switch). */
  place(p: Placement): void {
    this.home = p;
    const g = this.probe(p.lat, p.lon) ?? 0;
    this.anchor = anchorAt(p.lat, p.lon, g);
    this.env.g = normalGravity(p.lat, g);
    const s = this.state;
    // (at rest on its contact points: they share the weight, sunk by SAG_M — set above them, as before 10 Dec, it fell 4 mm and
    // spent its first frame off the ground: the game read that as a lift-off, e2e drone-model)
    s.p.set([0, 0, this.af.frameBelow - SAG_M]);
    s.v.fill(0);
    s.w.fill(0);
    s.rotor.fill(0);
    // (its rotors' last thrust and current gone with their spin: a relaunch reversed in 3D left a reversed thrust under ESCs set
    // forwards — DSIM-3D, 21 Dec 2026)
    s.thrust.fill(0);
    s.current.fill(0);
    s.reversed = false;
    // (new props: a relaunch is a fresh drone)
    s.propHealth.fill(1);
    this.inside.fill(false);
    this.hits.count = 0;
    this.hits.last = null;
    this.hits.chipped = 0;
    this.hits.broken = 0;
    this.hits.ceiling = 0;
    for (const k of Object.keys(this.hits.byMat) as Material[]) this.hits.byMat[k] = 0;
    // (its motors stopped: the controller's last command to them too — a drone parked kept it, read as motors commanded while
    // disarmed until its next loop: drone-explore's deep path, 10 Dec 2026)
    this.fc.duty.fill(0);
    this.stick.fill(null);
    // heading clockwise from north: the body's nose (x) at that azimuth — a rotation about up by (90° − heading)
    const yaw = Math.PI / 2 - p.heading;
    s.q.set([Math.cos(yaw / 2), 0, 0, Math.sin(yaw / 2)]);
    this.refreshGround();
    this.acc = 0;
    // (on the ground from its placing when the ground is known, before its first step)
    this.onGround = this.ground.known;
    this.seated = this.ground.known;
    // (a photo drone's pilot: its place and height held let go — set down elsewhere, nothing to hold —, updated at its next step)
    this.nav?.release();
    this.navK = 0;
    // (DS13: its barometer's estimate started afresh where it is set down — `baro` is made before the constructor's placing)
    this.baro?.reset();
  }

  /** The ground's plane under the drone from three probes (the frame's start). */
  refreshGround(): void {
    const s = this.state;
    const at = (dx: number, dy: number): number | null => {
      const q = toEcef(this.anchor, [s.p[0]! + dx, s.p[1]! + dy, 0]);
      const g = cartToGeodetic(WGS84_A, WGS84_F, q);
      const h = this.probe(g.lat, g.lon);
      if (h === null) return null;
      // the ground's point in the local frame: its height along the ellipsoid's normal there ≈ along up (the anchor's tilt
      // over 500 m is 0.005°), the local plane's own drop under the ellipsoid (curvature) included by g.h
      return h - g.h;
    };
    const h0 = at(0, 0);
    const hx = at(PROBE_M, 0);
    const hy = at(0, PROBE_M);
    if (h0 === null || hx === null || hy === null) {
      this.ground.known = false;
      return;
    }
    this.ground.known = true;
    this.ground.gx = (hx - h0) / PROBE_M;
    this.ground.gy = (hy - h0) / PROBE_M;
    this.ground.h = h0 - this.ground.gx * s.p[0]! - this.ground.gy * s.p[1]!;
  }

  /** A frame of `dt` seconds with this radio: the ground refreshed, the steps taken, the anchor moved if far. */
  advance(dt: number, radio: Radio): number {
    let fdt = Number.isFinite(dt) && dt > 0 ? dt : 0;
    if (fdt > MAX_FRAME_S) {
      this.events.dropped += fdt - MAX_FRAME_S;
      fdt = MAX_FRAME_S;
    }
    const G0 = this.ground;
    const was = G0.known ? { h: G0.h, gx: G0.gx, gy: G0.gy } : null;
    this.refreshGround();
    this.followGround(was);
    // (the world's set: as far as it may fly in this frame, its size and a metre's margin)
    if (this.collect) {
      const s0 = this.state;
      const reach = this.af.radius + Math.hypot(s0.v[0]!, s0.v[1]!, s0.v[2]!) * fdt + 1;
      // (only the shapes whose box comes within reach: tested at every step, a wider set costs each one — DS4's budget)
      this.colliders = this.collect(this, reach).filter((c) => boxHit(c.box, s0.p[0]!, s0.p[1]!, s0.p[2]!, reach));
    }
    // (DS5: the roofs and decks under each rotor's hub, this frame — the ground plane's own is read at every step)
    rotation(this.state.q, this.R);
    for (let i = 0; i < this.af.rotors.length; i++) {
      const r = this.af.rotors[i]!;
      const R = this.R;
      const p = this.state.p;
      this.floors[i] = this.colliders.length
        ? floorUnder(
            this.colliders,
            p[0]! + R[0]! * r.x + R[1]! * r.y + R[2]! * r.z,
            p[1]! + R[3]! * r.x + R[4]! * r.y + R[5]! * r.z,
            p[2]! + R[6]! * r.x + R[7]! * r.y + R[8]! * r.z,
          )
        : Number.NEGATIVE_INFINITY;
    }
    this.acc += fdt;
    let n = 0;
    while (this.acc >= this.dt - 1e-12) {
      this.acc -= this.dt;
      this.step(radio);
      n++;
    }
    const s = this.state;
    if (Math.hypot(s.p[0]!, s.p[1]!) > REANCHOR_M) this.reanchor();
    return n;
  }

  /** (DS12) The ground revised under it this frame — `was` its plane before (null: not known) —: the world moved, not the drone.
   *  Set down before its ground was known: on it now, at rest. Standing: carried with its height. In the air: a ground come up
   *  through it sets it on top, its fall stopped. */
  followGround(was: { h: number; gx: number; gy: number } | null): void {
    const G = this.ground;
    if (!G.known) return;
    const s = this.state;
    const x = s.p[0]!;
    const y = s.p[1]!;
    const now = G.h + G.gx * x + G.gy * y;
    if (!this.seated) {
      s.p[2] = now + this.af.frameBelow - SAG_M;
      s.v.fill(0);
      s.w.fill(0);
      this.stick.fill(null);
      this.seated = true;
      this.onGround = true;
      return;
    }
    if (!was) return;
    const dz = now - (was.h + was.gx * x + was.gy * y);
    if (dz === 0) return;
    if (this.onGround) {
      // (its feet's sticking points left where they were: the offset to them is taken along the ground's plane, and on a slope its
      // stretch slips them back within a step — moving them too changed nothing a test could see, the mutation bench showed)
      s.p[2] = s.p[2]! + dz;
      return;
    }
    // (in the air: its lowest contact point under the new ground — come up through it —: set on top)
    rotation(s.q, this.R);
    const R = this.R;
    let deep = 0;
    for (const c of this.contacts) {
      const px = x + R[0]! * c[0] + R[1]! * c[1] + R[2]! * c[2];
      const py = y + R[3]! * c[0] + R[4]! * c[1] + R[5]! * c[2];
      const pz = s.p[2]! + R[6]! * c[0] + R[7]! * c[1] + R[8]! * c[2];
      deep = Math.max(deep, G.h + G.gx * px + G.gy * py - pz);
    }
    if (deep > PLACED_DEPTH_M) {
      s.p[2] = s.p[2]! + deep - SAG_M;
      if (s.v[2]! < 0) s.v[2] = 0;
    }
  }

  /** One loop: the controller reads the drone, the ground pushes, the physics steps. */
  step(radio: Radio): void {
    const s = this.state;
    let r = radio;
    const nav = this.nav;
    if (nav) {
      // (DS7: its pilot at its own rate — the sticks as speeds and a centred throttle —, the arm switch the pilot's own)
      const every = Math.max(1, Math.round(1 / (PHOTO_NAV_HZ * this.dt)));
      if (this.navK++ % every === 0) {
        nav.update(every * this.dt, s, { onGround: this.onGround, agl: this.heightOverGround() }, radio, this.navRadio);
      }
      // (its turtle's switch never set: the pilot does not write it, and a photo drone's ESCs do not reverse)
      this.navRadio.switches.arm = radio.switches.arm;
      r = this.navRadio;
    }
    // (DS13: its barometer's height over the ellipsoid — the anchor's height and the local up: a new anchor changes neither)
    if (this.baro) this.fc.altitude = this.baro.step(this.dt, this.anchor.h + s.p[2]!, s.v[2]!);
    // (the ESCs' direction — the crash flip's, 3D's —: the rotors braked to a stop before they turn the other way)
    const duty = escSense(s, this.fc.reversed, this.fc.loop(s, r, this.sensor.sample(s, this.dt)));
    // (DS12: its ground not known since it was set down — it waits there, nothing moves)
    if (!this.seated) return;
    this.contact();
    this.collide();
    stepDynamics(this.af, s, duty, this.env, this.dt);
  }

  /** Each sphere against the frame's collision set: pushed out, held by friction, a strike's damage (added to the ground's). */
  private collide(): void {
    const list = this.colliders;
    if (!list.length) return;
    const s = this.state;
    // (the attitude's matrix: contact()'s, this same step's)
    const R = this.R;
    const K = this.hit;
    const m = this.af.mass;
    // ω in the local frame
    const w0 = R[0]! * s.w[0]! + R[1]! * s.w[1]! + R[2]! * s.w[2]!;
    const w1 = R[3]! * s.w[0]! + R[4]! * s.w[1]! + R[5]! * s.w[2]!;
    const w2 = R[6]! * s.w[0]! + R[7]! * s.w[1]! + R[8]! * s.w[2]!;
    for (let i = 0; i < this.spheres.length; i++) {
      const S = this.spheres[i]!;
      const c = S.c;
      const ox = R[0]! * c[0] + R[1]! * c[1] + R[2]! * c[2];
      const oy = R[3]! * c[0] + R[4]! * c[1] + R[5]! * c[2];
      const oz = R[6]! * c[0] + R[7]! * c[1] + R[8]! * c[2];
      if (!deepestContact(list, s.p[0]! + ox, s.p[1]! + oy, s.p[2]! + oz, S.r, K)) {
        this.inside[i] = false;
        continue;
      }
      const M = MATERIALS[K.mat];
      // the contact's point on the sphere, from the centre of mass, and its velocity v + ω × a
      const ax = ox - K.nx * S.r;
      const ay = oy - K.ny * S.r;
      const az = oz - K.nz * S.r;
      const vx = s.v[0]! + (w1 * az - w2 * ay);
      const vy = s.v[1]! + (w2 * ax - w0 * az);
      const vz = s.v[2]! + (w0 * ay - w1 * ax);
      const vn = vx * K.nx + vy * K.ny + vz * K.nz;
      if (!this.inside[i]) {
        // (deeper at its first step in than a step's flight could take it: not flown into — set down, parked or taken back against
        // the shape, or the shape come in round it —: put out of it, no push, no strike; drone-explore's deep path, 10 Dec 2026: taken
        // back against the wall it had struck, the wall's spring threw it 1.5 m)
        if (K.depth > PLACED_DEPTH_M + 2 * Math.abs(vn) * this.dt) {
          s.p[0] = s.p[0]! + K.nx * K.depth;
          s.p[1] = s.p[1]! + K.ny * K.depth;
          s.p[2] = s.p[2]! + K.nz * K.depth;
          continue;
        }
        this.inside[i] = true;
        this.strike(S.prop, K.mat, -vn, K.nz < -0.7);
      }
      // (a roof or a deck under it: the ground there)
      if (K.nz > 0.7) this.onGround = true;
      const k = COLLIDE_K * M.stiffness;
      const cd = 2 * M.zeta * Math.sqrt(k * m);
      let fn = k * K.depth - cd * vn;
      if (fn < 0) fn = 0;
      // Coulomb's friction against the sliding, its viscous part below it (no sticking point: a wall is not stood on)
      const tx = vx - vn * K.nx;
      const ty = vy - vn * K.ny;
      const tz = vz - vn * K.nz;
      const vt = Math.hypot(tx, ty, tz);
      const ft = vt > 1e-9 ? Math.min(M.mu * fn, cd * vt) / vt : 0;
      const Fx = fn * K.nx - ft * tx;
      const Fy = fn * K.ny - ft * ty;
      const Fz = fn * K.nz - ft * tz;
      this.fW[0]! += Fx;
      this.fW[1]! += Fy;
      this.fW[2]! += Fz;
      const Tx = ay * Fz - az * Fy;
      const Ty = az * Fx - ax * Fz;
      const Tz = ax * Fy - ay * Fx;
      this.tB[0]! += R[0]! * Tx + R[3]! * Ty + R[6]! * Tz;
      this.tB[1]! += R[1]! * Tx + R[4]! * Ty + R[7]! * Tz;
      this.tB[2]! += R[2]! * Tx + R[5]! * Ty + R[8]! * Tz;
    }
  }

  /** A sphere's first step into a shape: counted; a prop struck faster than its material's damage speed chipped, twice that broken. */
  private strike(prop: number, mat: Material, speed: number, ceiling = false): void {
    if (!(speed >= STRIKE_MIN_MS)) return;
    if (ceiling) this.hits.ceiling++;
    let result: Hit["result"] = "none";
    if (prop >= 0) {
      const H = this.state.propHealth;
      const dm = MATERIALS[mat].damageMs;
      const was = H[prop]!;
      if (speed > 2 * dm) H[prop] = 0;
      else if (speed > dm) H[prop] = Math.min(was, PROP_CHIPPED);
      if (H[prop]! < was) {
        result = H[prop] === 0 ? "broken" : "chipped";
        if (result === "broken") this.hits.broken++;
        else this.hits.chipped++;
      }
    }
    this.hits.count++;
    this.hits.byMat[mat]++;
    this.hits.last = { mat, speed, prop, result };
  }

  /** (DS5) Each rotor's height over the surface below it along its axis (down the body's −z), into `gap`: the ground's plane, or
   *  a roof or deck under its hub (this frame's floors) if nearer; a rotor tilted past ~78° sees none (Infinity). */
  private groundGaps(R: Float64Array): void {
    const s = this.state;
    const G = this.ground;
    // the rotors' axis, downwards, in the local frame
    const dx = -R[2]!,
      dy = -R[5]!,
      dz = -R[8]!;
    for (let i = 0; i < this.af.rotors.length; i++) {
      const r = this.af.rotors[i]!;
      const hx = s.p[0]! + R[0]! * r.x + R[1]! * r.y + R[2]! * r.z;
      const hy = s.p[1]! + R[3]! * r.x + R[4]! * r.y + R[5]! * r.z;
      const hz = s.p[2]! + R[6]! * r.x + R[7]! * r.y + R[8]! * r.z;
      let gap = Number.POSITIVE_INFINITY;
      if (G.known) {
        // the ray hub + t·d meets z = h + gx·x + gy·y
        const den = G.gx * dx + G.gy * dy - dz;
        if (den > 0.2) gap = Math.max(0, (hz - G.h - G.gx * hx - G.gy * hy) / den);
      }
      const f = this.floors[i]!;
      if (f > Number.NEGATIVE_INFINITY && -dz > 0.2) gap = Math.min(gap, Math.max(0, (hz - f) / -dz));
      this.gap[i] = gap;
    }
  }

  /** The ground's push at each contact point below the plane: spring, damper, friction. */
  private contact(): void {
    const s = this.state;
    this.fW.fill(0);
    this.tB.fill(0);
    this.onGround = false;
    // (the attitude's matrix, for collide() too — even without a ground known)
    const R = this.R;
    rotation(s.q, R);
    this.groundGaps(R);
    const G = this.ground;
    if (!G.known) return;
    // the plane's unit normal
    const nl = Math.hypot(G.gx, G.gy, 1);
    const nx = -G.gx / nl;
    const ny = -G.gy / nl;
    const nz = 1 / nl;
    // (DS4: each prop's rim point nearest the ground this step — the ground's normal, downwards, in the body frame)
    const rim0 = this.af.rotors.length + 2;
    const down = this.down;
    down[0] = -(R[0]! * nx + R[3]! * ny + R[6]! * nz);
    down[1] = -(R[1]! * nx + R[4]! * ny + R[7]! * nz);
    down[2] = -(R[2]! * nx + R[5]! * ny + R[8]! * nz);
    rimPoints(this.af, down, this.contacts, rim0);
    for (let ci = 0; ci < this.contacts.length; ci++) {
      const c = this.contacts[ci]!;
      // the point's offset in the local frame, and its velocity v + ω × r (ω in body: rotated)
      const ox = R[0]! * c[0] + R[1]! * c[1] + R[2]! * c[2];
      const oy = R[3]! * c[0] + R[4]! * c[1] + R[5]! * c[2];
      const oz = R[6]! * c[0] + R[7]! * c[1] + R[8]! * c[2];
      const px = s.p[0]! + ox;
      const py = s.p[1]! + oy;
      const pz = s.p[2]! + oz;
      const depth = (G.h + G.gx * px + G.gy * py - pz) * nz;
      if (!(depth > 0)) {
        this.stick[ci] = null;
        continue;
      }
      this.onGround = true;
      const wb0 = s.w[0]!;
      const wb1 = s.w[1]!;
      const wb2 = s.w[2]!;
      // ω × r in body, then to local
      const cx = wb1 * c[2] - wb2 * c[1];
      const cy = wb2 * c[0] - wb0 * c[2];
      const cz = wb0 * c[1] - wb1 * c[0];
      const vx = s.v[0]! + R[0]! * cx + R[1]! * cy + R[2]! * cz;
      const vy = s.v[1]! + R[3]! * cx + R[4]! * cy + R[5]! * cz;
      const vz = s.v[2]! + R[6]! * cx + R[7]! * cy + R[8]! * cz;
      const vn = vx * nx + vy * ny + vz * nz;
      if (-vn > this.events.impact) this.events.impact = -vn;
      // (a prop's rim striking the ground: as a wall would chip or break it — its first step on it)
      if (ci >= rim0 && !this.stick[ci]) this.strike(ci - rim0, "ground", -vn);
      let fn = this.k * depth - this.c * vn;
      if (fn < 0) fn = 0;
      // friction: the tangential spring and damper to the sticking point, capped at μ·N (then it slides)
      const tx = vx - vn * nx;
      const ty = vy - vn * ny;
      const tz = vz - vn * nz;
      let a = this.stick[ci];
      if (!a) a = this.stick[ci] = Float64Array.of(px, py, pz);
      let dx = px - a[0]!;
      let dy = py - a[1]!;
      let dz = pz - a[2]!;
      const dn = dx * nx + dy * ny + dz * nz;
      dx -= dn * nx;
      dy -= dn * ny;
      dz -= dn * nz;
      let ftx = -this.k * dx - this.c * tx;
      let fty = -this.k * dy - this.c * ty;
      let ftz = -this.k * dz - this.c * tz;
      const ft = Math.hypot(ftx, fty, ftz);
      const cap = MU * fn;
      if (ft > cap) {
        const sc = ft > 0 ? cap / ft : 0;
        ftx *= sc;
        fty *= sc;
        ftz *= sc;
        // the sticking point slides along so that the spring pulls exactly the cap
        a[0] = px + (ftx + this.c * tx) / this.k;
        a[1] = py + (fty + this.c * ty) / this.k;
        a[2] = pz + (ftz + this.c * tz) / this.k;
      }
      const Fx = fn * nx + ftx;
      const Fy = fn * ny + fty;
      const Fz = fn * nz + ftz;
      this.fW[0]! += Fx;
      this.fW[1]! += Fy;
      this.fW[2]! += Fz;
      // torque (local) o × F, to the body frame: Rᵀ
      const Tx = oy * Fz - oz * Fy;
      const Ty = oz * Fx - ox * Fz;
      const Tz = ox * Fy - oy * Fx;
      this.tB[0]! += R[0]! * Tx + R[3]! * Ty + R[6]! * Tz;
      this.tB[1]! += R[1]! * Tx + R[4]! * Ty + R[7]! * Tz;
      this.tB[2]! += R[2]! * Tx + R[5]! * Ty + R[8]! * Tz;
    }
  }

  /** A new anchor under the drone, the state carried over exactly. */
  reanchor(): void {
    const s = this.state;
    const P = toEcef(this.anchor, s.p);
    const g = cartToGeodetic(WGS84_A, WGS84_F, P);
    const next = anchorAt(g.lat, g.lon, g.h - s.p[2]!);
    const v = dirToLocal(next, dirToEcef(this.anchor, s.v));
    const local = dirToLocal(next, [P[0] - next.origin[0], P[1] - next.origin[1], P[2] - next.origin[2]]);
    const dq = frameChange(this.anchor, next);
    const q = qmul(dq, s.q, new Float64Array(4));
    const qn = Math.hypot(q[0]!, q[1]!, q[2]!, q[3]!);
    for (let i = 0; i < 4; i++) s.q[i] = q[i]! / qn;
    s.p.set(local);
    s.v.set(v);
    this.anchor = next;
    this.stick.fill(null);
    // (the set was in the old frame: gathered again at the next frame)
    this.colliders = [];
    this.env.g = normalGravity(next.lat, next.h + s.p[2]!);
    this.refreshGround();
  }

  /** The drone's centre of mass, ECEF [m]. */
  position(): Vec3 {
    return toEcef(this.anchor, this.state.p);
  }

  /** The velocity of its centre of mass over the ground (the Earth's frame), ECEF [m/s]. */
  velocity(): Vec3 {
    return dirToEcef(this.anchor, this.state.v);
  }

  /** Its geodetic place [rad] and height over the ellipsoid [m]. */
  geodetic(): { lat: number; lon: number; h: number } {
    return cartToGeodetic(WGS84_A, WGS84_F, this.position());
  }

  /** The body's axes (FLU) in the local frame (east, north, up at the anchor): forward, left, up. */
  localAxes(): [Vec3, Vec3, Vec3] {
    const q = this.state.q;
    const [w, x, y, z] = [q[0]!, q[1]!, q[2]!, q[3]!];
    return [
      [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)],
      [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)],
      [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)],
    ];
  }

  /** The body's axes (FLU) as ECEF vectors: forward, left, up. */
  axes(): [Vec3, Vec3, Vec3] {
    const [f, l, u] = this.localAxes();
    return [dirToEcef(this.anchor, f), dirToEcef(this.anchor, l), dirToEcef(this.anchor, u)];
  }

  /** The height of its centre over the ground plane under it [m] (null: the ground unknown). */
  heightOverGround(): number | null {
    const G = this.ground;
    if (!G.known) return null;
    const s = this.state;
    return s.p[2]! - (G.h + G.gx * s.p[0]! + G.gy * s.p[1]!);
  }

  /** Read and clear the events. */
  takeEvents(): FlightEvents {
    const e = { ...this.events };
    this.events.impact = 0;
    this.events.dropped = 0;
    return e;
  }
}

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
// thrust lifts it, lands on any slope the friction holds. A hard landing is recorded (its speed into the ground); what it
// breaks is DS4's.
//
// Time: steps of the loop's period (8 kHz by default) taken under each frame by an accumulator; at most MAX_FRAME_S of flight
// per frame (a long frame is not caught up: the time dropped is counted).

import type { Vec3 } from "../physics";
import { cartToGeodetic, geodeticToCart, WGS84_A, WGS84_F } from "../system/ellipsoid";
import type { Airframe } from "./airframe";
import { defaultEnv, newSimState, type SimEnv, type SimState, stepDynamics } from "./dynamics";
import { defaultFcConfig, type FcConfig, FlightController, type Radio } from "./fc/controller";
import { GyroSensor } from "./sensors";

/** The ground's height over the WGS84 ellipsoid [m] at a geodetic latitude and longitude [rad] (null: not known yet). */
export type GroundProbe = (lat: number, lon: number) => number | null;

/** Where the drone is put: a geodetic place [rad], its heading [rad, clockwise from north]; on the ground there. */
export interface Placement {
  lat: number;
  lon: number;
  heading: number;
}

export const REANCHOR_M = 500;
export const MAX_FRAME_S = 0.1;
/** the probes' spread around the drone to fit the ground's plane [m] */
const PROBE_M = 1;
/** the contact's stiffness per point [N/m] as a share of the weight: 2 mm of sag under the whole weight on one point */
const SAG_M = 0.002;
const ZETA = 0.7;
const MU = 0.6;

/** WGS84's normal gravity (Somigliana) at a latitude [rad], with the free-air gradient for the height [m]. */
export function normalGravity(lat: number, h: number): number {
  const s2 = Math.sin(lat) ** 2;
  // γe 9.7803253359 m/s², k 0.00193185265241, e² 0.00669437999013 (NIMA TR8350.2, WGS84 §4.2)
  const g0 = (9.7803253359 * (1 + 0.00193185265241 * s2)) / Math.sqrt(1 - 0.00669437999013 * s2);
  return g0 - 3.086e-6 * h;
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
const dirToLocal = (a: Anchor, d: ArrayLike<number>): Vec3 => [
  a.e[0] * d[0]! + a.e[1] * d[1]! + a.e[2] * d[2]!,
  a.n[0] * d[0]! + a.n[1] * d[1]! + a.n[2] * d[2]!,
  a.u[0] * d[0]! + a.u[1] * d[1]! + a.u[2] * d[2]!,
];
const dirToEcef = (a: Anchor, d: ArrayLike<number>): Vec3 => [
  a.e[0] * d[0]! + a.n[0] * d[1]! + a.u[0] * d[2]!,
  a.e[1] * d[0]! + a.n[1] * d[1]! + a.u[1] * d[2]!,
  a.e[2] * d[0]! + a.n[2] * d[1]! + a.u[2] * d[2]!,
];

/** Hamilton product a ⊗ b (w, x, y, z) */
function qmul(a: ArrayLike<number>, b: ArrayLike<number>, out: Float64Array): Float64Array {
  const [aw, ax, ay, az] = [a[0]!, a[1]!, a[2]!, a[3]!];
  const [bw, bx, by, bz] = [b[0]!, b[1]!, b[2]!, b[3]!];
  out[0] = aw * bw - ax * bx - ay * by - az * bz;
  out[1] = aw * bx + ax * bw + ay * bz - az * by;
  out[2] = aw * by - ax * bz + ay * bw + az * bx;
  out[3] = aw * bz + ax * by - ay * bx + az * bw;
  return out;
}

/** The rotation between two anchors' local frames as a quaternion (old local → new local). */
function frameChange(from: Anchor, to: Anchor): Float64Array {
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

/** The contact points of an airframe (body FLU [m]): under each rotor's hub and under the centre. */
export function contactPoints(af: Airframe): Vec3[] {
  const below = af.frameBelow;
  return [...af.rotors.map((r): Vec3 => [r.x, r.y, -below]), [0, 0, -below]];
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

  private readonly probe: GroundProbe;
  private readonly contacts: Vec3[];
  /** each contact point's sticking point on the ground (local frame), while it touches */
  private readonly stick: (Float64Array | null)[];
  private readonly k: number;
  private readonly c: number;
  private acc = 0;
  private readonly fW = new Float64Array(3);
  private readonly tB = new Float64Array(3);
  private readonly R = new Float64Array(9);

  constructor(af: Airframe, probe: GroundProbe, place: Placement, config: FcConfig = defaultFcConfig()) {
    this.af = af;
    this.probe = probe;
    this.fc = new FlightController(config);
    this.sensor = new GyroSensor(af.imu, 1e6 / config.looptimeUs);
    this.state = newSimState(af);
    this.env = defaultEnv();
    this.env.extForce = this.fW;
    this.env.extTorque = this.tB;
    this.dt = config.looptimeUs * 1e-6;
    this.contacts = contactPoints(af);
    this.stick = this.contacts.map(() => null);
    const w = af.mass * 9.81;
    this.k = w / SAG_M / this.contacts.length;
    this.c = 2 * ZETA * Math.sqrt((this.k * af.mass) / this.contacts.length);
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
    s.reversed = false;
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
    this.refreshGround();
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

  /** One loop: the controller reads the drone, the ground pushes, the physics steps. */
  step(radio: Radio): void {
    const s = this.state;
    const duty = this.fc.loop(s, radio, this.sensor.sample(s, this.dt));
    s.reversed = this.fc.arming.crashFlip;
    this.contact();
    stepDynamics(this.af, s, duty, this.env, this.dt);
  }

  /** The ground's push at each contact point below the plane: spring, damper, friction. */
  private contact(): void {
    const s = this.state;
    this.fW.fill(0);
    this.tB.fill(0);
    this.onGround = false;
    const G = this.ground;
    if (!G.known) return;
    const R = this.R;
    const [w, x, y, z] = [s.q[0]!, s.q[1]!, s.q[2]!, s.q[3]!];
    R[0] = 1 - 2 * (y * y + z * z);
    R[1] = 2 * (x * y - w * z);
    R[2] = 2 * (x * z + w * y);
    R[3] = 2 * (x * y + w * z);
    R[4] = 1 - 2 * (x * x + z * z);
    R[5] = 2 * (y * z - w * x);
    R[6] = 2 * (x * z - w * y);
    R[7] = 2 * (y * z + w * x);
    R[8] = 1 - 2 * (x * x + y * y);
    // the plane's unit normal
    const nl = Math.hypot(G.gx, G.gy, 1);
    const nx = -G.gx / nl;
    const ny = -G.gy / nl;
    const nz = 1 / nl;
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

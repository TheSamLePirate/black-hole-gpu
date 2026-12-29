// Our universe, beyond our end of the wormhole (ANALYSE-INTEGRATION.md §3.9): the solar system
// (solar.ts), in the home frame of our mouth. The ship feels the Newtonian pull of all its bodies (and
// of the oblate ones' J2, J3, J4: geopotential.ts),
// less the frame's own acceleration (the mouth falls around the Sun with Saturn); the Dneg metric has
// no gravity (g_tt = −1) and their bending of light (~10⁻⁸ rad at Saturn) is left out.
//
// Far from the mouth the Dneg space is flat to 10⁻³ (beyond 100 ρ): the ship then moves in the home
// frame's Cartesian coordinates; near it, along the Dneg metric's geodesics (controls.ts).

import type { Vec3 } from "../physics";
import { dot } from "../math/vec3";
import { ellOfR, radius, repToSide, sidePosition, sideToRep, type Dneg } from "../wormhole";
import { GARGANTUA_SYSTEM } from "./bodies";
import { bodyState } from "./ephemeris";
import { ephemerisVersion } from "./de440";
import { poleOfDate, zonalAccel } from "./geopotential";
import { withinBody } from "./ellipsoid";
import { shortenForPass, strongestPull } from "./cruise";
import { mouthAccel, SOLAR_BODIES, solarState, spinVector } from "./solar";
import { bodyFixedOf, figureUp, fromBodyFixed, groundPointOf, groundVelocity, toBodyFixed } from "./our-surface";
import { M_METRES } from "../units";

/** Our universe's massive bodies: the Sun, the planets and their moons. */
export const OUR_BODIES = GARGANTUA_SYSTEM.bodies
  .filter((b) => b.universe === "ours" && b.mass > 0)
  .map((b) => ({ id: b.id, mass: b.mass, radius: b.radius }));

/** A point of our side (ℓ < 0, rep direction n) in the home frame. */
export function homeOf(w: Dneg, l: number, n: Vec3): Vec3 {
  const r = radius(w, l)[0];
  return [r * n[0], -r * n[1], r * n[2]];
}

/** A home-frame point → (ℓ < 0, rep direction n). */
export function repOf(w: Dneg, X: Vec3): { l: number; n: Vec3 } {
  const r = Math.hypot(...X);
  return { l: -ellOfR(w, r), n: sidePosition(-1, [X[0] / r, X[1] / r, X[2] / r]) };
}

/** Home vector at (ℓ, n) → rep vector (radial part in proper length), and back. */
export function homeToRep(w: Dneg, l: number, n: Vec3, v: Vec3): Vec3 {
  const nh: Vec3 = [n[0], -n[1], n[2]];
  const slope = Math.max(Math.abs(radius(w, l)[1]), 1e-3);
  const k = (v[0] * nh[0] + v[1] * nh[1] + v[2] * nh[2]) * (1 / slope - 1);
  return sideToRep(-1, n, [v[0] + k * nh[0], v[1] + k * nh[1], v[2] + k * nh[2]]);
}
export function repToHomeVec(w: Dneg, l: number, n: Vec3, v: Vec3): Vec3 {
  const u = repToSide(-1, n, v);
  const nh: Vec3 = [n[0], -n[1], n[2]];
  const slope = Math.max(Math.abs(radius(w, l)[1]), 1e-3);
  const k = (u[0] * nh[0] + u[1] * nh[1] + u[2] * nh[2]) * (slope - 1);
  return [u[0] + k * nh[0], u[1] + k * nh[1], u[2] + k * nh[2]];
}

type HomePull = { acc: Vec3; inside: string | null; tDyn: number; tDot: number };
// (the last answers without V: the craft's frame asks it a dozen times a frame at the same point and instant —
// sfFrame's readers, the station-keeping's two points; the same numbers, ephemerides unchanged)
const PULL_MEMO = 4;
const pullMemo: { x: number; y: number; z: number; t: number; v: number; g: HomePull }[] = [];
let pullNext = 0;

/** The pull at a home-frame point at time t (the frame's own acceleration taken off); with V, the rate its fall time changes at. */
export function gravityHome(X: Vec3, t: number, V?: Vec3): HomePull {
  if (V) return pullAt(X, t, V);
  for (const m of pullMemo)
    if (m.x === X[0] && m.y === X[1] && m.z === X[2] && m.t === t && m.v === ephemerisVersion)
      return { acc: [m.g.acc[0], m.g.acc[1], m.g.acc[2]], inside: m.g.inside, tDyn: m.g.tDyn, tDot: 0 };
  const g = pullAt(X, t);
  const e = { x: X[0], y: X[1], z: X[2], t, v: ephemerisVersion, g: { ...g, acc: [g.acc[0], g.acc[1], g.acc[2]] as Vec3 } };
  if (pullMemo.length < PULL_MEMO) pullMemo.push(e);
  else pullMemo[pullNext] = e;
  pullNext = (pullNext + 1) % PULL_MEMO;
  return g;
}

function pullAt(X: Vec3, t: number, V?: Vec3): HomePull {
  const f = mouthAccel(t);
  let a: Vec3 = [-f[0], -f[1], -f[2]];
  let inside: string | null = null;
  let tDyn = Infinity,
    tDot = 0;
  const most = V ? strongestPull(OUR_BODIES, X, t) : 0;
  for (const b of OUR_BODIES) {
    const S = solarState(b.id, t);
    const P = S.pos;
    const d: Vec3 = [P[0] - X[0], P[1] - X[1], P[2] - X[2]];
    const r = Math.hypot(...d);
    // (within its figure: the Earth's ellipsoid inside its equator's sphere — the poles 21 km in)
    // (a giant's: under its deep floor — its clouds flown through: ellipsoid.ts deepShare)
    const within = withinBody(b.id, r, -dot(d, poleOfDate(b.id, t)), b.radius);
    if (within) inside = b.id;
    const re = within ? Math.max(r, b.radius) : r;
    const k = b.mass / re ** 3;
    a = [a[0] + k * d[0], a[1] + k * d[1], a[2] + k * d[2]];
    // (its oblateness: J2, J3, J4 — geopotential.ts)
    const z = !within ? zonalAccel(b.id, b.mass, [-d[0], -d[1], -d[2]], t) : null;
    if (z) a = [a[0] + z[0], a[1] + z[1], a[2] + z[2]];
    const td = Math.sqrt(re ** 3 / b.mass);
    if (td < tDyn) {
      tDyn = td;
      // (with V: the rate the fall time changes at — a time-symmetric step: our-predict's symmetricStep)
      tDot = V && !within ? (-1.5 * td * (d[0] * (V[0] - S.vel[0]) + d[1] * (V[1] - S.vel[1]) + d[2] * (V[2] - S.vel[2]))) / (r * r) : 0;
    }
    if (V && !within) {
      const q = { tDyn, tDot };
      shortenForPass(q, b.mass, d, [V[0] - S.vel[0], V[1] - S.vel[1], V[2] - S.vel[2]], r, most);
      ({ tDyn, tDot } = q);
    }
  }
  return { acc: a, inside, tDyn, tDot };
}

/**
 * The pull at (ℓ, n) on our side as a rep vector (its radial part in proper length, like the
 * camera's velocity); inside: the body it is within; tDyn: the shortest fall time there.
 */
export function ourGravity(w: Dneg, l: number, n: Vec3, t: number) {
  const g = gravityHome(homeOf(w, l, n), t);
  return { acc: homeToRep(w, l, n, g.acc), inside: g.inside, tDyn: g.tDyn };
}

/** A body's place and velocity in the home frame at t. */
export const ourState = (id: string, t: number) => bodyState(GARGANTUA_SYSTEM, id, t);

/**
 * The mission's departure (§3.9): 10⁶ km from Saturn, beyond it from the mouth and 14° aside
 * (towards the Sun), so that Saturn with its rings (≈ 16°) and the throat behind it (≈ 8.5°) stand
 * side by side; looking between them. Home frame, at time t.
 */
export function saturnDeparture(t = 0): { X: Vec3; fwd: Vec3; up: Vec3; vel: Vec3 } {
  const st = ourState("saturn", t);
  const S = st.pos;
  const r = Math.hypot(...S);
  const s: Vec3 = [S[0] / r, S[1] / r, S[2] / r];
  // (aside towards the Sun: its direction from Saturn, less its part along s)
  const sun = ourState("sun", t).pos;
  const toSun: Vec3 = [sun[0] - S[0], sun[1] - S[1], sun[2] - S[2]];
  const ts = toSun[0] * s[0] + toSun[1] * s[1] + toSun[2] * s[2];
  const e: Vec3 = [toSun[0] - ts * s[0], toSun[1] - ts * s[1], toSun[2] - ts * s[2]];
  const el = Math.hypot(...e);
  const a = (14 * Math.PI) / 180;
  const d = 1e9 / M_METRES; // 10⁶ km in M (10⁸ M☉)
  const u: Vec3 = [0, 1, 2].map((i) => s[i]! * Math.cos(a) + (e[i]! / el) * Math.sin(a)) as Vec3;
  const X: Vec3 = [S[0] + d * u[0], S[1] + d * u[1], S[2] + d * u[2]];
  const toSat: Vec3 = [-u[0], -u[1], -u[2]];
  const xl = Math.hypot(...X);
  const f: Vec3 = [toSat[0] - X[0] / xl, toSat[1] - X[1] / xl, toSat[2] - X[2] / xl];
  const fl = Math.hypot(...f);
  return { X, fwd: [f[0] / fl, f[1] / fl, f[2] / fl], up: [0, 0, 1], vel: st.vel };
}

/**
 * The body whose sphere of influence holds a home-frame point (the smallest one: a moon's within its
 * planet's, a planet's within the Sun's): r_SOI = a (m / M)^0.4 around its primary. The Sun otherwise.
 */
export function referenceBody(X: Vec3, t: number): string {
  let best = "sun",
    bestR = Infinity;
  for (const { id, P, soi } of spheresAt(t)) {
    const d = Math.hypot(X[0] - P[0], X[1] - P[1], X[2] - P[2]);
    if (d < soi && soi < bestR) (best = id), (bestR = soi);
  }
  return best;
}
// (the spheres of influence at an instant — each body's place and radius, the same for every point asked then: the flight's
// figures ask referenceBody dozens of times a frame, its scan of the bodies ~4 % of the page's thread in a low flight, T8c —,
// kept for the last instant and ephemeris; the same numbers, in the same order)
let soiPairs: { b: (typeof SOLAR_BODIES)[number]; p: (typeof SOLAR_BODIES)[number]; k: number }[] | null = null;
let soiT = Number.NaN;
let soiVersion = -1;
let soiList: { id: string; P: Vec3; soi: number }[] = [];
function spheresAt(t: number) {
  if (t === soiT && soiVersion === ephemerisVersion) return soiList;
  soiPairs ??= SOLAR_BODIES.filter((b) => b.parent).map((b) => {
    const p = SOLAR_BODIES.find((q) => q.id === b.parent)!;
    return { b, p, k: (b.mass / p.mass) ** 0.4 };
  });
  soiList = soiPairs.map(({ b, p, k }) => {
    const P = solarState(b.id, t).pos;
    const Q = solarState(p.id, t).pos;
    return { id: b.id, P, soi: Math.hypot(P[0] - Q[0], P[1] - Q[1], P[2] - Q[2]) * k };
  });
  soiT = t;
  soiVersion = ephemerisVersion;
  return soiList;
}

/** A body's sphere of influence around its primary: a (m / M)^0.4 (the Sun: everything). */
export function soiOf(id: string, t: number): number {
  const b = SOLAR_BODIES.find((q) => q.id === id);
  if (!b || !b.parent) return Infinity;
  const p = SOLAR_BODIES.find((q) => q.id === b.parent)!;
  const P = solarState(b.id, t).pos,
    Q = solarState(p.id, t).pos;
  return Math.hypot(P[0] - Q[0], P[1] - Q[1], P[2] - Q[2]) * (b.mass / p.mass) ** 0.4;
}

/**
 * The game's start (game:interstellar): a circular orbit 400 km above the Earth, over its day side
 * (60° from the point under the Sun), the nose prograde and the Earth below. Home frame, at time t.
 */
export function earthStart(t = 0, altKm = 400, moonPlane = false, fromSun = Math.PI / 3): { X: Vec3; fwd: Vec3; up: Vec3; vel: Vec3 } {
  const E = ourState("earth", t);
  const sun = ourState("sun", t).pos;
  const earth = SOLAR_BODIES.find((b) => b.id === "earth")!;
  // the orbit's plane: the ecliptic's, or the Moon's (a launch timed for the Moon: Artemis)
  let n: Vec3 = [0, 0, 1];
  if (moonPlane) {
    const M = ourState("moon", t);
    const r = [M.pos[0] - E.pos[0], M.pos[1] - E.pos[1], M.pos[2] - E.pos[2]] as Vec3;
    const v = [M.vel[0] - E.vel[0], M.vel[1] - E.vel[1], M.vel[2] - E.vel[2]] as Vec3;
    const h: Vec3 = [r[1] * v[2] - r[2] * v[1], r[2] * v[0] - r[0] * v[2], r[0] * v[1] - r[1] * v[0]];
    const hl = Math.hypot(...h);
    n = [h[0] / hl, h[1] / hl, h[2] / hl];
  }
  // (60° past the point under the Sun, in the plane)
  const s0: Vec3 = [sun[0] - E.pos[0], sun[1] - E.pos[1], sun[2] - E.pos[2]];
  const sd = s0[0] * n[0] + s0[1] * n[1] + s0[2] * n[2];
  const sp: Vec3 = [s0[0] - sd * n[0], s0[1] - sd * n[1], s0[2] - sd * n[2]];
  const sl = Math.hypot(...sp);
  const s: Vec3 = [sp[0] / sl, sp[1] / sl, sp[2] / sl];
  const e: Vec3 = [n[1] * s[2] - n[2] * s[1], n[2] * s[0] - n[0] * s[2], n[0] * s[1] - n[1] * s[0]];
  const c = Math.cos(fromSun),
    sn = Math.sin(fromSun);
  const u: Vec3 = [c * s[0] + sn * e[0], c * s[1] + sn * e[1], c * s[2] + sn * e[2]];
  const r = earth.radius + (altKm * 1e3) / M_METRES;
  const X: Vec3 = [E.pos[0] + r * u[0], E.pos[1] + r * u[1], E.pos[2] + r * u[2]];
  // prograde: counter-clockwise about the plane's normal
  const f: Vec3 = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  const vc = Math.sqrt(earth.mass / r);
  return { X, fwd: f, up: u, vel: [E.vel[0] + vc * f[0], E.vel[1] + vc * f[1], E.vel[2] + vc * f[2]] };
}

/**
 * The game's start on the ground (game:interstellar): the Kennedy Space Center pad by default
 * (28.57° N, 80.65° W), the ship resting on it, nose east, the Earth turning under it. Home frame, at t.
 */
export function earthGround(t = 0, lat = 28.573, lon = -80.649) {
  return bodyGround("earth", t, lat, lon);
}

/**
 * A view of one of our bodies (the scenes; the Earth by default): on its ground at a latitude, east
 * longitude [°] — the ship on its gear, level — or `altKm` above that place, on a circular orbit
 * eastwards; turned towards a body (the Moon, the Sun, the body itself, any of ours), then off it by
 * [yaw, pitch]° (yaw > 0: to the left) — or at a place of the body (`aim`). On the ground the nose points under the body, level; in orbit
 * at it (the look is then turned onto it and off it as the camera sees it: main.ts, aimAt).
 * Whatever the date: `phase` places an orbit at that angle from the point under the Sun (0: its full
 * face seen, 90: half lit — eastwards, the evening side), `sunEl` a place on the ground at the
 * latitude at[0] where the Sun stands that high [°] (the afternoon's side; below 0: dusk), `lookEl` one
 * where the looked-at body stands that high, rising in the east.
 */
export interface BodyView {
  body?: string;
  at?: [number, number];
  altKm?: number;
  phase?: number;
  sunEl?: number;
  look?: string;
  /** on the ground (no altKm): the place along the latitude at[0] where `look` stands that high [°] —
   *  east of the camera: rising (an Earthrise from the Moon's limb, whatever its orientation's model) */
  lookEl?: number;
  /** (no `look`) the nose at a place of the body instead: its latitude, east longitude [°] */
  aim?: [number, number];
  /** that place's height over the figure [m] (0 by default: the GIS viewer's framing aims at the relief — PLAN-GIS-VIEWER-AAA) */
  aimH?: number;
  /** on the ground, no `look` nor `aim`: the nose level towards this azimuth [° from the north, eastwards] —
   *  a fixed view (a tripod for a multiple exposure: PLAN-CIEL C8); `off` then raises it */
  heading?: number;
  /** on the ground, on the tripod: its eye that high over the ground [m] — a village's view over its roofs (a person's
   *  1.7 m by default) */
  standM?: number;
  off?: [number, number];
  /** in orbit: the ship's nose that far [°] below the body, its back towards it (the look turned onto
   *  the body passes over the cockpit: the hull out of the image) */
  tilt?: number;
  /** in orbit: westward, against the body's turn (Apollo's lunar orbits: from the far side over the eastern limb, the
   *  Earth rising ahead); eastward by default */
  retrograde?: boolean;
  /** Gargantua's worlds (main.ts), on the ground (no altKm): Gargantua that high above the horizon [°],
   *  that far round from the north [°] */
  holeEl?: number;
  holeAz?: number;
  /** Gargantua's worlds (main.ts): on an orbit about the world, where on it [°] and its tilt [°] */
  nu?: number;
  inc?: number;
}
/** (the Earth's scenes: a BodyView there) */
export type EarthView = BodyView;
export function bodyView(t: number, v: BodyView) {
  const unit = (a: Vec3): Vec3 => {
    const l = Math.hypot(...a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const id = v.body ?? "earth";
  const body = SOLAR_BODIES.find((b) => b.id === id)!;
  const B = ourState(id, t);
  const S = ourState("sun", t).pos;
  const sun = unit([S[0] - B.pos[0], S[1] - B.pos[1], S[2] - B.pos[2]]);
  const w = spinVector(body, t);
  const pole = Math.hypot(...w) > 0 ? unit(w) : ([0, 0, 1] as Vec3);
  // (the latitude, east longitude of a direction from the body's centre, at t)
  const latLonOf = (d: Vec3): [number, number] => {
    const q = unit(toBodyFixed(id, [B.pos[0] + d[0], B.pos[1] + d[1], B.pos[2] + d[2]], t));
    return [(Math.asin(Math.max(-1, Math.min(1, q[2]))) * 180) / Math.PI, (Math.atan2(q[1], q[0]) * 180) / Math.PI];
  };
  let [lat, lon] = v.at ?? [0, 0];
  if (v.altKm !== undefined && v.phase !== undefined) {
    const ph = (v.phase * Math.PI) / 180;
    const e = unit(cross(pole, sun));
    [lat, lon] = latLonOf([
      sun[0] * Math.cos(ph) + e[0] * Math.sin(ph),
      sun[1] * Math.cos(ph) + e[1] * Math.sin(ph),
      sun[2] * Math.cos(ph) + e[2] * Math.sin(ph),
    ]);
    if (v.at) lat += v.at[0];
  } else if (v.altKm === undefined && v.lookEl !== undefined && v.look) {
    // (the longitude, along the latitude, where the looked-at body stands at lookEl — in the east)
    const L = ourState(v.look, t).pos;
    let best = Infinity;
    for (let l = -180; l < 180; l += 0.25) {
      const X = fromBodyFixed(id, bodyFixedOf(id, lat, l, 0), t);
      const up = figureUp(id, X, t);
      const d = unit([L[0] - X[0], L[1] - X[1], L[2] - X[2]]);
      if (dot(unit(cross(pole, up)), d) < 0) continue;
      const el = (Math.asin(Math.max(-1, Math.min(1, dot(up, d)))) * 180) / Math.PI;
      if (Math.abs(el - v.lookEl) < best) [best, lon] = [Math.abs(el - v.lookEl), l];
    }
  } else if (v.altKm === undefined && v.sunEl !== undefined) {
    // (the longitude, along the latitude, where the Sun stands at sunEl — the afternoon's side)
    let best = Infinity;
    for (let l = -180; l < 180; l += 0.25) {
      const X = fromBodyFixed(id, bodyFixedOf(id, lat, l, 0), t);
      const up = figureUp(id, X, t);
      const east = unit(cross(pole, up));
      if (dot(east, sun) > 0) continue;
      const el = (Math.asin(Math.max(-1, Math.min(1, dot(up, sun)))) * 180) / Math.PI;
      if (Math.abs(el - v.sunEl) < best) [best, lon] = [Math.abs(el - v.sunEl), l];
    }
  }
  let X: Vec3, up: Vec3, east: Vec3, vel: Vec3, landed: { body: string; q: Vec3 } | undefined;
  if (v.altKm === undefined) {
    const g = bodyGround(id, t, lat, lon);
    ({ X, up, vel, landed } = g);
    east = g.fwd;
  } else {
    X = fromBodyFixed(id, bodyFixedOf(id, lat, lon, v.altKm * 1e3), t);
    const r: Vec3 = [X[0] - B.pos[0], X[1] - B.pos[1], X[2] - B.pos[2]];
    // (the Earth's vertical WGS84's — the geodetic normal, its heading and pitch the photograph's —, not the radius: 0.19° apart
    // at 45°)
    up = id === "earth" ? figureUp(id, X, t) : unit(r);
    east = unit(cross(pole, up));
    const vc = (v.retrograde ? -1 : 1) * Math.sqrt(body.mass / Math.hypot(...r));
    vel = [B.vel[0] + vc * east[0], B.vel[1] + vc * east[1], B.vel[2] + vc * east[2]];
  }
  // the body's direction (the Moon's from here: its parallax is a degree)
  const P = v.look ? ourState(v.look, t).pos : v.aim ? fromBodyFixed(id, bodyFixedOf(id, v.aim[0], v.aim[1], v.aimH ?? 0), t) : null;
  let dir = P ? unit([P[0] - X[0], P[1] - X[1], P[2] - X[2]]) : east;
  if (!P && v.heading !== undefined) {
    const n = unit(cross(up, east));
    const a = (v.heading * Math.PI) / 180;
    dir = unit([
      n[0] * Math.cos(a) + east[0] * Math.sin(a),
      n[1] * Math.cos(a) + east[1] * Math.sin(a),
      n[2] * Math.cos(a) + east[2] * Math.sin(a),
    ]);
  }
  if (landed) {
    const el = Math.asin(Math.max(-1, Math.min(1, dot(dir, up))));
    const h: Vec3 = [dir[0] - up[0] * Math.sin(el), dir[1] - up[1] * Math.sin(el), dir[2] - up[2] * Math.sin(el)];
    const fwd = Math.hypot(...h) > 1e-6 ? unit(h) : east;
    return { X, fwd, up, vel, landed };
  }
  // (the local up, or — looking straight down — the north)
  const u = dot(up, dir);
  const north = unit(cross(up, east));
  const ref = Math.abs(u) < 0.95 ? up : north;
  const k = dot(ref, dir);
  const shipUp = unit([ref[0] - dir[0] * k, ref[1] - dir[1] * k, ref[2] - dir[2] * k]);
  const [fwd, up2] = tiltAway(dir, shipUp, v.tilt ?? 0);
  return { X, fwd, up: up2, vel, landed };
}
export const earthView = bodyView;

/** A ship's nose and up turned from a direction d (up u ⟂ d) by a [°] about their normal: d then that far
 *  above its nose. */
export function tiltAway(d: Vec3, u: Vec3, a: number): [Vec3, Vec3] {
  const c = Math.cos((a * Math.PI) / 180),
    s = Math.sin((a * Math.PI) / 180);
  return [
    [d[0] * c - u[0] * s, d[1] * c - u[1] * s, d[2] * c - u[2] * s],
    [d[0] * s + u[0] * c, d[1] * s + u[1] * c, d[2] * s + u[2] * c],
  ];
}

/** On the ground of one of our solid bodies at a latitude, east longitude [°]: the ship on its gear, nose east. */
export function bodyGround(id: string, t: number, lat: number, lon: number) {
  const q = groundPointOf(id, lat, lon);
  const X = fromBodyFixed(id, q, t);
  const up = figureUp(id, X, t);
  const w = spinVector(SOLAR_BODIES.find((b) => b.id === id)!, t);
  let e: Vec3 = [w[1] * up[2] - w[2] * up[1], w[2] * up[0] - w[0] * up[2], w[0] * up[1] - w[1] * up[0]];
  if (Math.hypot(...e) < 1e-30) e = [0, -up[2], up[1]];
  const el = Math.hypot(...e);
  return { X, fwd: [e[0] / el, e[1] / el, e[2] / el] as Vec3, up, vel: groundVelocity(id, X, t), landed: { body: id, q } };
}

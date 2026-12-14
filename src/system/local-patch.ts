// The local patch: a planet or a star near the camera, drawn around a floating origin.
//
// Traced as a sphere among the geodesics, a body far smaller than its distance to the hole loses its
// shape to float32 near it (at Miller, 10 M out, a float32 place is good to ~10⁻⁶ M — 2 % of its
// radius, tens of pixels in low orbit). Within LOCAL_RANGE of its radii the camera sees it instead
// along straight rays from a floating origin: its centre relative to the camera, in the camera's
// rest frame, computed here in float64 and sent in units of its radius. Over a few hundred radii the
// hole's bending is negligible (Miller: < 10⁻⁴ rad at 300 R): rays are straight in the camera's rest
// frame, and the body is where the camera sees it — its retarded place, with the aberration of their
// relative motion (a co-moving ship: at its true place). The same body is then left out of the traced
// spheres (where = 3). Near a surface at ordinary speeds, geometry instead uses the instantaneous
// physical body frame shared by collisions and native meshes; only the far optical view is retarded.

import { blToCartesian } from "../camera";
import type { CameraFrame } from "../camera";
import { coordToZamo, type Vec3 } from "../physics";
import { sideToRep, sphericalFrame } from "../wormhole";
import { BODY_PLANET, type GpuBody } from "./scene-bodies";
import { dot, cross, sub, scale } from "../math/vec3";
import { planetFrame, toLocal, type PlanetFrame } from "../landing";
import { cartToGeodetic } from "./ellipsoid";

/** Within this many of its radii a body is drawn in the local patch. */
export const LOCAL_RANGE = 300;
/**
 * …and while the hole bends the straight way to it by less than this [rad]: a large body (the
 * companion star, 2.5 M) is within 300 radii from far off — seen past the hole, or behind it, where
 * the traced rays fall in, a straight ray would still show it in the shadow.
 */
export const LOCAL_BEND = 1e-3;

/**
 * The hole's bending of a straight ray from A to B (flat map, the hole at the origin, weak field):
 * ∫ 2M b / (b² + s²)^{3/2} ds over the segment — 2M/b (sin α_B − sin α_A), at most 4M/b.
 */
export function holeBending(A: Vec3, B: Vec3): number {
  const d: Vec3 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
  const L = Math.hypot(...d);
  if (L < 1e-12) return 0;
  const u: Vec3 = [d[0] / L, d[1] / L, d[2] / L];
  const sA = dot(A, u),
    sB = sA + L;
  const b = Math.hypot(A[0] - sA * u[0], A[1] - sA * u[1], A[2] - sA * u[2]);
  if (sA < 0 && sB > 0) return b < 1e-12 ? Infinity : (2 / b) * (sB / Math.hypot(b, sB) - sA / Math.hypot(b, sA));
  // (on one side of the closest point — a radial way: b → 0 — as 1 − s/√(b² + s²) = b²/(h (h + s)),
  // without the cancellation)
  const c = (s: number) => {
    const h = Math.hypot(b, s);
    return 1 / (h * (h + Math.abs(s)));
  };
  return 2 * b * Math.abs(c(sA) - c(sB));
}

export interface LocalPatch {
  /** index in the GPU body list */
  index: number;
  /** centre, camera rest frame (components along the ZAMO axes r̂, θ̂, φ̂), in units of its radius */
  centre: Vec3;
  /** the body's own axes (x away from its primary, y along its orbit, z north — its tidally locked
   *  ground is fixed in them) seen in the camera rest frame */
  axes: [Vec3, Vec3, Vec3];
  /** where its light comes from (the hole — its disk — or its host star), in the camera's rest frame
   *  (the light's direction aberrated by the camera's motion) */
  light: Vec3;
  radius: number;
  distance: number;
}

/** Camera's geodetic place and normal, from physical patch coordinates in units of its radius. */
export function patchGeodetic(p: Pick<LocalPatch, "centre" | "axes">, flattening: number) {
  const body = p.axes.map((a) => -dot(p.centre, a)) as Vec3;
  const g = cartToGeodetic(1, flattening, body);
  const c = Math.cos(g.lat);
  const normal: Vec3 = [c * Math.cos(g.lon), c * Math.sin(g.lon), Math.sin(g.lat)];
  const up = [0, 1, 2].map((i) => normal[0] * p.axes[0][i]! + normal[1] * p.axes[1][i]! + normal[2] * p.axes[2][i]!) as Vec3;
  return { ...g, body, normal, up };
}

const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Absolute place of a GPU body now (a planet's offset from its star added). */
export function bodyPlace(list: GpuBody[], k: number): Vec3 {
  const b = list[k]!;
  if (b.parent < 0) return b.pos;
  const p = list[b.parent]!.pos;
  return [p[0] + b.pos[0], p[1] + b.pos[1], p[2] + b.pos[2]];
}

/** A displacement of the black-hole frame's flat map at the camera, as proper lengths along the ZAMO axes. */
export function mapToZamo(v: Vec3, cam: CameraFrame): Vec3 {
  const X = blToCartesian(cam.r, cam.theta, cam.phi);
  const f = sphericalFrame(X);
  const z = cam.zamo;
  const st = Math.max(Math.sin(cam.theta), 1e-9);
  return [dot(v, f.er) * z.sqrtSigOverDel, (dot(v, f.et) * z.sqrtSig) / cam.r, (dot(v, f.ep) * z.varpi) / (cam.r * st)];
}

/** The same, then as the camera's rest frame sees a displacement at rest there (a direction). */
export function mapToRest(v: Vec3, cam: CameraFrame): Vec3 {
  const x = mapToZamo(v, cam);
  const b = cam.beta;
  const b2 = dot(b, b);
  if (b2 < 1e-16) return x;
  const g = 1 / Math.sqrt(1 - b2);
  const n = unit(b);
  const k = (g - 1) * dot(x, n);
  return [x[0] + k * n[0], x[1] + k * n[1], x[2] + k * n[2]];
}

/** Orthonormal proper body axes in the observer's rest frame, shared by terrain and native meshes. */
export function properBodyAxes(F: PlanetFrame, cam: CameraFrame): [Vec3, Vec3, Vec3] {
  const er = unit([F.C[0] - F.H[0], F.C[1] - F.H[1], 0]);
  const x = unit(mapToRest(er, cam));
  const y0 = mapToRest([-er[1], er[0], 0], cam);
  const y = unit(sub(y0, scale(x, dot(x, y0))));
  const z = cross(x, y);
  return [x, y, z];
}

/**
 * Where the camera sees a body now, in its rest frame: the event "body at x, ZAMO time 0" (x: ZAMO
 * proper offset, v: its ZAMO velocity) seen from the camera moving at β — Lorentz transformed (its
 * time there is −γ β·x), carried to the camera's time 0 with the body's velocity in the camera frame
 * (relativistic velocity composition), then back along its motion by the light's travel time τ,
 * |x₀ − u τ| = τ (the retarded place: a body sweeping past is seen where it was).
 */
export function seenFrom(x: Vec3, v: Vec3, beta: Vec3): Vec3 {
  const b2 = dot(beta, beta);
  let xr = x,
    u = v,
    t = 0;
  if (b2 > 1e-16) {
    const g = 1 / Math.sqrt(1 - b2);
    const n = unit(beta);
    const xn = dot(x, n);
    xr = [x[0] + (g - 1) * xn * n[0], x[1] + (g - 1) * xn * n[1], x[2] + (g - 1) * xn * n[2]];
    t = -g * dot(beta, x);
    const bv = dot(beta, v);
    const vn = dot(v, n);
    const bl = Math.sqrt(b2);
    const k = 1 / (1 - bv);
    // parallel part (vn − |β|)/(1 − β·v), perpendicular part v⊥/(γ (1 − β·v))
    u = [0, 1, 2].map((i) => ((vn - bl) * n[i]! + (v[i]! - vn * n[i]!) / g) * k) as Vec3;
  }
  const x0: Vec3 = [xr[0] - u[0] * t, xr[1] - u[1] * t, xr[2] - u[2] * t];
  const u2 = Math.min(dot(u, u), 0.999999);
  const xu = dot(x0, u);
  // (|x₀ − u τ|² = τ²: (1 − u²) τ² + 2 (x₀·u) τ − |x₀|² = 0, the positive root)
  const tau = (-xu + Math.sqrt(xu * xu + (1 - u2) * dot(x0, x0))) / (1 - u2);
  return [x0[0] - u[0] * tau, x0[1] - u[1] * tau, x0[2] - u[2] * tau];
}

/** Where a source seen in direction l by the ZAMO is seen from a camera moving at β (aberration). */
export function aberrate(l: Vec3, beta: Vec3): Vec3 {
  const b2 = dot(beta, beta);
  if (b2 < 1e-16) return l;
  const g = 1 / Math.sqrt(1 - b2);
  const n = unit(beta);
  // the photon runs along k = −l: k' = [k + ((γ − 1)(k·n̂) − γ|β|) n̂] / (γ (1 − β·k))
  const k: Vec3 = [-l[0], -l[1], -l[2]];
  const c = (g - 1) * dot(k, n) - g * Math.sqrt(b2);
  const kp: Vec3 = [k[0] + c * n[0], k[1] + c * n[1], k[2] + c * n[2]];
  return unit([-kp[0], -kp[1], -kp[2]]);
}

/** Axes of a ringed planet: z its pole, x in the frame's xy plane (the tracer's poleAxes). */
export function poleAxes(N: Vec3): [Vec3, Vec3, Vec3] {
  let ex: Vec3 = [N[1], -N[0], 0];
  if (Math.hypot(...ex) < 1e-4) ex = [1, 0, 0];
  ex = unit(ex);
  const ey: Vec3 = [N[1] * ex[2] - N[2] * ex[1], N[2] * ex[0] - N[0] * ex[2], N[0] * ex[1] - N[1] * ex[0]];
  return [ex, ey, N];
}

/**
 * Our universe (the camera beyond our end of the wormhole, ℓ < 0): its bodies are fixed in the home
 * frame, the camera at r(ℓ) along its mirrored direction; rep vectors at the camera are home vectors
 * with the radial flip, their radial part in proper length (dℓ = dr / |dr/dℓ|). Static bodies: seen
 * at their place, Lorentz transformed and retarded for a moving camera.
 */
export function ourPatch(
  cam: CameraFrame,
  list: GpuBody[],
  dRdL: number,
  velocity: (k: number) => Vec3 = () => [0, 0, 0],
): LocalPatch | null {
  const n = cam.n;
  const X: Vec3 = [cam.r * n[0], -cam.r * n[1], cam.r * n[2]];
  const nh: Vec3 = [n[0], -n[1], n[2]]; // the radial direction, home frame
  // (the radial part in proper length — as the traced rays have it — far from the body; near it, the
  // home frame's flat lengths the ship flies and lands in: the two blended from 110 down to 10 radii)
  let blend = 1;
  const toRep = (v: Vec3): Vec3 => {
    const k = dot(v, nh) * (1 / Math.max(Math.abs(dRdL), 1e-3) - 1) * blend;
    return sideToRep(-1, n, [v[0] + k * nh[0], v[1] + k * nh[1], v[2] + k * nh[2]]);
  };
  const lorentz = (x: Vec3): Vec3 => {
    const b = cam.beta;
    const b2 = dot(b, b);
    if (b2 < 1e-16) return x;
    const g = 1 / Math.sqrt(1 - b2);
    const nb = unit(b);
    const k = (g - 1) * dot(x, nb);
    return [x[0] + k * nb[0], x[1] + k * nb[1], x[2] + k * nb[2]];
  };
  let best: LocalPatch | null = null;
  list.forEach((b, k) => {
    if (b.where !== 2 && b.where !== 4) return;
    const C = b.pos;
    const d = Math.hypot(C[0] - X[0], C[1] - X[1], C[2] - X[2]);
    if (d > LOCAL_RANGE * b.radius || (best && d / b.radius >= best.distance / best.radius)) return;
    blend = Math.min(Math.max((d / b.radius - 10) / 100, 0), 1);
    // Surface geometry is simulated in the instantaneous body-fixed frame. Retarding the
    // centre by R/c but leaving the rotating surface at the current spin translates the
    // entire ground by omega*R^2/c (~10 m on Earth), including trees/buildings. At ordinary
    // near-surface speeds use the same physical frame as contacts and native meshes.
    // Distant views and relativistic observers retain the optical/retarded patch.
    const physicalGround = b.kind === BODY_PLANET && d <= 1.02 * b.radius && dot(cam.beta, cam.beta) < 1e-6;
    const displacement = toRep([C[0] - X[0], C[1] - X[1], C[2] - X[2]]);
    const rel = physicalGround ? displacement : seenFrom(displacement, toRep(velocity(k)), cam.beta);
    const host = b.light >= 0 ? list[b.light]!.pos : ([C[0] + 1, C[1], C[2]] as Vec3);
    // (its own axes: its pole, turned by its rotation — the tracer's spunAxes)
    const pa = poleAxes(b.pole ?? [0, 0, 1]);
    const cw = Math.cos(b.spin ?? 0),
      sw = Math.sin(b.spin ?? 0);
    const ax: [Vec3, Vec3, Vec3] = [
      [cw * pa[0][0] + sw * pa[1][0], cw * pa[0][1] + sw * pa[1][1], cw * pa[0][2] + sw * pa[1][2]],
      [-sw * pa[0][0] + cw * pa[1][0], -sw * pa[0][1] + cw * pa[1][1], -sw * pa[0][2] + cw * pa[1][2]],
      pa[2],
    ];
    best = {
      index: k,
      centre: [rel[0] / b.radius, rel[1] / b.radius, rel[2] / b.radius],
      axes: ax.map((a) => unit(physicalGround ? toRep(a) : lorentz(toRep(a)))) as [Vec3, Vec3, Vec3],
      light: aberrate(unit(toRep([host[0] - C[0], host[1] - C[1], host[2] - C[2]])), cam.beta),
      radius: b.radius,
      distance: d,
    };
  });
  return best;
}

/**
 * The body to draw in the local patch, if the camera is near one (the nearest in its radii).
 * dRdL: our side, dr/dℓ of the wormhole's radius at the camera.
 */
export function localPatch(
  cam: CameraFrame,
  list: GpuBody[],
  velocity: (k: number) => Vec3,
  dRdL = 1,
  ground?: { time: number; spin: number; massSolar: number; camBody?: { body: string; qM: Vec3 } },
): LocalPatch | null {
  if (cam.region === "throat" && cam.ell < 0) return ourPatch(cam, list, dRdL, velocity);
  if (cam.region !== "hole") return null;
  const X = blToCartesian(cam.r, cam.theta, cam.phi);
  let best: LocalPatch | null = null;
  list.forEach((b, k) => {
    if (b.where === 2 || b.where === 4) return; // (our universe: through the wormhole only)
    const C = bodyPlace(list, k);
    const d = Math.hypot(C[0] - X[0], C[1] - X[1], C[2] - X[2]);
    if (d > LOCAL_RANGE * b.radius || (best && d / b.radius >= best.distance / best.radius)) return;
    if (holeBending(X, C) > LOCAL_BEND) return;
    // (its velocity, a coordinate velocity of the map, as the ZAMO here measures it)
    const V = velocity(k);
    const f = sphericalFrame(X);
    const vz = coordToZamo([dot(V, f.er), dot(V, f.et), dot(V, f.ep)], cam.r, cam.theta, cam.zamo);
    const rel = seenFrom(mapToZamo([C[0] - X[0], C[1] - X[1], C[2] - X[2]], cam), vz, cam.beta);
    const host = b.light >= 0 ? bodyPlace(list, b.light) : ([0, 0, 0] as Vec3);
    // (its primary: the hole, or its parent star)
    const prim = b.parent >= 0 ? bodyPlace(list, b.parent) : ([0, 0, 0] as Vec3);
    const er = unit([C[0] - prim[0], C[1] - prim[1], 0]);
    const ep: Vec3 = [-er[1], er[0], 0];
    best = {
      index: k,
      centre: [rel[0] / b.radius, rel[1] / b.radius, rel[2] / b.radius],
      axes: [unit(mapToRest(er, cam)), unit(mapToRest(ep, cam)), unit(mapToRest([0, 0, 1], cam))],
      light: aberrate(unit(mapToZamo([host[0] - C[0], host[1] - C[1], host[2] - C[2]], cam)), cam.beta),
      radius: b.radius,
      distance: d,
    };
    if (ground && b.kind === BODY_PLANET && d < 1.05 * b.radius) {
      const F = planetFrame(b.id, ground.time, ground.spin, ground.massSolar);
      const exact = ground.camBody?.body === b.id ? ground.camBody.qM : null;
      const xi: Vec3 = exact ? [exact[0] / F.mPerM, exact[1] / F.mPerM, exact[2] / F.mPerM] : toLocal(F, X, [0, 0, 0]).xi;
      if (Math.hypot(...xi) < 1.02 * F.R) {
        const axes = properBodyAxes(F, cam);
        best.axes = axes;
        best.centre = [0, 1, 2].map((i) => -axes.reduce((sum, a, j) => sum + (a[i]! * xi[j]!) / F.R, 0)) as Vec3;
      }
    }
  });
  return best;
}

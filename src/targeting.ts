// Bodies the camera can orbit or aim at (the black hole, the companion star, the wormhole's mouth),
// and what the camera sees of them through the curved spacetime:
//  - pick(): the body met first by the backward ray of a pixel (horizon or disk → the hole, star,
//    gluing sphere → the wormhole), so clicking a lensed image — even a secondary one — selects it;
//  - apparentDirection(): the viewing direction of a body's centre, found by shooting rays and
//    correcting them (Gauss–Newton) until one passes through it: light bending, the star's
//    light-travel delay (it is seen where it was) and the camera's aberration are all included.
// A CPU mirror of the shader's ray tracing (same equations and emission-time convention).

import type { CameraFrame } from "./camera";
import { t } from "./i18n";
import { blToCartesian } from "./camera";
import { horizon, isco, rk4, stepSize, zamo, type State, type Vec3 } from "./physics";
import { OUR_TARGETS, SYSTEM_BODIES, type OurBody, type Settings, type SystemBody, type Target } from "./settings";
import { homeOf, homeToRep, ourState } from "./system/our-side";
import { M_METRES, seenFrom, solarBody, SOLAR_BODIES } from "./system/solar";
import { issTrack } from "./system/iss";
import { isProbe, PROBES, probesShown } from "./system/probes";
import { isLagrangeId, lagrangeIdsFor, lagrangeName, lagrangeState } from "./system/lagrange";
import { fleet } from "./fleet";
import { vesselHulls } from "./system/collide";
import { isSpacecraft, VESSEL_IDS, VESSELS, type VesselId } from "./vessels";
import { GARGANTUA_SYSTEM, body as sysBody } from "./system/bodies";
import { bodyTrack } from "./system/ephemeris";
import { cameraRay, zamoToCamera } from "./shadow";
import { fromMouth, mouth, repToHole, sphericalFrame, toMouth, traceDneg } from "./wormhole";
import { DEG } from "./units";
import { drawnRefractivity, refractDirection } from "./system/refraction";
import { figureUp } from "./system/our-surface";
import { cross, dot, lin, normalize as norm, sub } from "./math/vec3";

export type Body = Target;

/** Another player's craft as a target (docs/PLAN-RESEAU.md R6): "net:<slot>" — a Body at run time, outside the type's
 *  list (its names table would turn optional everywhere) */
/** another player's craft's half-size, for framing and picking [m] */
export const NET_TARGET_RADIUS_M = 12;
export const netTargetId = (slot: number) => `net:${slot}` as unknown as Body;
export const isNetTarget = (b: Body | string) => typeof b === "string" && b.startsWith("net:");
/**
 * The other players' craft as targets, filled by the room (ui/netsession.ts): those there now, where each is at a
 * scene time t [M] (home frame: place [M], velocity [c] — a coasting one along its orbit, past or ahead), its name.
 */
export const netTargets: {
  list: () => Body[];
  state: (id: Body, t: number) => { pos: Vec3; vel: Vec3 } | null;
  name: (id: Body) => string;
  /** his colour as the map writes it ("r, g, b") */
  colour: (id: Body) => string;
} = { list: () => [], state: () => null, name: (id) => id, colour: () => "255, 255, 255" };

/** Anything else that flies or sails, as a target (docs/PLAN-CAMERA-AAA.md CAM8): "trf:<icao>" an airliner of the
 *  traffic, "ais:<mmsi>" a ship at sea, "wing:<k>" a wingman, "ejc:me" the pilot ejected (W5), "cbt:<id>" a fight's aircraft and "msl:<id>" its missile in flight (W6's films) — a Body at run time, as another player's craft is */
export const isSubject = (b: Body | string) => typeof b === "string" && /^(trf|ais|wing|ejc|cbt|msl|drn):/.test(b);
/** Any craft one can follow with the camera: the fleet's, the station, JWST, another player's, the traffic's, a ship */
export const isCraftLike = (b: Body | string) => isCraft(b as Body) || b === "iss" || isProbe(b) || isNetTarget(b) || isSubject(b);
/**
 * Whether the camera's target is worth a name on screen: flying a craft that never leaves the Earth — an aeroplane, a helicopter, a
 * drone —, a planet is not where it goes (« Saturne » stood beside the view's name over Chamonix, « LUNE · 0.00 M » over Paris, 29 Dec
 * 2026) — nor a probe a million kilometres off. Shown still when the view is locked on it, and for another craft.
 */
export const targetShown = (s: { ship: boolean; vessel: VesselId; lookAt: boolean; target: Body | string }) =>
  !s.ship || isSpacecraft(s.vessel) || s.lookAt || (isCraftLike(s.target) && !isProbe(s.target));

/** A Lagrange libration point target ("lag:<secondary>:<1..5>") */
export const isLagrangeTarget = (b: Body | string) => isLagrangeId(b);
/**
 * Those craft, filled by main.ts from the traffic, the sea, the wingmen: those near now, where each is at a scene time
 * t [M] (home frame: place [M], velocity [c], axes — left, up, nose —, its half-size [M]), its name.
 */
export const craftSubjects: {
  list: () => Body[];
  state: (
    id: Body,
    t: number,
  ) => {
    pos: Vec3;
    vel: Vec3;
    ax: [Vec3, Vec3, Vec3];
    radius: number;
    length: number;
    /** the length the views about it frame it as at least [m] (default 5) — a small drone (PLAN-DRONE-AAA D2) */
    minLength?: number;
    /** its own camera — a drone's gimbal (D2) —: its axes (left, up, nose — home), its vertical field [°] for its picture's shape */
    eye?: { ax: [Vec3, Vec3, Vec3]; vfov: number; aspect: number };
  } | null;
  name: (id: Body) => string;
} = { list: () => [], state: () => null, name: (id) => String(id) };

/** The bodies' names, in the interface's language (the language is fixed at load); a player's, his name. */
const NAMES: Record<string, string> = Object.fromEntries(
  Object.entries({
    hole: "Gargantua",
    star: "Star",
    wormhole: "Wormhole",
    barycentre: "Centre of mass",
    miller: "Miller",
    mann: "Mann",
    k2: "Edmunds' star",
    edmunds: "Edmunds",
    iss: "ISS",
    jwst: "JWST",
    soho: "SOHO",
    ...(Object.fromEntries(SOLAR_BODIES.map((b) => [b.id, b.name])) as Record<OurBody, string>),
  }).map(([k, v]) => [k, t(v)]),
);
export const BODY_NAMES = new Proxy(NAMES, {
  get: (o, k: string) =>
    // (a craft of the fleet: its own name — the F-35's version flown, B or C; « shuttle », its id, on the view until 29 Dec 2026)
    (VESSEL_IDS as string[]).includes(k)
      ? t(VESSELS[k as VesselId].name)
      : typeof k === "string" && k.startsWith("net:")
        ? netTargets.name(k as Body)
        : isSubject(k)
          ? craftSubjects.name(k as Body)
          : isLagrangeId(k)
            ? lagrangeName(k)
            : o[k],
}) as Record<Body, string>;

const isSystem = (b: Body): b is SystemBody => (SYSTEM_BODIES as string[]).includes(b);
/** A body of our universe (the solar system, beyond our end of the wormhole) */
export const isOurBody = (b: Body): b is OurBody => (OUR_TARGETS as string[]).includes(b);
/** One of the fleet's craft (fleet.ts) */
export const isCraft = (b: Body): b is VesselId => (VESSEL_IDS as string[]).includes(b);
/** A target of our universe: a body of the solar system, the space station, JWST, a Lagrange point, a craft of the fleet */
export const isOurs = (b: Body) =>
  isOurBody(b) || b === "iss" || isProbe(b) || isLagrangeTarget(b) || isCraft(b) || isNetTarget(b) || isSubject(b);
/** A craft's half-size, for framing and picking [m] (its hull's sphere; before its mesh loads, a guess) */
export const craftRadius = (b: VesselId) =>
  vesselHulls[b].radius || { ranger: 10, lander: 16, endurance: 40, shuttle: 22, f35: 9, a320: 25, h145: 8, ec130: 7.5, drone: 0.25 }[b];
/** The craft that can be targeted: the fleet's, but the one flown (and those docked to it) */
export function targetCrafts(s: Settings): Body[] {
  const mine = s.ship ? fleet.assembly(fleet.active) : [];
  return (VESSEL_IDS as Body[]).filter((v) => !mine.includes(v as never) && !(s.ship && v === fleet.active));
}
/** The space station's half-span, for framing and picking [m] */
export const ISS_RADIUS_M = 55;
/** In the black hole's frame, a body of our universe is reached through the mouth: the mouth stands for it */
const holeProxy = (b: Body): Body => (isOurs(b) ? "wormhole" : b);
/** A body of the scene's registered system (null: not one, or no system in the scene). */
function systemBody(s: Settings, b: Body) {
  return s.system === "gargantua" && isSystem(b) ? sysBody(GARGANTUA_SYSTEM, b) : null;
}

/** Velocity of a body's centre (coordinate velocity in the hole's frame). */
export function bodyVelocity(s: Settings, b0: Body, t: number): Vec3 {
  const b = holeProxy(b0);
  if (b === "star") return starVelocity(s, t);
  if (b === "barycentre") return barycentreVelocity(s, t);
  if (b === "wormhole") return s.wormhole ? mouth(s, t).V : [0, 0, 0];
  if (systemBody(s, b)) return bodyTrack(GARGANTUA_SYSTEM, b).vel(t);
  return [0, 0, 0];
}

/** Mass (GM, in M) of a body's own field felt by a ship (0: none; the mouth's does not attract). */
export function bodyMass(s: Settings, b: Body) {
  if (b === "star") return s.sun ? s.sunMass : 0;
  if (isOurs(b)) return 0;
  return systemBody(s, b)?.mass ?? 0;
}

/**
 * Hill radius of a body with a mass [M]: around its host star for a planet on a Keplerian orbit
 * (Edmunds around K2), around Gargantua otherwise (at its distance now).
 */
export function bodyHill(s: Settings, b: Body, t = 0) {
  const m = bodyMass(s, b);
  if (!(m > 0)) return 0;
  const sb = systemBody(s, b);
  if (sb && sb.orbit.type === "kepler" && sb.parent && sb.parent !== "gargantua") {
    const host = sysBody(GARGANTUA_SYSTEM, sb.parent);
    return sb.orbit.a * Math.cbrt(m / (3 * host.mass));
  }
  return Math.hypot(...bodyCentre(s, b, t)) * Math.cbrt(m / 3);
}

// ------------------------------------------------------------------------------------ the star
/** Orbital radius of the star, as the shader clamps it. */
export function starOrbitRadius(s: Pick<Settings, "sunOrbit" | "sunRadius" | "spin">) {
  return Math.max(s.sunOrbit, horizon(s.spin) + s.sunRadius + 1);
}
/**
 * Angular velocity of the star's orbit relative to Gargantua: prograde Keplerian, dφ/dt = 1/(r^1.5 + a)
 * for a test mass; a massive star and the hole orbit each other, Ω² = (M + m)/r³ (Newton, with the
 * Kerr correction kept): Ω = 1/(r^1.5/√(1 + m) + a).
 */
export function starOmega(s: Pick<Settings, "sunOrbit" | "sunRadius" | "spin"> & Partial<Pick<Settings, "sun" | "sunMass">>) {
  const m = s.sun === false ? 0 : Math.max(s.sunMass ?? 0, 0);
  return 1 / (starOrbitRadius(s) ** 1.5 / Math.sqrt(1 + m) + s.spin);
}

/** Mass fraction q = m/(M + m): Gargantua's share of the separation (0: it does not move). */
export function baryFraction(s: Settings) {
  return s.sun && s.sunMass > 0 ? s.sunMass / (1 + s.sunMass) : 0;
}

/** The centre of mass in Gargantua's frame (Gargantua is at −this in the centre-of-mass frame). */
export function barycentre(s: Settings, t: number): Vec3 {
  return lin(starCentre(s, t), baryFraction(s), [0, 0, 0], 0);
}

/** Velocity of the centre of mass relative to Gargantua (= −Gargantua's velocity in its frame). */
export function barycentreVelocity(s: Settings, t: number): Vec3 {
  return lin(starVelocity(s, t), baryFraction(s), [0, 0, 0], 0);
}

/** Acceleration of Gargantua's frame (it falls towards the star): a = m x★/D³. */
export function holeAcceleration(s: Settings, t: number): Vec3 {
  if (!baryFraction(s)) return [0, 0, 0];
  const c = starCentre(s, t);
  const D = Math.hypot(...c);
  return lin(c, s.sunMass / D ** 3, c, 0);
}
/** Orbital phase of the star at coordinate time t [rad]. */
export function starPhase(s: Settings, t: number) {
  return s.sunPhase * DEG + t * starOmega(s);
}
/** Centre of the star at coordinate time t (Cartesian map of Boyer–Lindquist, like the shader). */
export function starCentre(s: Settings, t: number): Vec3 {
  const rs = starOrbitRadius(s);
  const ph = starPhase(s, t);
  return [rs * Math.cos(ph), rs * Math.sin(ph), 0];
}

/** Velocity of the star's centre (coordinate time, Cartesian map). */
export function starVelocity(s: Settings, t: number): Vec3 {
  const c = starCentre(s, t);
  const om = starOmega(s);
  return [-om * c[1], om * c[0], 0];
}

/**
 * Weak field of the moving star, h_μν = −2Φ (η_μν + 2 u_μ u_ν), Φ = −m/d_rest (as the shader).
 * Returns ∇δH (Cartesian) for δH = Φ (2γ²(E − v·p)² − μ²)·… : `fac` is 2γ²(E − v·p)² − μ² (photon:
 * 2γ²(1 − v·p̂)²; slow massive body: ≈ 1), times ∇Φ in the rest-frame metric.
 */
export function starGradPhi(s: Settings, X: Vec3, t: number) {
  const c = starCentre(s, t);
  const v = starVelocity(s, t);
  const g2 = 1 / (1 - dot(v, v));
  const dv = sub(X, c);
  const dvv = dot(dv, v);
  const d2 = Math.max(dot(dv, dv) + g2 * dvv * dvv, s.sunRadius * s.sunRadius);
  // ∇Φ = m (dv + γ²(dv·v) v) / d³ (Φ = −m/d_rest)
  return { grad: lin(lin(dv, 1, v, g2 * dvv), s.sunMass / (d2 * Math.sqrt(d2)), dv, 0), v, g2, d: Math.sqrt(d2) };
}

/**
 * ∂δH/∂(r, θ, φ) of a photon (p_t = −1) in the star's field: δH = 2Φ γ² (1 − v·p̂)², so the
 * deflection is 4m/b × (1 − v∥) (Pyne & Birkinshaw 1993). `back`: unit backward ray direction.
 */
export function starForce(s: Settings, r: number, th: number, ph: number, t: number, back: Vec3, indirect = true): Vec3 {
  const st = Math.sin(th),
    ct = Math.cos(th),
    sp = Math.sin(ph),
    cp = Math.cos(ph);
  const er: Vec3 = [st * cp, st * sp, ct];
  const f = starGradPhi(s, lin(er, r, er, 0), t);
  const k = 1 + dot(f.v, back);
  // plus the uniform "indirect" field of the hole's falling frame (δH = a·x for light)
  const g = lin(f.grad, 2 * f.g2 * k * k, holeAcceleration(s, t), indirect ? 1 : 0);
  return [dot(g, er), r * dot(g, [ct * cp, ct * sp, -st]), r * st * dot(g, [-sp, cp, 0])];
}

/** Centre of a body at time t (the hole: the origin). */
export function bodyCentre(s: Settings, body0: Body, t: number): Vec3 {
  const body = holeProxy(body0);
  if (body === "star") return starCentre(s, t);
  if (body === "barycentre") return barycentre(s, t);
  if (body === "wormhole") return mouth(s, t).C;
  if (systemBody(s, body)) return bodyTrack(GARGANTUA_SYSTEM, body as SystemBody).pos(t);
  return [0, 0, 0];
}

/** Size used to frame a body: horizon, photosphere, throat. */
export function bodyRadius(s: Settings, body: Body) {
  if (body === "star") return s.sunRadius;
  if (body === "barycentre") return 1;
  if (body === "wormhole") return mouth(s).w.rho;
  if (isOurBody(body)) return solarBody(body)!.radius;
  if (body === "iss") return ISS_RADIUS_M / M_METRES;
  if (isProbe(body)) return PROBES[body].radiusM / M_METRES;
  if (isLagrangeTarget(body)) return 25_000e3 / M_METRES;
  if (isCraft(body)) return craftRadius(body) / M_METRES;
  // (another player's craft: a craft's size — not the hole's horizon, the fallback below)
  if (isNetTarget(body)) return NET_TARGET_RADIUS_M / M_METRES;
  if (isSubject(body)) return craftSubjects.state(body, 0)?.radius ?? NET_TARGET_RADIUS_M / M_METRES;
  const sb = systemBody(s, body);
  if (sb) return sb.radius;
  return horizon(s.spin);
}

/** Angular radius of a body seen from distance d (the hole: its shadow, ≈ 3√3 M far away). */
export function angularRadius(s: Settings, body: Body, d: number) {
  const R =
    body === "hole"
      ? 3 * Math.sqrt(3)
      : body === "wormhole"
        ? 1.6 * mouth(s).w.rho
        : body === "barycentre"
          ? 0.5
          : body === "star"
            ? s.sunRadius
            : bodyRadius(s, body);
  return Math.asin(Math.min(1, R / Math.max(d, 1e-6)));
}

/**
 * Bodies that can be targeted: those of the camera's universe first, then, with a system scene,
 * those beyond the wormhole (reached through it: the mouth stands for them until the ship is there).
 */
export function availableBodies(s: Settings, cam: CameraFrame): Body[] {
  const lagList: Body[] = [
    ...(lagrangeIdsFor("earth") as unknown as Body[]),
    ...(lagrangeIdsFor("moon") as unknown as Body[]),
    ...(isLagrangeTarget(s.target) && !String(s.target).startsWith("lag:earth:") && !String(s.target).startsWith("lag:moon:")
      ? [s.target]
      : []),
  ];
  const ours: Body[] =
    s.system === "gargantua" && s.wormhole
      ? [
          ...OUR_TARGETS,
          ...(s.iss ? (["iss"] as Body[]) : []),
          ...(probesShown(s) as Body[]),
          ...lagList,
          ...targetCrafts(s),
          ...netTargets.list(),
          ...craftSubjects.list(),
        ]
      : [];
  if (onOurSide(s, cam)) return ["wormhole", ...ours, ...(s.system === "gargantua" ? (["hole", ...SYSTEM_BODIES] as Body[]) : [])];
  const list: Body[] = ["hole"];
  if (s.sun) list.push("star");
  if (baryFraction(s) > 0) list.push("barycentre");
  if (s.wormhole) list.push("wormhole");
  if (s.system === "gargantua") list.push(...SYSTEM_BODIES);
  return [...list, ...ours];
}

/** The camera is in our universe, beyond our end of the wormhole. */
export const onOurSide = (s: Settings, cam: CameraFrame) => s.wormhole && cam.region === "throat" && cam.ell < 0;

/**
 * A target seen from our universe, home frame (our mouth at the origin): the solar system's bodies
 * where they are; the mouth — and everything beyond it — at the origin.
 */
export function ourTarget(s: Settings, b: Body, t: number): { pos: Vec3; vel: Vec3; radius: number; mass: number } {
  if (isOurBody(b)) {
    const st = ourState(b, t);
    const sb = solarBody(b)!;
    return { pos: st.pos, vel: st.vel, radius: sb.radius, mass: sb.mass };
  }
  if (b === "iss") {
    // (where the game flies it: SGP4, or near the ship its own fall)
    const st = issTrack.peek(t) ?? { X: ourState("earth", t).pos, V: ourState("earth", t).vel };
    return { pos: st.X, vel: st.V, radius: ISS_RADIUS_M / M_METRES, mass: 0 };
  }
  if (isProbe(b)) {
    const st = PROBES[b].track.peek(t) ?? { X: ourState("earth", t).pos, V: ourState("earth", t).vel };
    return { pos: st.X, vel: st.V, radius: PROBES[b].radiusM / M_METRES, mass: 0 };
  }
  if (isLagrangeTarget(b)) {
    const L = lagrangeState(String(b), t);
    if (L) return { pos: L.pos, vel: L.vel, radius: 25_000e3 / M_METRES, mass: 0 };
    return { pos: ourState("earth", t).pos, vel: ourState("earth", t).vel, radius: 25_000e3 / M_METRES, mass: 0 };
  }
  if (isNetTarget(b)) {
    // (another player's: where his samples have him — a coasting craft along its orbit)
    const st = netTargets.state(b, t) ?? { pos: ourState("earth", t).pos, vel: ourState("earth", t).vel };
    return { pos: st.pos, vel: st.vel, radius: NET_TARGET_RADIUS_M / M_METRES, mass: 0 };
  }
  if (isSubject(b)) {
    // (an airliner, a ship, a wingman: where the traffic, the sea, the fight have it now)
    const st = craftSubjects.state(b, t) ?? { pos: ourState("earth", t).pos, vel: ourState("earth", t).vel, radius: 0 };
    return { pos: st.pos, vel: st.vel, radius: st.radius, mass: 0 };
  }
  if (isCraft(b)) {
    // (where the fleet has it: its Kepler orbit, docked, or — flown — the camera's place)
    const p = fleet.pose(b, t) ?? { X: ourState("earth", t).pos, V: ourState("earth", t).vel };
    return { pos: p.X, vel: p.V, radius: craftRadius(b) / M_METRES, mass: 0 };
  }
  return { pos: [0, 0, 0], vel: [0, 0, 0], radius: mouth(s).w.rho, mass: 0 };
}

/** The camera's place in the home frame (our side only). */
export function cameraHome(s: Settings, cam: CameraFrame): Vec3 {
  return homeOf(mouth(s).w, cam.ell, cam.n);
}

/** A home-frame direction as the camera sees it (rep vector at the camera, aberrated by its motion). */
export function ourLook(s: Settings, cam: CameraFrame, d: Vec3, w = mouth(s).w): Vec3 {
  return aberrateRep(norm(homeToRep(w, cam.ell, cam.n, d)), cam.beta);
}

/** Camera position in the black hole's Cartesian frame (null on our side of the wormhole). */
export function cameraPosition(s: Settings, cam: CameraFrame): Vec3 | null {
  if (cam.region === "hole") return blToCartesian(cam.r, cam.theta, cam.phi);
  if (cam.ell < 0) return null;
  const m = mouth(s);
  return repToHole(m, cam.ell, cam.n);
}

/** Straight-line distance from the camera to a body's centre (∞ from our side, except the wormhole). */
export function bodyDistance(s: Settings, cam: CameraFrame, body: Body, t: number) {
  if (onOurSide(s, cam)) return Math.hypot(...sub(ourTarget(s, body, t).pos, cameraHome(s, cam)));
  const X = cameraPosition(s, cam)!;
  return Math.hypot(...sub(bodyCentre(s, body, t), X));
}

// ------------------------------------------------------------------------------------ Kerr rays
type Chord = { q0: Vec3; q1: Vec3; t0: number; t1: number; th0: number; th1: number; r0: number; r1: number };

/** Static observer at a Cartesian point (for rays re-entering Kerr from the gluing sphere). */
function staticFrameAt(X: Vec3, a: number): CameraFrame {
  const f = sphericalFrame(X);
  const r = Math.max(f.r, horizon(a) + 1e-3);
  return {
    region: "hole",
    r,
    theta: f.th,
    phi: f.ph,
    ell: 0,
    n: [1, 0, 0],
    right: [0, 0, 1],
    up: [0, -1, 0],
    fwd: [-1, 0, 0],
    zamo: zamo(r, f.th, a),
    beta: [0, 0, 0],
    gamma: 1,
    speed: 0,
  };
}

/**
 * Follows a backward ray through Kerr, calling `visit` for each chord (Cartesian end points and
 * coordinate times along the ray, t ≤ 0) until it returns true, or the ray falls in / escapes.
 */
function walkKerr(
  s: Settings,
  st0: State,
  L0: number,
  visit: (c: Chord) => boolean,
  maxSteps = 6000,
  time = 0,
  noLens = false,
  indirect = true,
) {
  const a = s.spin;
  const rH = horizon(a);
  const tol = 0.02 + 0.3 * (1 - Math.sqrt(Math.max(0, 1 - a * a)));
  const star = s.sun ? { rs: starOrbitRadius(s), R: s.sunRadius } : null;
  const m = s.wormhole ? mouth(s) : null;
  let rEsc = 600;
  if (star) rEsc = Math.max(rEsc, star.rs + star.R + 60);
  if (m) rEsc = Math.max(rEsc, Math.hypot(...m.C) + m.rGlue + 60);
  const massive = !!star && s.sunMass > 0 && !noLens;
  let L = L0;
  let st = st0;
  let q0 = blToCartesian(st.x[0], st.x[1], st.x[2]);
  for (let i = 0; i < maxSteps; i++) {
    let h = stepSize(st, L, a, 0.03, rH);
    // never step over the star or the mouth
    if (star) {
      const dRing = Math.hypot(Math.hypot(q0[0], q0[1]) - star.rs, q0[2]);
      h = Math.min(h, Math.max(0.5 * (dRing - star.R), 0.25 * star.R));
      if (massive) h = Math.min(h, Math.max(0.3 * Math.hypot(...sub(q0, starCentre(s, time + st.x[3]))), 0.25 * star.R));
    }
    if (m) {
      const dm = Math.hypot(...sub(q0, m.C));
      h = Math.min(h, Math.max(0.5 * (dm - m.rGlue), 0.25 * m.rGlue));
    }
    let n = rk4(st, L, a, -h);
    if (n.x[1] < 0) n = { x: [n.x[0], -n.x[1], n.x[2] + Math.PI, n.x[3]], p: [n.p[0], -n.p[1]] };
    if (n.x[1] > Math.PI) n = { x: [n.x[0], 2 * Math.PI - n.x[1], n.x[2] + Math.PI, n.x[3]], p: [n.p[0], -n.p[1]] };
    if (massive) {
      // the star's weak field: trapezoidal kick of p_r, p_θ and L (as the shader)
      const qn = blToCartesian(n.x[0], n.x[1], n.x[2]);
      const back = norm(sub(qn, q0));
      const f0 = starForce(s, st.x[0], st.x[1], st.x[2], time + st.x[3], back, indirect);
      const f1 = starForce(s, n.x[0], n.x[1], n.x[2], time + n.x[3], back, indirect);
      n = { x: n.x, p: [n.p[0] + 0.5 * h * (f0[0] + f1[0]), n.p[1] + 0.5 * h * (f0[1] + f1[1])] };
      L += 0.5 * h * (f0[2] + f1[2]);
    }
    if (!Number.isFinite(n.x[0]) || n.x[0] < rH + tol) return "horizon";
    const q1 = blToCartesian(n.x[0], n.x[1], n.x[2]);
    if (visit({ q0, q1, t0: st.x[3], t1: n.x[3], th0: st.x[1], th1: n.x[1], r0: st.x[0], r1: n.x[0] })) return "stopped";
    if (n.x[0] > rEsc && n.x[0] > st.x[0]) return "escape";
    st = n;
    q0 = q1;
  }
  return "maxsteps";
}

/**
 * Backward ray along `look` (camera components) until it escapes: its final direction (Cartesian,
 * from the last chord) and its closest approach to the star's centre (for tests and diagnostics).
 */
export function traceRay(s: Settings, cam: CameraFrame, look: Vec3, time = 0, o: { indirect?: boolean } = {}) {
  const ray = cameraRay(cam, look);
  if (!ray) return null;
  let dir: Vec3 = [0, 0, 0];
  let starMin = Infinity;
  const fate = walkKerr(
    s,
    ray.state,
    ray.L,
    (c) => {
      dir = sub(c.q1, c.q0);
      if (s.sun) {
        const C = starCentre(s, time + 0.5 * (c.t0 + c.t1));
        const dv = sub(c.q1, c.q0);
        const u = Math.min(1, Math.max(0, dot(sub(C, c.q0), dv) / Math.max(dot(dv, dv), 1e-18)));
        starMin = Math.min(starMin, Math.hypot(...sub(lin(c.q0, 1, dv, u), C)));
      }
      return false;
    },
    20000,
    time,
    false,
    o.indirect ?? true,
  );
  return { fate, dir: norm(dir), starMin };
}

/** First intersection of the chord p0 → p1 with a sphere, as a fraction (−1: none; 0: starts inside). */
export function sphereHit(p0: Vec3, p1: Vec3, c: Vec3, R: number) {
  const dv = sub(p1, p0);
  const f = sub(p0, c);
  const cc = dot(f, f) - R * R;
  const A = dot(dv, dv);
  const B = dot(f, dv);
  if (cc <= 0) return 0;
  const disc = B * B - A * cc;
  if (disc < 0 || B >= 0) return -1;
  const t = (-B - Math.sqrt(disc)) / A;
  return t <= 1 ? t : -1;
}

/** What a Kerr ray meets first. */
function pickKerr(s: Settings, st: State, L: number, time: number, skipGlue = false): Body | null {
  const m = s.wormhole ? mouth(s) : null;
  const rIn = isco(s.spin);
  let outside = !skipGlue;
  let hit: Body | null = null;
  const fate = walkKerr(
    s,
    st,
    L,
    (c) => {
      let best = Infinity;
      if (s.sun) {
        const f = sphereHit(c.q0, c.q1, starCentre(s, time + 0.5 * (c.t0 + c.t1)), s.sunRadius);
        if (f >= 0 && f < best) (best = f), (hit = "star");
      }
      if (m) {
        const inside = Math.hypot(...sub(c.q0, m.C)) < m.rGlue;
        if (!outside && !inside) outside = true;
        if (outside) {
          const f = sphereHit(c.q0, c.q1, m.C, m.rGlue);
          if (f >= 0 && f < best) (best = f), (hit = "wormhole");
        }
      }
      if (s.disk && (c.th0 - Math.PI / 2) * (c.th1 - Math.PI / 2) < 0) {
        const f = (c.th0 - Math.PI / 2) / (c.th0 - c.th1);
        const r = c.r0 + f * (c.r1 - c.r0);
        if (r > 0.97 * rIn && r < s.diskOuter && f < best) (best = f), (hit = "hole");
      }
      return best < Infinity;
    },
    6000,
    time,
  );
  if (fate === "horizon") return "hole";
  return fate === "stopped" ? hit : null;
}

/** Look direction (camera rest frame) through a pixel: NDC x right, y up (like the shader). */
export function pixelLook(cam: CameraFrame, ndcX: number, ndcY: number, fovDeg: number, aspect: number): Vec3 {
  const tanH = Math.tan((fovDeg * DEG) / 2);
  return norm(lin(lin(cam.fwd, 1, cam.right, ndcX * tanH * aspect), 1, cam.up, ndcY * tanH));
}

/**
 * The body seen along a look direction (camera components), or null for the sky. From inside the
 * wormhole's gluing sphere the ray is first followed through the Dneg metric.
 */
export function pick(s: Settings, cam: CameraFrame, look: Vec3, time: number): Body | null {
  // our universe: the body whose disc (or, small, a few pixels around it) holds the look
  if (onOurSide(s, cam)) {
    const X = cameraHome(s, cam);
    let best: Body | null = null,
      bestOff = Infinity;
    for (const b of [
      "wormhole",
      ...OUR_TARGETS,
      ...(s.iss ? ["iss"] : []),
      ...probesShown(s),
      ...targetCrafts(s),
      ...netTargets.list(),
      ...craftSubjects.list(),
    ] as Body[]) {
      const T = ourTarget(s, b, time);
      const d = sub(T.pos, X);
      const D = Math.hypot(...d);
      const off = Math.acos(Math.min(1, dot(ourLook(s, cam, d), norm(look)))) - Math.asin(Math.min(1, T.radius / D));
      if (off < bestOff) (bestOff = off), (best = b);
    }
    return bestOff < 0.02 ? best : null;
  }
  if (cam.region === "hole") {
    const ray = cameraRay(cam, look);
    return ray ? pickKerr(s, ray.state, ray.L, time) : null;
  }
  const m = mouth(s);
  const end = traceDneg(m.w, cam.ell, cam.n, norm(look), m.lGlue, Math.max(m.lFar, Math.abs(cam.ell) + 1), { maxSteps: 20000 });
  if (cam.ell < 0) return end.side === 1 ? "wormhole" : null; // our side: through the mouth or the sky
  if (end.side !== 1) return "wormhole"; // through to our universe
  // out of the gluing sphere into the black hole's universe
  const X = repToHole(m, end.l, end.n);
  const f = sphericalFrame(X);
  const d = fromMouth(m, end.d);
  const ray = cameraRay(staticFrameAt(X, s.spin), [dot(d, f.er), dot(d, f.et), dot(d, f.ep)]);
  // (the ray's clock went on through the wormhole: emission times are earlier by its path length)
  return ray ? pickKerr(s, ray.state, ray.L, time - end.length, true) : null;
}

// ------------------------------------------------------------------------------------ aiming
/** Look direction (camera components) of a ZAMO-frame arrival direction `dirZ` (towards the source). */
function aberrate(cam: CameraFrame, dirZ: Vec3): Vec3 {
  const p = norm(dirZ).map((v) => -v) as Vec3; // photon momentum, towards the camera
  const c = zamoToCamera(1, p, cam.beta, cam.gamma);
  return norm(c.p).map((v) => -v) as Vec3;
}

/** Straight-line (unlensed) direction to a point, camera components. */
export function geometricLook(s: Settings, cam: CameraFrame, P: Vec3): Vec3 {
  if (cam.region === "hole") {
    const X = blToCartesian(cam.r, cam.theta, cam.phi);
    const f = sphericalFrame(X);
    const d = sub(P, X);
    return aberrate(cam, [dot(d, f.er), dot(d, f.et), dot(d, f.ep)]);
  }
  const m = mouth(s);
  if (cam.ell < 0) return cam.fwd; // (not used: no Kerr point is visible in a straight line from our side)
  return norm(toMouth(m, sub(P, repToHole(m, cam.ell, cam.n))));
}

/** Closest approach of the backward ray along `look` to a (moving) point: miss vector and distance. */
function closestApproach(s: Settings, cam: CameraFrame, look: Vec3, centre: (t: number) => Vec3, time: number, noLens = false) {
  const ray = cameraRay(cam, look);
  if (!ray) return null;
  let best: Vec3 | null = null;
  let bestD = Infinity;
  let far = 0;
  walkKerr(
    s,
    ray.state,
    ray.L,
    (c) => {
      const C = centre(time + 0.5 * (c.t0 + c.t1));
      const dv = sub(c.q1, c.q0);
      const u = Math.min(1, Math.max(0, dot(sub(C, c.q0), dv) / Math.max(dot(dv, dv), 1e-18)));
      const miss = sub(lin(c.q0, 1, dv, u), C);
      const d = Math.hypot(...miss);
      if (d < bestD) (bestD = d), (best = miss);
      // well past the closest approach: stop
      far = d > 2 * bestD + 5 ? far + 1 : 0;
      return far > 8;
    },
    4000,
    time,
    noLens,
  );
  return best ? { miss: best as Vec3, d: bestD } : null;
}

/**
 * Viewing direction (camera components) of the image of a point `centre(t)` — the primary image,
 * found from `guess` by Gauss–Newton on the miss vector of the traced ray. Null if it fails (e.g.
 * the point is hidden behind the hole's shadow).
 */
export function apparentDirection(
  s: Settings,
  cam: CameraFrame,
  centre: (t: number) => Vec3,
  time: number,
  guess: Vec3,
  tol = 1e-3,
  noLens = false,
): { look: Vec3; miss: number } | null {
  if (cam.region !== "hole") return null;
  let d = norm(guess);
  let res = closestApproach(s, cam, d, centre, time, noLens);
  if (!res) return null;
  for (let it = 0; it < 8 && res.d > tol; it++) {
    const e1 = norm(cross(d, Math.abs(d[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const e2 = cross(d, e1);
    const h = 2e-4;
    const r1 = closestApproach(s, cam, norm(lin(d, 1, e1, h)), centre, time, noLens);
    const r2 = closestApproach(s, cam, norm(lin(d, 1, e2, h)), centre, time, noLens);
    if (!r1 || !r2) return null;
    const J1 = lin(r1.miss, 1 / h, res.miss, -1 / h);
    const J2 = lin(r2.miss, 1 / h, res.miss, -1 / h);
    // least squares: (JᵀJ) δ = −Jᵀ r
    const a11 = dot(J1, J1),
      a12 = dot(J1, J2),
      a22 = dot(J2, J2);
    const b1 = -dot(J1, res.miss),
      b2 = -dot(J2, res.miss);
    const det = a11 * a22 - a12 * a12;
    if (!(Math.abs(det) > 1e-30)) return null;
    let du = (b1 * a22 - b2 * a12) / det;
    let dv = (a11 * b2 - a12 * b1) / det;
    const step = Math.hypot(du, dv);
    if (step > 0.3) (du *= 0.3 / step), (dv *= 0.3 / step);
    // backtracking: accept the step only if the miss shrinks
    let k = 1;
    let next = null;
    for (let tries = 0; tries < 5; tries++, k *= 0.5) {
      const dn = norm(lin(lin(d, 1, e1, k * du), 1, e2, k * dv));
      const rn = closestApproach(s, cam, dn, centre, time, noLens);
      if (rn && rn.d < res.d) {
        next = { d: dn, r: rn };
        break;
      }
    }
    if (!next) break;
    d = next.d;
    res = next.r;
  }
  return { look: d, miss: res.d };
}

/**
 * A solar-system body's disc as the camera sees it on our side (renderer.skyDiscs — TERRE-UNREAL U8): its centre's look
 * (bodyLook's: the light's time, the Earth's refraction) and its angular radius [rad]; null off our side or for a body
 * that is not one of the solar system's.
 */
export function bodyDisc(s: Settings, cam: CameraFrame, body: Body, time: number): { look: Vec3; radius: number } | null {
  if (!onOurSide(s, cam) || !solarBody(body)) return null;
  const home = cameraHome(s, cam);
  const d = sub(seenFrom(body, time, home).pos, home);
  const l = Math.hypot(...d);
  return { look: bodyLook(s, cam, body, time).look, radius: Math.asin(Math.min(1, solarBody(body)!.radius / l)) };
}

/**
 * Whether a disc of the sky is wholly behind a nearer world — the Moon behind the Earth, seen from an orbit —: nothing of it to draw.
 * The world a little smaller than its mean sphere (its poles, its relief: the Earth's pole 0.2 % under it, Saturn's 10 % under its
 * equator), so a disc that shows by a hair is never taken as hidden. Until 31 Dec 2026 the hidden Moon's rectangle was traced at its
 * four rays a pixel all the same: a sharp square of 16 px on the clouds.
 */
export function discBehind(disc: { look: Vec3; radius: number }, world: { look: Vec3; radius: number }, gas = false): boolean {
  const r = Math.asin(Math.sin(Math.min(world.radius, Math.PI / 2)) * (gas ? 0.89 : 0.99));
  return Math.acos(Math.max(-1, Math.min(1, dot(disc.look, world.look)))) + disc.radius < r;
}

/**
 * Where a body appears (camera components): its centre's image for the star and the mouth, the
 * direction of the hole's centre (aberrated) for the hole. `guess`: the previous answer (warm start).
 */
export function bodyLook(s: Settings, cam: CameraFrame, body0: Body, time: number, guess?: Vec3 | null): { look: Vec3; lensed: boolean } {
  // our universe: straight lines (its bodies, or the mouth for everything beyond it)
  if (onOurSide(s, cam)) {
    // (a body of the solar system where the light shows it — as it is drawn: the Sun 20″ off its
    // place of now, a tenth of the telescope's narrowest field)
    const home = cameraHome(s, cam);
    let d = sub(solarBody(body0) ? seenFrom(body0, time, home).pos : ourTarget(s, body0, time).pos, home);
    // (in the Earth's air: raised by its refraction, as the frame draws it — a telescope's reticle round the disc)
    const E = ourState("earth", time).pos;
    const R = solarBody("earth")!.radius;
    if (s.refraction && Math.hypot(...sub(home, E)) < R * 1.016 && body0 !== "earth") {
      const l = Math.hypot(...d);
      const r = refractDirection(
        [d[0] / l, d[1] / l, d[2] / l],
        figureUp("earth", home, time) as [number, number, number],
        drawnRefractivity(),
      );
      d = [r[0] * l, r[1] * l, r[2] * l];
    }
    return { look: ourLook(s, cam, d), lensed: false };
  }
  const body = holeProxy(body0);
  if (cam.region === "throat") {
    if (body === "wormhole") return { look: cam.ell < 0 ? norm(cam.n) : (norm(cam.n).map((v) => -v) as Vec3), lensed: false };
    return { look: geometricLook(s, cam, bodyCentre(s, body, time)), lensed: false };
  }
  if (body === "hole") return { look: aberrate(cam, [-1, 0, 0]), lensed: false };
  // the centre of mass is a point, not a light source: aim along the straight line (aberrated)
  if (body === "barycentre") return { look: geometricLook(s, cam, bodyCentre(s, body, time)), lensed: false };
  // the star's own field is symmetric about its centre: it does not move the central ray
  const noLens = body === "star";
  const centre = (t: number) => bodyCentre(s, body, t);
  const geo = geometricLook(s, cam, centre(time));
  const R = bodyRadius(s, body);
  const solve = (g: Vec3) => {
    const r = apparentDirection(s, cam, centre, time, g, 1e-3 * R, noLens);
    return r && r.miss < 0.25 * R ? r.look : null;
  };
  // the primary image is the one closest to the straight line: the warm start may have followed
  // a secondary image (bent around the hole) as the camera moved — then a start from the straight
  // line finds the primary again
  const off = (v: Vec3) => Math.acos(Math.min(1, dot(v, geo)));
  const warm = guess && solve(guess);
  if (warm && off(warm) < 0.035) return { look: warm, lensed: true };
  const direct = solve(geo);
  const best = [warm, direct].filter((v): v is Vec3 => !!v).sort((a, b) => off(a) - off(b))[0];
  if (best) return { look: best, lensed: true };
  // cold start. Behind the hole the straight line falls into the shadow and the image lies around
  // it: seed with the straight line and a ring of directions around the hole, keep the best rays
  const hole = aberrate(cam, [-1, 0, 0]);
  const e1 = norm(cross(hole, Math.abs(hole[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const e2 = cross(hole, e1);
  const shadow = angularRadius(s, "hole", cam.r);
  const seeds: Vec3[] = [geo];
  for (const k of [1.15, 1.6, 2.5, 4])
    for (let j = 0; j < 8; j++) {
      const ang = Math.min(k * shadow, 3);
      const ph = (j * Math.PI) / 4;
      seeds.push(norm(lin(hole, Math.cos(ang), lin(e1, Math.cos(ph), e2, Math.sin(ph)), Math.sin(ang))));
    }
  const ranked = seeds.map((g) => ({ g, d: closestApproach(s, cam, g, centre, time, noLens)?.d ?? Infinity })).sort((a, b) => a.d - b.d);
  const found = ranked
    .slice(0, 4)
    .map(({ g }) => solve(g))
    .filter((v): v is Vec3 => !!v);
  if (found.length) return { look: found.sort((a, b) => off(a) - off(b))[0]!, lensed: true };
  return { look: geo, lensed: false };
}

// ------------------------------------------------------------------------------------ orientation
// The camera's orientation relative to an aim direction, as a unit quaternion acting on canonical
// axes: forward (−1, 0, 0), up (0, −1, 0), right (0, 0, 1) — the same convention as basis().

export type Quat = [number, number, number, number]; // w, x, y, z
export const QUAT_ID: Quat = [1, 0, 0, 0];

function quatFromMatrix(m: number[][]): Quat {
  // m[i][j]: row i, column j; the columns are the images of the x, y, z axes
  const e = (i: number, j: number) => m[i]![j]!;
  const [m00, m01, m02, m10, m11, m12, m20, m21, m22] = [e(0, 0), e(0, 1), e(0, 2), e(1, 0), e(1, 1), e(1, 2), e(2, 0), e(2, 1), e(2, 2)];
  const tr = m00 + m11 + m22;
  let q: Quat;
  if (tr > 0) {
    const S = Math.sqrt(tr + 1) * 2;
    q = [0.25 * S, (m21 - m12) / S, (m02 - m20) / S, (m10 - m01) / S];
  } else if (m00 > m11 && m00 > m22) {
    const S = Math.sqrt(1 + m00 - m11 - m22) * 2;
    q = [(m21 - m12) / S, 0.25 * S, (m01 + m10) / S, (m02 + m20) / S];
  } else if (m11 > m22) {
    const S = Math.sqrt(1 + m11 - m00 - m22) * 2;
    q = [(m02 - m20) / S, (m01 + m10) / S, 0.25 * S, (m12 + m21) / S];
  } else {
    const S = Math.sqrt(1 + m22 - m00 - m11) * 2;
    q = [(m10 - m01) / S, (m02 + m20) / S, (m12 + m21) / S, 0.25 * S];
  }
  const n = Math.hypot(...q);
  return q.map((v) => v / n) as Quat;
}

export function quatRotate(q: Quat, v: Vec3): Vec3 {
  const [w, x, y, z] = q;
  const u: Vec3 = [x, y, z];
  const t = lin(cross(u, v), 2, v, 0);
  return lin(lin(v, 1, t, w), 1, cross(u, t), 1);
}

export function slerp(a: Quat, b: Quat, k: number): Quat {
  let c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const bb = c < 0 ? (b.map((v) => -v) as Quat) : b;
  c = Math.abs(c);
  if (c > 0.9995) {
    const q = a.map((v, i) => v + (bb[i]! - v) * k);
    const n = Math.hypot(...q);
    return q.map((v) => v / n) as Quat;
  }
  const th = Math.acos(c);
  const sa = Math.sin((1 - k) * th) / Math.sin(th);
  const sb = Math.sin(k * th) / Math.sin(th);
  return a.map((v, i) => v * sa + bb[i]! * sb) as Quat;
}

/** Angle of a rotation quaternion [rad]. */
export const quatAngle = (q: Quat) => 2 * Math.acos(Math.min(1, Math.abs(q[0])));

/** Aim frame: forward along `aim`, up as close as possible to `upHint`. */
export function aimFrame(aim: Vec3, upHint: Vec3 = [0, -1, 0]) {
  const F = norm(aim);
  let U = lin(upHint, 1, F, -dot(upHint, F));
  if (Math.hypot(...U) < 1e-4) U = lin([0, 0, 1], 1, F, -F[2]);
  U = norm(U);
  const R = cross(F, U);
  return { F, U, R };
}

/** Orientation (fwd, up) relative to the aim frame, as a quaternion on the canonical axes. */
export function offsetFrom(aim: ReturnType<typeof aimFrame>, fwd: Vec3, up: Vec3): Quat {
  const c = (v: Vec3): Vec3 => [-dot(v, aim.F), -dot(v, aim.U), dot(v, aim.R)];
  const f = c(fwd);
  const u = c(up);
  const r = cross(f, u); // right = fwd × up
  // the rotation maps (−1,0,0) → f, (0,−1,0) → u, (0,0,1) → r: its columns are (−f, −u, r)
  const cols = [f.map((v) => -v), u.map((v) => -v), r];
  return quatFromMatrix([0, 1, 2].map((i) => [cols[0]![i]!, cols[1]![i]!, cols[2]![i]!]));
}

/** Inverse of offsetFrom(): the camera's (fwd, up) from the aim frame and the offset. */
export function composeOffset(aim: ReturnType<typeof aimFrame>, q: Quat) {
  const back = (c: Vec3): Vec3 => lin(lin(aim.F, -c[0], aim.U, -c[1]), 1, aim.R, c[2]);
  return { fwd: back(quatRotate(q, [-1, 0, 0])), up: back(quatRotate(q, [0, -1, 0])) };
}

/** A direction seen from a camera moving at β (rep components): aberration towards the motion. */
export function aberrateRep(n: Vec3, b: Vec3): Vec3 {
  const b2 = dot(b, b);
  if (b2 < 1e-16) return n;
  const g = 1 / Math.sqrt(1 - b2);
  const bl = Math.sqrt(b2);
  const bn = dot(n, b) / bl;
  const w: Vec3 = [0, 1, 2].map((i) => n[i]! + b[i]! * (g + ((g - 1) * bn) / bl)) as Vec3;
  return norm(w);
}

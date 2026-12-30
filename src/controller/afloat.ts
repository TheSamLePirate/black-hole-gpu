// A craft set down on the water, the Earth's or Edmunds's (docs/PLAN-CE-QUI-FLOTTE.md F2, F3): whether it is water it comes down on, what the
// water does to it, then its frames afloat — it skims, slows, rides the waves drawn under it (sea/float.ts), fills if it is not made for it,
// goes down; a tight hull's engine and its wings lift it off again. The flight (motion.ts) keeps where it stands (`sea`) and asks here, once
// a frame: seaFrame for our universe, theirSeaFrame for a world of Gargantua's. One ride for both: `carry`.
import type { CameraController } from "../controls";
import { fleet } from "../fleet";
import { chopMotion, shipMotion } from "../game/shiptypes";
import { standing } from "../heli/flight";
import { t, tf } from "../i18n";
import { GEAR, groundR, type LocalState, type PlanetFrame, weightUp } from "../landing";
import { cross, dot, lin, scale, sub, unit } from "../math/vec3";
import type { Vec3 } from "../physics";
import { ditching, floatHeight, type Floating, floatStep, freshAfloat, type Hull, skimmed, sunk } from "../sea/float";
import { BROKEN_S, hullOf } from "../sea/hulls";
import { seaTide } from "../sea/tide";
import { surfaceHere, waterHere } from "../sea/water-here";
import { cartToGeodetic, geodeticToCart, WGS84_A, WGS84_F } from "../system/ellipsoid";
import { geoidN } from "../system/geoid";
import { altitudeOver, figureUp, fromBodyFixed, groundVelocity, platformUnder, toBodyFixed } from "../system/our-surface";
import { bodyAxes, solarBody } from "../system/solar";
import { unitsOf } from "../ui/unitsys";
import { C_MPS, M_METRES } from "../units";
import { VESSELS } from "../vessels";
import type { Landed } from "./motion";
import { clamp, unitV } from "./util";

/** the longest frame its waves are followed in [s]: a time warp's is that of a calm */
const FRAME = 0.5;
/** the least of its weight the water has of an airliner's or a jet's hull, whatever its wings hold: its engines and its tail in it, it does not skip */
const HELD = 0.4;
/** the share of the wind a drifting hull takes */
const LEEWAY = 0.02;
/** its height over its belly, to know it gone [m]; so deep it is lost [m] */
const TALL = 6;
const GONE = 3;
/** under this height over the ground it is asked whether it is water it comes down on [m] */
const LOW = 60;
/** its axes: its left, its top, its nose */
export type Axes = readonly [Vec3, Vec3, Vec3];

// ---- a world's figure: a place [m, on its axes] ↔ latitude, longitude [rad], height
interface Globe {
  id: string;
  at(q: Vec3): { lat: number; lon: number };
  point(lat: number, lon: number, h: number): Vec3;
}
export const EARTH: Globe = {
  id: "earth",
  at: (q) => cartToGeodetic(WGS84_A, WGS84_F, q),
  point: (lat, lon, h) => geodeticToCart(WGS84_A, WGS84_F, lat, lon, h),
};
/** A round world of radius `R` [m]. */
export const sphere = (id: string, R: number): Globe => ({
  id,
  at: (q) => ({ lat: Math.asin(clamp(q[2] / Math.hypot(...q), -1, 1)), lon: Math.atan2(q[1], q[0]) }),
  point: (lat, lon, h) => [(R + h) * Math.cos(lat) * Math.cos(lon), (R + h) * Math.cos(lat) * Math.sin(lon), (R + h) * Math.sin(lat)],
});

/** East, north, up at a place [rad], on its world's axes. */
export function enuOf(lat: number, lon: number): Axes {
  const sa = Math.sin(lat),
    ca = Math.cos(lat),
    so = Math.sin(lon),
    co = Math.cos(lon);
  return [
    [-so, co, 0],
    [-sa * co, -sa * so, ca],
    [ca * co, ca * so, sa],
  ];
}
/** Its heading [rad], its bow up, its starboard down, from its axes and the place's. */
export function attitudeOf(ax: Axes, E: Axes) {
  const [e, n, u] = E;
  const nose = ax[2];
  return {
    heading: Math.atan2(dot(nose, e), dot(nose, n)),
    pitch: Math.asin(clamp(dot(nose, u), -1, 1)),
    roll: Math.atan2(dot(ax[0], u), dot(ax[1], u)),
  };
}
/** Its axes for a heading, its bow up, its starboard down. */
export function axesOf(E: Axes, a: { heading: number; pitch: number; roll: number }): Axes {
  const [e, n, u] = E;
  const h = lin(e, Math.sin(a.heading), n, Math.cos(a.heading));
  const r0 = lin(e, Math.cos(a.heading), n, -Math.sin(a.heading));
  const nose = lin(h, Math.cos(a.pitch), u, Math.sin(a.pitch));
  const top0 = lin(u, Math.cos(a.pitch), h, -Math.sin(a.pitch));
  const right = lin(r0, Math.cos(a.roll), top0, -Math.sin(a.roll));
  const top = lin(top0, Math.cos(a.roll), r0, Math.sin(a.roll));
  return [scale(right, -1), unitV(top), unitV(nose)];
}
/** A direction turned as the craft's axes went from one set to another: the camera's, carried with the craft. */
const carried = (from: Axes, to: Axes, v: Vec3): Vec3 =>
  unitV(lin(lin(to[0], dot(from[0], v), to[1], dot(from[1], v)), 1, to[2], dot(from[2], v)));

/** The flown craft's hull, of what it weighs now; null: it does not float. */
const flownHull = (): Hull | null => hullOf(fleet.active, fleet.massProps().mass);
/** Water deep enough for this hull there, and known to be water — not only low ground —. */
function floatsAt(G: Globe, q: Vec3, hull: Hull): boolean {
  const { lat, lon } = G.at(q);
  const w = waterHere(G.id, lat, lon);
  return !!w?.sure && (w.depth === null || w.depth > hull.draught);
}

/** It meets the water, `v` its velocity over it [m/s, the world's axes]: afloat — said, judged —, broken past what its hull takes. */
function meet(c: CameraController, hull: Hull, G: Globe, q: Vec3, v: Vec3, ax: Axes): Floating {
  const { lat, lon } = G.at(q);
  const E = enuOf(lat, lon);
  const { pitch, roll } = attitudeOf(ax, E);
  const sink = Math.max(-dot(v, E[2]), 0),
    way: [number, number] = [dot(v, E[0]), dot(v, E[1])];
  const how = ditching(hull, sink, Math.hypot(...way), roll, pitch);
  const broken = c.damageOn && how !== "afloat";
  if (broken) {
    const says = { wing: "{0}: a wing dug into the sea, it broke up", nose: "{0}: its nose dug into the sea, it broke up" } as const;
    const why = tf(how === "wing" || how === "nose" ? says[how] : "{0}: broke up on the sea", VESSELS[fleet.active].name);
    c.onPilotMessage?.(why);
    c.crashed(why);
  } else {
    const U = unitsOf(c.s.units);
    c.onPilotMessage?.(tf("On the water · {0} down, {1} along", U.fVs(sink), U.fSpd(Math.hypot(...way))));
  }
  return { A: freshAfloat({ heave: hull.draught, vz: -Math.min(sink, 3), pitch, roll }), way, broken };
}

interface Carry {
  /** its engine's, the air's [m/s², the world's axes]; the wind [m/s] */
  push: Vec3;
  air: Vec3 | null;
  wind: Vec3 | null;
  /** its weight [m/s²]; the significant height where no wave is drawn [m]; the scene's clock [s] */
  g: number;
  hs: number;
  now: number;
}
type Carried = { q: Vec3; ax: Axes; v: Vec3 } | "off" | "aground";

/** A frame of `sec` seconds on the water, at `q` [m] on its world's axes. */
function carry(c: CameraController, S: Floating, hull: Hull, G: Globe, q: Vec3, ax: Axes, sec: number, o: Carry): Carried {
  const p = G.at(q);
  const E = enuOf(p.lat, p.lon);
  // ---- a tight hull's engine and its wings lift it: off (the others' engines have drunk the sea)
  const runs = (hull.afloat === Infinity || !!S.put) && !S.broken;
  const lift = dot(o.push, E[2]) + (o.air ? dot(o.air, E[2]) : 0);
  // (its throttle closed it stays down, however fast it came: its wings alone threw it up again, to fall back)
  const asks = runs && (c.pilot.throttle > 0.02 || c.pilot.auto !== "none" || dot(o.push, E[2]) > o.g);
  if (asks && lift > o.g * 1.001) {
    c.onPilotMessage?.(tf("Lift-off from {0}", t("the water")));
    return "off";
  }
  // ---- its way: pushed, braked by the water — which drags what it bears, less as the wings take the weight —, carried by the wind
  const drift = [0, 1].map((k) => (o.wind ? dot(o.wind, E[k]!) * LEEWAY : 0));
  const w = [0, 1].map((k) => S.way[k]! - drift[k]! + (runs ? dot(o.push, E[k]!) * sec : 0));
  const sp = Math.hypot(w[0]!, w[1]!);
  const k = sp > 1e-9 ? skimmed(sp, hull, sec * clamp(1 - lift / o.g, asks ? 0 : HELD, 1)) / sp : 0;
  S.way = [w[0]! * k + drift[0]!, w[1]! * k + drift[1]!];
  const at = G.at(lin(lin(q, 1, E[0], S.way[0] * sec), 1, E[1], S.way[1] * sec));
  // ---- the water there: still as deep?
  const here = waterHere(G.id, at.lat, at.lon);
  if (!here || (here.depth !== null && here.depth < hull.draught && S.A.down === 0)) return "aground";
  const over = (la: number, lo: number) => {
    const s = surfaceHere(G.id, la, lo);
    return s === null ? null : s - here.level;
  };
  const { heading } = attitudeOf(ax, E);
  S.heading = heading;
  const holds = c.damageOn && !S.put ? (S.broken ? BROKEN_S : hull.afloat) : Infinity;
  const was = S.A.down;
  const calm = shipMotion(hull.len, hull.beam, o.hs, o.now, 7);
  const chop = chopMotion(hull.len, hull.beam, c.seaChop ?? 0, o.now, 7);
  S.A = floatStep(S.A, { ...hull, afloat: holds }, { ...at, heading }, over, Math.min(sec, FRAME), calm, Math.hypot(...S.way), chop);
  // (a time warp's frame: the water it took over the whole of it)
  if (sec > FRAME) S.A.taken = Math.min(1, S.A.taken + (sec - FRAME) / holds);
  // (said once it is well under: seen going down, then lost)
  if (was < GONE && S.A.down >= GONE && !S.broken) {
    const why = tf("{0}: filled with water, it went down", VESSELS[fleet.active].name);
    c.onPilotMessage?.(why);
    c.crashed(why);
  }
  // (gone: it is left there, out of sight)
  if (sunk(S.A, hull, TALL)) S.A.down = TALL + hull.draught;
  const E1 = enuOf(at.lat, at.lon);
  return {
    q: G.point(at.lat, at.lon, here.level + floatHeight(S.A, hull)),
    ax: axesOf(E1, { heading, pitch: S.A.pitch, roll: S.A.roll }),
    v: lin(lin(E1[0], S.way[0], E1[1], S.way[1]), 1, E1[2], S.A.vz),
  };
}
/** Set down there by a save, a scene, a tool: afloat too. */
const found = (G: Globe, q: Vec3, ax: Axes): Floating => {
  const p = G.at(q);
  const { pitch, roll } = attitudeOf(ax, enuOf(p.lat, p.lon));
  return { A: freshAfloat({ pitch, roll }), way: [0, 0], broken: false, put: true };
};

// ---- our universe: the Earth's sea

/** Its left, its top, its nose in the home frame, from the view's axes (the view is held on the craft). */
function craftAxes(c: CameraController, fwd: Vec3, up: Vec3): Axes {
  const S = c.shipMatrix();
  const right = cross(fwd, up);
  return [0, 1, 2].map((i) => unitV(lin(lin(right, S[0]![i]!, up, S[1]![i]!), 1, fwd, S[2]![i]!))) as unknown as Axes;
}
/** The Earth's axes at `t`: a direction from the home frame, to it. */
export function earthFrame(at: number) {
  const A = bodyAxes(solarBody("earth")!, at);
  return {
    fixed: (v: Vec3): Vec3 => [dot(v, A[0] as Vec3), dot(v, A[1] as Vec3), dot(v, A[2] as Vec3)],
    home: (v: Vec3): Vec3 => [0, 1, 2].map((i) => v[0] * A[0]![i]! + v[1] * A[1]![i]! + v[2] * A[2]![i]!) as Vec3,
  };
}

/** The hull of the craft that comes down on the Earth's water, `low` metres over it; null: ground, a deck, too high to matter. */
export function seaUnder(X: Vec3, at: number, low: number): Hull | null {
  const hull = low < LOW ? flownHull() : null;
  if (!hull) return null;
  const q = toBodyFixed("earth", X, at);
  if (!floatsAt(EARTH, scale(q, M_METRES), hull)) return null;
  // (a carrier's deck, a platform between it and the sea)
  const pu = platformUnder("earth", q, at);
  return pu && pu.h > -1 ? null : hull;
}
/** It meets the Earth's water this instant, at `Vrel` over it (home frame, a share of c). */
export function meetWater(c: CameraController, hull: Hull, X: Vec3, Vrel: Vec3, fwd: Vec3, up: Vec3, at: number): Landed {
  const F = earthFrame(at);
  const q = toBodyFixed("earth", X, at);
  const ax = craftAxes(c, fwd, up).map(F.fixed) as unknown as Axes;
  const v = scale(F.fixed(Vrel), C_MPS);
  const s = meet(c, hull, EARTH, scale(q, M_METRES), v, ax);
  // (for whoever marks a touchdown — controller/challenge.ts —: in the water is no landing)
  const sink = Math.max(-dot(v, F.fixed(figureUp("earth", X, at))), 0);
  c.lastTouch = { n: (c.lastTouch?.n ?? 0) + 1, sink, along: Math.hypot(...s.way), gear: "water" };
  return { body: "earth", q, sea: s };
}

/** What a frame afloat gives the flight: carried by the water (its place, its view, its speed), or lifted off it; null: on the ground. */
export type SeaFrame = { on: true; X: Vec3; fwd: Vec3; up: Vec3; V: Vec3 } | { on: false; X: Vec3; V: Vec3 } | null;

/** A frame on the Earth's water (`dvT`: what its engine gave this frame, home frame, a share of c). */
export function seaFrame(c: CameraController, L: Landed, fwd: Vec3, up: Vec3, dvT: Vec3, t0: number, simDt: number): SeaFrame {
  const hull = L.body === "earth" && !L.deck ? flownHull() : null;
  const secM = M_METRES / C_MPS;
  const sec = simDt * secM,
    now = t0 * secM;
  if (!hull || !(sec > 0)) return null;
  const F0 = earthFrame(t0);
  const from = craftAxes(c, fwd, up);
  const ax = from.map(F0.fixed) as unknown as Axes;
  const q = scale(L.q, M_METRES);
  if (!L.sea) {
    // (asked once a second: the scenery is read for it)
    if (L.asked !== undefined && Math.abs(now - L.asked) < 1) return null;
    L.asked = now;
    if (!floatsAt(EARTH, q, hull)) return null;
    L.sea = found(EARTH, q, ax);
  }
  const X0 = fromBodyFixed("earth", L.q, t0);
  const S = L.sea;
  const p = EARTH.at(q);
  const E = enuOf(p.lat, p.lon);
  const way = F0.home(lin(E[0], S.way[0] / C_MPS, E[1], S.way[1] / C_MPS));
  const wind = c.windHome;
  const atm = solarBody("earth")!.atmosphere;
  const air =
    atm && Math.hypot(...S.way) > 30
      ? c.airFlight.forceFn(
          atm,
          "earth",
          fleet.massProps().mass,
          from as unknown as [Vec3, Vec3, Vec3],
          c.spinPhysical(),
        )(altitudeOver("earth", X0, t0), scale(wind ? sub(way, wind) : way, C_MPS))
      : null;
  const r = carry(c, S, hull, EARTH, q, ax, sec, {
    push: scale(F0.fixed(dvT), C_MPS / sec),
    air: air ? F0.fixed(air) : null,
    wind: wind ? scale(F0.fixed(wind), C_MPS) : null,
    g: 9.81,
    hs: c.seaHs ?? 1,
    now,
  });
  if (r === "off") return { on: false, X: X0, V: lin(lin(groundVelocity("earth", X0, t0), 1, way, 1), 1, dvT, 1) };
  if (r === "aground") {
    L.sea = undefined;
    return null;
  }
  const t1 = t0 + simDt,
    F1 = earthFrame(t1);
  L.q = scale(r.q, 1 / M_METRES);
  const X = fromBodyFixed("earth", L.q, t1);
  const to = r.ax.map(F1.home) as unknown as Axes;
  const V = lin(groundVelocity("earth", X, t1), 1, F1.home(r.v), 1 / C_MPS);
  return { on: true, X, fwd: carried(from, to, fwd), up: carried(from, to, up), V };
}
/** Whether its belly touches the Earth's water, coming down on it. */
export const meets = (X: Vec3, Vrel: Vec3, gearOver: number, at: number) => gearOver + GEAR <= 0 && dot(Vrel, figureUp("earth", X, at)) < 0;

// ---- a world of Gargantua's: Edmunds's lagoons, on its own local frame (landing.ts)

/** The water's part in a frame there: over it, no ground for the wheels; on it, carried. `ax`: its axes on the world's. */
export function theirSeaFrame(
  c: CameraController,
  F: PlanetFrame,
  L: LocalState,
  ax: Axes,
  thrust: Vec3,
  aero: ((altM: number, v: Vec3) => Vec3) | undefined,
  dtau: number,
): { over: Hull } | { ax: Axes } | null {
  if (F.id !== "edmunds") return null;
  const low = (Math.hypot(...L.xi) - groundR(F, L.xi)) * F.mPerM;
  const hull = low < LOW ? flownHull() : null;
  if (!hull) return null;
  const G = sphere(F.id, F.R * F.mPerM);
  const q = scale(L.xi, F.mPerM);
  if (!L.sea) {
    if (!floatsAt(G, q, hull)) return null;
    L.rolling = false;
    if (!L.landed) return { over: hull };
    L.sea = found(G, q, ax);
  }
  const S = L.sea;
  const p = G.at(q);
  const E = enuOf(p.lat, p.lon);
  const way = lin(E[0], S.way[0], E[1], S.way[1]);
  const r = carry(c, S, hull, G, q, ax, (dtau * F.mPerM) / C_MPS, {
    push: scale(thrust, F.aUnit),
    air: aero && Math.hypot(...S.way) > 30 ? aero(low, way) : null,
    wind: null,
    g: weightUp(F, L.xi) * F.aUnit,
    hs: c.seaHs ?? 1,
    now: F.tSec ?? 0,
  });
  if (r === "off") {
    L.sea = undefined;
    L.landed = false;
    L.w = scale(way, 1 / C_MPS);
    return { over: hull };
  }
  if (r === "aground") {
    L.sea = undefined;
    return null;
  }
  L.landed = true;
  L.xi = scale(r.q, 1 / F.mPerM);
  L.w = [0, 0, 0];
  return { ax: r.ax };
}
/** It met that water, at `w` over it (a share of c). */
export function meetTheirWater(c: CameraController, F: PlanetFrame, L: LocalState, hull: Hull, ax: Axes, w: Vec3) {
  L.sea = meet(c, hull, sphere(F.id, F.R * F.mPerM), scale(L.xi, F.mPerM), scale(w, C_MPS), ax);
  L.landed = true;
  L.w = [0, 0, 0];
}
/** The flown craft as a hull in the water, for the sea that is drawn (its ripples, its foam, its wake): its place [rad], its lowest point over
 *  the mean sea [m], the way its nose points [rad, clockwise from the north], its box [m], its speed over the water [m/s]; null: not afloat. */
export interface HullAfloat {
  world: string;
  lat: number;
  lon: number;
  h: number;
  heading: number;
  size: Vec3;
  speed: number;
}
export function hullAfloat(c: CameraController): HullAfloat | null {
  const H = c.flownHeli();
  if (H) {
    if (!H.wet || !H.onGround || H.lost || H.floats < 0.05) return null;
    const g = H.geodetic(),
      s = H.sensed();
    const h = g.h - geoidN(g.lat, g.lon) - standing(H.K);
    return { world: "earth", lat: g.lat, lon: g.lon, h, heading: s.heading, size: [4.2, 1.2, 2.6], speed: Math.hypot(s.ahead, s.right) };
  }
  const ours = c.ourLanded?.sea ? c.ourLanded : null,
    theirs = c.local?.L.sea ? c.local : null;
  const S = ours?.sea ?? theirs?.L.sea;
  const hull = S ? flownHull() : null;
  if (!S || !hull || S.A.down > 0) return null;
  const G = ours ? EARTH : sphere(theirs!.F.id, theirs!.F.R * theirs!.F.mPerM);
  const p = G.at(ours ? scale(ours.q, M_METRES) : scale(theirs!.L.xi, theirs!.F.mPerM));
  return {
    ...{ world: G.id, lat: p.lat, lon: p.lon, h: floatHeight(S.A, hull) + (ours ? seaTide() : 0), heading: S.heading ?? 0 },
    ...{ size: [hull.len, TALL / 2, hull.beam] as Vec3, speed: Math.hypot(...S.way) },
  };
}
/** On its wheels, rolling or at rest: down on the ground, a runway, a deck — not on the water. What is asked of a landing or done on an apron (the
 *  tower's way to a stand, the tug, the reversers, a lesson's « landed ») asks this; `ourLanded` alone holds a craft afloat too. */
export const onWheels = (c: CameraController) => !c.ourLanded?.sea && !!(c.rolling || c.ourLanded);
/** The view's axes, carried as the craft's went. */
export const carriedView = (from: Axes, to: Axes, fwd: Vec3, up: Vec3): [Vec3, Vec3] => [
  carried(from, to, fwd),
  carried(from, to, unit(up)),
];

// The CameraController — free flight and gravity: the camera's and the ship's integrators.
// (Its methods, out of controls.ts: installed on its prototype — `this` the controller.)
import { frameNow } from "../frameclock";
import { f35Variant } from "../f35/variant";
import { recorder } from "../game/recorder";
import { terrainAhead } from "../game/gpws";
import { gradeLanding } from "../game/report";
import { advanceToMouth, driftToGlue } from "../system/wormhole-flight";
import { BELLY, GEARS, gearForces, mulM3, tippedOver, touchdownVerdict, worldTensor, type GearOut } from "../gear";
import { num, t, tf } from "../i18n";
import { unitsOf } from "../ui/unitsys";
import { inv3 } from "../pilot";
import { blToCartesian, cameraFrame, repPose, repToHolePose, setHolePose, setHomePose, setRepPose } from "../camera";
import { TUNING } from "../game/tuning";
import { airTop } from "../aero";
import { deepFloorR } from "../system/ellipsoid";
import { poleOfDate } from "../system/geopotential";
import { horizon, type Vec3 } from "../physics";
import { BODY_NAMES, type Body } from "../targeting";
import { fromZamo, toZamo } from "../geodesic";
import { spinFromZamo, spinToZamo } from "../gyro";
import { GEAR, groundNormal, groundR, localToZamo, planetFrame, stepLocal, toGlobal, zamoBeta, zamoToLocal } from "../landing";
import { fleet } from "../fleet";
import { VESSELS } from "../vessels";
import { flyDneg, holeToRep, mouth, radius, repToHole, sphericalFrame, toMouth, type Dneg } from "../wormhole";
import { gravityHome, homeOf, OUR_BODIES, ourGravity, ourState, referenceBody, repToHomeVec } from "../system/our-side";
import { CRUISE_STEP, cruiseStep, symmetricStep, YOSHIDA } from "../system/cruise";
import { railsCoast, stableOrbitOf } from "../system/our-coast";
import {
  airDensity as ourAir,
  airLevelOver,
  altitudeOver,
  dragAccel,
  figureUp,
  fromBodyFixed,
  gearHeight,
  groundUnder,
  heightOverGround,
  groundSpeeds,
  groundVelocity,
  platformUnder,
  type Platform,
  solidBody,
  toBodyFixed,
} from "../system/our-surface";
import { bodyAxes, solarBody } from "../system/solar";
import { C_MPS, G0, M_METRES } from "../units";
import { add as axpy, cross, dot as dot3, lin, sub as sub3 } from "../math/vec3";

import type { CameraController } from "../controls";
import type { Floating } from "../sea/float";
import { carriedView, meets, meetTheirWater, meetWater, seaFrame, seaUnder, theirSeaFrame } from "./afloat";
import { MAX_RANGE, add3, homeOfPose, normalize, rotateAbout, spinAxis, spinRate, unitV } from "./util";

/** A vector's direction, scaled by its largest component before its length is taken (no overflow for a denormal
 *  one); null for nothing or a non-finite one. */
export function unitOf(v: Vec3): Vec3 | null {
  const m = Math.max(Math.abs(v[0]), Math.abs(v[1]), Math.abs(v[2]));
  if (!(m > 0) || !Number.isFinite(m)) return null;
  const w: Vec3 = [v[0] / m, v[1] / m, v[2] / m];
  const l = Math.hypot(...w);
  return [w[0] / l, w[1] / l, w[2] / l];
}

declare module "../controls" {
  interface CameraController {
    fly: typeof fly;
    fall: typeof fall;
    fallStep: typeof fallStep;
    flyHome: typeof flyHome;
    stableOrbit: typeof stableOrbit;
    ourSurfaceInfo: typeof ourSurfaceInfo;
    terrainAheadNow: typeof terrainAheadNow;
    setOurLanded: typeof setOurLanded;
    groundChanged: typeof groundChanged;
    releaseRest: typeof releaseRest;
    reportLanding: typeof reportLanding;
    reportLandingDue: typeof reportLandingDue;
  }
}

/**
 * Moves the camera along a direction given in its own axes (forward, right, up) at a speed
 * proportional to the distance to the nearest object, keeping its orientation (parallel transport).
 * Near the wormhole: a spatial geodesic of the Dneg metric (it can cross the throat); near the hole:
 * a straight line. The camera re-anchors to the nearest object.
 */
function fly(this: CameraController, local: Vec3, dt: number) {
  const s = this.s;
  const rH = horizon(s.spin);
  const n = Math.hypot(...local);
  const k = n * dt;
  // (near a planet, a moon, a star: its surface's distance too — a metre at least — not the hole's
  // or the mouth's alone, tens of M away: the keys would throw the camera at millions of km/s)
  const near = Math.max(Math.min(this.surfaceDistance(), this.nearShip), 1 / (1476.625 * s.massSolar));
  const c: Vec3 = [local[0] / n, local[1] / n, local[2] / n];
  /** Camera axes in the flat frame of the hole (hole region). */
  const holeAxes = () => {
    const cam = cameraFrame(s);
    const X = blToCartesian(cam.r, cam.theta, cam.phi);
    const f = sphericalFrame(X);
    const w = (v: Vec3) => add3(f.er, f.et, f.ep, v);
    const fw = w(cam.fwd),
      rt = w(cam.right),
      up = w(cam.up);
    return { X, r: cam.r, fw, up, d: lin(lin(fw, c[0], rt, c[1]), 1, up, c[2]) };
  };
  if (!s.wormhole) {
    const h = holeAxes();
    const Y = axpy(h.X, h.d, k * Math.min(h.r - rH, 100, near));
    if (Math.hypot(...Y) < rH + 0.3 || Math.hypot(...Y) > MAX_RANGE) return;
    setHolePose(s, Y, h.fw, h.up);
    s.anchor = "hole";
    this.sync();
    return;
  }
  const m = mouth(s);
  const p = repPose(s);
  const rw = radius(m.w, p.l)[0];
  const toHole = p.l > 0 ? Math.hypot(...repToHole(m, p.l, p.n)) : Infinity;
  const ds = k * Math.min(Math.max(Math.min(rw - 0.5 * m.w.rho, toHole - rH), 0.2 * m.w.rho), 100, near);
  const nearMouth = p.l <= 0 || rw < toHole;
  if (nearMouth) {
    const right = cross(p.fwd, p.up);
    const d = normalize(lin(lin(p.fwd, c[0], right, c[1]), 1, p.up, c[2]));
    const q = flyDneg(m.w, p.l, p.n, d, [p.fwd, p.up], ds);
    const pose = { l: q.l, n: q.n, fwd: q.vectors[0]!, up: q.vectors[1]! };
    if (radius(m.w, pose.l)[0] > MAX_RANGE) return;
    if (pose.l > 0) {
      const h = repToHolePose(s, pose);
      const dHole = Math.hypot(...h.X);
      if (dHole < rH + 0.3) return;
      if (dHole < radius(m.w, pose.l)[0]) setHolePose(s, h.X, h.fwd, h.up);
      else setRepPose(s, pose);
    } else setRepPose(s, pose);
  } else {
    const h = holeAxes();
    const Y = axpy(h.X, h.d, ds);
    if (Math.hypot(...Y) < rH + 0.3 || Math.hypot(...Y) > MAX_RANGE) return;
    const rep = holeToRep(m, Y);
    if (rep.r < Math.hypot(...Y)) setRepPose(s, { l: rep.l, n: rep.n, fwd: toMouth(m, h.fw), up: toMouth(m, h.up) });
    else setHolePose(s, Y, h.fw, h.up);
  }
  this.sync();
}

/**
 * Advances the camera as a massive body by simDt of coordinate time (the scene's time): a Kerr
 * geodesic near the hole (thrust = proper acceleration along the camera's axes), inertial motion
 * along the spatial geodesics of the wormhole metric near the mouth (it has no gravity, g_tt = −1).
 * The orientation is kept fixed with respect to the distant stars (a gyroscope, flat far field).
 */
function fall(this: CameraController, simDt: number, keys: Vec3, fast: boolean, acc?: Vec3) {
  // (the ship's clock after the step: the scene's time follows it — see shipClock)
  const t1 = this.nowTime() + simDt;
  this.shipTime = this.fallStep(simDt, keys, fast, acc) ?? t1;
}

function fallStep(this: CameraController, simDt: number, keys: Vec3, fast: boolean, acc?: Vec3): number | undefined {
  const s = this.s;
  const a = s.spin;
  const kn = Math.hypot(...keys);
  // (acc: a proper acceleration given directly, local components — the Ranger's engines)
  const accel = acc ? Math.hypot(...acc) : kn > 0 ? s.thrust * (fast ? 5 : 1) : 0;
  const cam = cameraFrame(s);
  if (cam.region === "hole") {
    const X0 = blToCartesian(cam.r, cam.theta, cam.phi);
    const f0 = sphericalFrame(X0);
    const w0 = (v: Vec3) => add3(f0.er, f0.et, f0.ep, v);
    const dirZ: Vec3 = acc
      ? (unitOf(acc) ?? [0, 0, 0])
      : kn > 0
        ? normalize(lin(lin(cam.fwd, keys[0], cam.right, keys[1]), 1, cam.up, keys[2]))
        : [0, 0, 0];
    // near a planet: its own frame (landing.ts)
    const lf = this.localFlight(cam, X0);
    if (lf) {
      const t0 = this.nowTime();
      const { F, L } = lf;
      const dtau = simDt / F.ut;
      const was = L.landed;
      // (the flown craft: its own aerodynamics, its axes on the planet's local ones — true AGL over Edmunds/Miller/Mann terrain)
      const axL = this.shipAxesLocal(cam).map((v) => zamoToLocal(unitV(v), F)) as [Vec3, Vec3, Vec3];
      this.airFlight.cfg.agl = (Math.hypot(...L.xi) - groundR(F, L.xi)) * F.mPerM;
      const aero = acc && F.atm ? this.airFlight.forceFn(F.atm, F.id, fleet.massProps().mass, axL, this.spinPhysical()) : undefined;
      const nUp = unitV(L.xi);
      const wheels = acc
        ? {
            side: axL[0],
            level: dot3(axL[1], nUp) > Math.cos((25 * Math.PI) / 180),
            brake: this.pilot.throttle <= 0 && this.pilot.auto === "none",
            lands: VESSELS[fleet.active].lands,
          }
        : undefined;
      // (Edmunds's water: afloat, or over it — controller/afloat.ts)
      const push = zamoToLocal(lin(dirZ, accel, dirZ, 0), F);
      const W = acc ? theirSeaFrame(this, F, L, axL, push, aero, dtau) : null;
      const rides = W && "ax" in W ? W.ax : null;
      const over = W && "over" in W ? W.over : null;
      const r = rides ? { impact: null } : stepLocal(F, L, dtau, push, aero, wheels, !!over);
      if (over && r.water) meetTheirWater(this, F, L, over, axL, L.w);
      const bodyName = BODY_NAMES[F.id as Body];
      if (r.touchdown)
        this.onPilotMessage?.(
          tf(
            "Touchdown on {0} · {1} down, {2} along",
            t(bodyName),
            unitsOf(this.s.units).fVs(r.touchdown.vn),
            unitsOf(this.s.units).fSpd(r.touchdown.vh),
          ),
        );
      if (r.airborne) this.onPilotMessage?.(tf("Airborne · {0}", unitsOf(this.s.units).fSpd(Math.hypot(...L.w) * C_MPS)));
      this.properTime += dtau;
      this.landed = L.landed || !!L.rolling;
      const F1 = planetFrame(F.id, t0 + simDt, a, s.massSolar);
      this.local!.F = F1;
      const g = toGlobal(F1, L);
      const b = zamoBeta(g.X, g.V, a);
      const f1 = sphericalFrame(g.X);
      const w1 = (v: Vec3) => add3(f1.er, f1.et, f1.ep, v);
      // (the ship's attitude keeps its components on the ZAMO axes: it turns with the planet)
      // (on the water its attitude is the waves')
      const [vf, vu] = rides
        ? carriedView(
            axL.map((v) => localToZamo(v, F)) as [Vec3, Vec3, Vec3],
            rides.map((v) => localToZamo(v, F)) as [Vec3, Vec3, Vec3],
            cam.fwd,
            cam.up,
          )
        : [cam.fwd, cam.up];
      setHolePose(s, g.X, w1(vf), w1(vu), w1(b));
      s.motion = "geodesic";
      this.targetDistance = s.distance;
      this.local!.key = this.poseKeyNow();
      // (Miller's giant wave breaking over the craft afloat — landing.ts stepLocal, PLAN-PLANETES-AAA P3)
      if (r.wave) {
        this.onPilotMessage?.(tf("The giant wave broke over the {0}", VESSELS[fleet.active].name));
        this.crashed(`${VESSELS[fleet.active].name}: swept away by Miller's giant wave`);
      } else if (r.cloud) {
        // (Mann's frozen cloud struck in flight — P4)
        this.onPilotMessage?.(tf("Struck a frozen cloud at {0}", unitsOf(this.s.units).fSpd(r.impact ?? 0)));
        this.crashed(`${VESSELS[fleet.active].name}: struck one of Mann's frozen clouds at ${(r.impact ?? 0).toFixed(0)} m/s`);
      } else if (r.impact !== null && !was) {
        // (the Ranger rests on all 3 wheels: aligned to the terrain normal on slopes, nose on the slope plane — keep poseKey synced!)
        this.levelShip(localToZamo(groundNormal(F, L.xi), F));
        this.local!.key = this.poseKeyNow();
        const name = BODY_NAMES[F.id as Body];
        const v = r.impact;
        this.onPilotMessage?.(
          v > TUNING.crashSpeed ? tf("Crashed on {0} at {1} m/s", name, num(v)) : tf("Landed on {0} · {1} m/s", name, num(v, 1)),
        );
        if (v > TUNING.crashSpeed) this.crashed(`${VESSELS[fleet.active].name}: crashed on ${name} at ${v.toFixed(0)} m/s`);
        if (this.pilot.auto !== "none" && this.pilot.auto !== "takeoff") this.pilot.setAuto(this.pilot.auto);
      }
      return t0 + simDt;
    }
    const st0 = fromZamo(cam.r, cam.theta, cam.phi, cam.beta, a, this.nowTime());
    // (the ship's axes as gyroscopes — Fermi–Walker, gyro.ts —, or held on the distant stars)
    const gyro = s.gyroscopes ? [spinFromZamo(st0, a, cam.beta, cam.fwd), spinFromZamo(st0, a, cam.beta, cam.up)] : undefined;
    const res = advanceToMouth(s, st0, simDt, accel, dirZ, this.lens(), gyro);
    this.landed = res.landed;
    this.properTime += res.tau;
    const st = res.st;
    const X1 = blToCartesian(st.r, st.th, st.ph);
    const f1 = sphericalFrame(X1);
    const b1 = toZamo(st, a);
    const vel = add3(f1.er, f1.et, f1.ep, b1);
    if (gyro && !res.stopped) {
      const w1 = (v: Vec3) => add3(f1.er, f1.et, f1.ep, v);
      const fw = unitV(spinToZamo(st, a, b1, gyro[0]!));
      const upG = spinToZamo(st, a, b1, gyro[1]!);
      setHolePose(s, X1, w1(fw), w1(unitV(lin(upG, 1, fw, -dot3(upG, fw)))), vel);
    } else setHolePose(s, X1, w0(cam.fwd), w0(cam.up), vel);
    s.motion = "geodesic";
    this.targetDistance = s.distance;
    return st.t;
  }
  // near the wormhole: straight (geodesic) motion at constant speed, thrust changes γβ
  const m = mouth(s);
  const p = repPose(s);
  const right = cross(p.fwd, p.up);
  // (the thrust over a time dt: γβ changed along the thrust's direction — acc is in the camera
  // frame's rep components here, like p.fwd)
  const thrust = (dt: number) => {
    const v = p.vel;
    if (!(accel > 0)) return v;
    // (a thrust's direction scaled before its length is taken: 1/|acc| of a denormal thrust overflowed to
    // Infinity and NaN'd the step — docs/ERRORS-TO-FIX.md E1)
    const d = acc ? unitOf(acc) : normalize(lin(lin(p.fwd, keys[0], right, keys[1]), 1, p.up, keys[2]));
    if (!d) return v;
    const g = 1 / Math.sqrt(Math.max(1 - (v[0] ** 2 + v[1] ** 2 + v[2] ** 2), 1e-9));
    const U = lin(v, g, d, accel * dt);
    return lin(U, 1 / Math.sqrt(1 + U[0] ** 2 + U[1] ** 2 + U[2] ** 2), U, 0);
  };
  // our universe: the Newtonian pull of the solar system, in sub-steps short against the time it
  // takes to fall towards its nearest body (a warp beyond them: the ship's clock lags the request)
  const t0 = this.nowTime();
  const ours = p.l < -m.w.a && s.system === "gargantua";
  // (our side: the home frame's Cartesian flight — the planner's — down to 12 throat radii, where
  // the Dneg space is flat to 0.4 %; closer, along the metric's geodesics, through the throat)
  if (ours && homeOfPose(m.w, p).r > 12 * m.w.rho) return this.flyHome(p, thrust(simDt), simDt, t0, m.w, !!acc);
  let steps = 1;
  let span = simDt;
  if (ours) {
    const tDyn = ourGravity(m.w, p.l, p.n, t0).tDyn;
    span = Math.min(simDt, this.subCap * 0.01 * tDyn);
    steps = Math.min(Math.max(Math.ceil(span / (0.01 * tDyn)), 1), this.subCap);
  }
  // (the thrust of the time flown, not of the frame asked: a capped warp gave free Δv)
  const mouthStep = (0.08 * radius(m.w, p.l)[0]) / Math.max(Math.hypot(...thrust(span)), 1e-9);
  span = Math.min(span, this.subCap * mouthStep);
  steps = Math.max(steps, Math.ceil(span / mouthStep));
  const drift = driftToGlue(m.w, { ...p, vel: thrust(span) }, t0, span, steps, s.system === "gargantua", m.lGlue, thrust);
  this.properTime += drift.tau;
  setRepPose(s, drift);
  s.motion = "geodesic";
  this.sync();
  return t0 + drift.elapsed;
}

/** Where the craft comes to rest on a body: its body-fixed place — and on a carrier's deck (a platform under it,
 *  within 2 m), its place on the deck's own frame, carried along with it. */
export type Landed = {
  body: string;
  q: Vec3;
  h?: number;
  deck?: { pl: Platform; l: Vec3; cat?: CatStroke };
  /** on the water, afloat (controller/afloat.ts); when it was last asked whether it is [s] */
  sea?: Floating;
  asked?: number;
};
/** A catapult holding the craft (controller/trap.ts): its way on the deck's frame, where the stroke started, run
 *  along it [m] at [m/s] by a pull [m/s²], its length [m]; fired. Held, the engine at full does not roll it off. */
export interface CatStroke {
  dirL: Vec3;
  l0: Vec3;
  s: number;
  v: number;
  a: number;
  len: number;
  fired: boolean;
}
function landedAt(ground: string, X: Vec3, t: number): Landed {
  const q = toBodyFixed(ground, X, t);
  const pu = platformUnder(ground, q, t);
  if (!pu || pu.h > GEAR + 2) return { body: ground, q };
  const qm: Vec3 = [q[0] * M_METRES, q[1] * M_METRES, q[2] * M_METRES];
  return { body: ground, q, deck: { pl: pu.pl, l: pu.pl.toLocal(qm, t) } };
}

/**
 * A craft at rest on its gear set back on it where the ground has moved under it (its relief refined): its legs'
 * heights over the ground against their sag at rest, a plane through them (least squares on the craft's axes — its
 * left, its nose —); off by more than 5 cm, the craft tilted onto it (its top that plane's normal: the camera's
 * axes turned with it) and its height made the legs' at rest. None (null) when it stands as it should.
 */
function seatOnGear(c: CameraController, L: Landed, fwd: Vec3, up: Vec3, t: number): { fwd: Vec3; up: Vec3 } | null {
  const gd = GEARS[fleet.active];
  if (!gd || L.deck || gd.legs.length < 3) return null;
  const S = c.shipMatrix();
  const right = cross(fwd, up);
  const ax = [0, 1, 2].map((i) => unitV(lin(lin(right, S[0]![i]!, up, S[1]![i]!), 1, fwd, S[2]![i]!))) as [Vec3, Vec3, Vec3];
  const X = fromBodyFixed(L.body, L.q, t);
  const pts = gd.legs.map((g) => {
    const P = lin(X, 1, lin(lin(ax[0], g.at[0], ax[1], g.at[1]), 1, ax[2], g.at[2]), 1 / M_METRES);
    return { x: g.at[0], z: g.at[2], h: heightOverGround(L.body, toBodyFixed(L.body, P, t)) + gd.sag * g.stroke };
  });
  if (Math.max(...pts.map((p) => Math.abs(p.h))) < 0.05) return null;
  // (h = a + b x + c z: the legs' excess over their rest; the ground's normal (b, 1, c) on the craft's axes)
  const N = pts.length;
  const m = (f: (p: (typeof pts)[number]) => number) => pts.reduce((s, p) => s + f(p), 0) / N;
  const mx = m((p) => p.x),
    mz = m((p) => p.z),
    mh = m((p) => p.h);
  const Cxx = m((p) => (p.x - mx) ** 2),
    Czz = m((p) => (p.z - mz) ** 2),
    Cxz = m((p) => (p.x - mx) * (p.z - mz));
  const Cxh = m((p) => (p.x - mx) * (p.h - mh)),
    Czh = m((p) => (p.z - mz) * (p.h - mh));
  const det = Cxx * Czz - Cxz * Cxz;
  if (Math.abs(det) < 1e-9) return null;
  const bx = (Cxh * Czz - Czh * Cxz) / det,
    cz = (Czh * Cxx - Cxh * Cxz) / det;
  const a = mh - bx * mx - cz * mz;
  // (turned about the reference point: the turn that takes its top onto the normal — Rodrigues —, the camera's with it)
  const n = unitV(lin(lin(ax[0], bx, ax[1], 1), 1, ax[2], cz));
  const k = cross(ax[1], n);
  const s = Math.hypot(...k),
    co = dot3(ax[1], n);
  const turn = (v: Vec3): Vec3 => {
    if (s < 1e-12) return v;
    const u: Vec3 = [k[0] / s, k[1] / s, k[2] / s];
    return unitV(lin(lin(v, co, cross(u, v), s), 1, u, dot3(u, v) * (1 - co)));
  };
  // (its height: the legs' excess at the reference point taken off)
  L.h = heightOverGround(L.body, L.q) - a;
  return { fwd: turn(fwd), up: turn(up) };
}

/**
 * Our universe far from the mouth (flat): velocity Verlet in the home frame's Cartesian
 * coordinates, the attitude fixed against the stars; a body met: the ship rests on it.
 */
function flyHome(this: CameraController, p: ReturnType<typeof repPose>, vRep: Vec3, simDt: number, t0: number, w: Dneg, flown = false) {
  const s = this.s;
  let X = homeOf(w, p.l, p.n);
  let V = repToHomeVec(w, p.l, p.n, vRep);
  let fwd = repToHomeVec(w, p.l, p.n, p.fwd);
  let up = repToHomeVec(w, p.l, p.n, p.up);
  // (this frame's thrust: the velocity change the engines made before the fall)
  const dvT = sub3(V, repToHomeVec(w, p.l, p.n, p.vel));
  // on the ground: carried by the turning body, until the engine lifts the ship
  if (this.ourLanded?.deck) {
    // on a carrier's deck: carried by it — its place, its attitude, its velocity the deck's —, until the engine lifts
    // the craft or pushes it along
    const L = this.ourLanded;
    const Dk = L.deck!;
    const A0 = bodyAxes(solarBody(L.body)!, t0);
    const homeDir = (v: Vec3): Vec3 => [0, 1, 2].map((i) => v[0] * A0[0]![i]! + v[1] * A0[1]![i]! + v[2] * A0[2]![i]!) as Vec3;
    const at = (tq: number) => {
      const qm = Dk.pl.toFixed(Dk.l, tq);
      const q: Vec3 = [qm[0] / M_METRES, qm[1] / M_METRES, qm[2] / M_METRES];
      const Xq = fromBodyFixed(L.body, q, tq);
      const u = Dk.pl.under(qm, tq);
      const v = u ? homeDir(u.v) : ([0, 0, 0] as Vec3);
      return { q, Xq, V: lin(groundVelocity(L.body, Xq, tq), 1, v, 1 / C_MPS) };
    };
    const now = at(t0);
    // (the deck's normal)
    const upL = homeDir(Dk.pl.dirToFixed([0, 1, 0], t0));
    const gSurf = OUR_BODIES.find((q) => q.id === L.body)!.mass / Math.hypot(...sub3(now.Xq, ourState(L.body, t0).pos)) ** 2;
    const along = Math.hypot(...lin(dvT, 1, upL, -dot3(dvT, upL)));
    const rolls = flown && VESSELS[fleet.active].lands && along > 0.02 * gSurf * simDt;
    // (on a catapult: held by its shuttle — the engine at full does not roll it; fired, run along its stroke)
    const cat = Dk.cat;
    if (!cat && (dot3(dvT, upL) > gSurf * simDt * 1.001 || rolls)) {
      this.ourLanded = null;
      this.landed = false;
      X = now.Xq;
      V = lin(now.V, 1, dvT, 1);
      if (!(rolls && dot3(dvT, upL) <= gSurf * simDt * 1.001))
        this.onPilotMessage?.(tf("Lift-off from {0}", tf(BODY_NAMES[L.body as Body])));
    } else {
      const t1 = t0 + simDt;
      if (cat?.fired) {
        cat.v += cat.a * simDt * (M_METRES / C_MPS);
        cat.s = Math.min(cat.s + cat.v * simDt * (M_METRES / C_MPS), cat.len);
        Dk.l = [0, 1, 2].map((i) => cat.l0[i]! + cat.dirL[i]! * cat.s) as Vec3;
      }
      const next = at(t1);
      const A1 = bodyAxes(solarBody(L.body)!, t1);
      const home1 = (v: Vec3): Vec3 => [0, 1, 2].map((i) => v[0] * A1[0]![i]! + v[1] * A1[1]![i]! + v[2] * A1[2]![i]!) as Vec3;
      // (the attitude — the camera's, the craft drawn on it — turns with the deck from this frame's to the next:
      // carried, as the ground's turn carries it, not set — the views' rig moves the camera about the craft)
      const fixed0 = (d: Vec3): Vec3 => [dot3(d, A0[0] as Vec3), dot3(d, A0[1] as Vec3), dot3(d, A0[2] as Vec3)];
      const carry = (d: Vec3) => unitV(home1(Dk.pl.dirToFixed(Dk.pl.dirToLocal(fixed0(d), t0), t1)));
      L.q = next.q;
      this.properTime += simDt;
      // (the stroke's speed along the deck, on the deck's own; at its end the shuttle lets go: flying)
      const Vc = cat?.fired ? lin(next.V, 1, home1(Dk.pl.dirToFixed(cat.dirL, t1)), cat.v / C_MPS) : next.V;
      setHomePose(s, next.Xq, carry(fwd), carry(up), Vc);
      s.motion = "geodesic";
      this.landed = true;
      if (cat?.fired && cat.s >= cat.len) {
        this.ourLanded = null;
        this.landed = false;
        this.rolling = null;
        this.offGround = t1;
        this.onCatEnd?.(cat.v);
      }
      this.sync();
      return t1;
    }
  } else if (this.ourLanded) {
    const L = this.ourLanded;
    const b = OUR_BODIES.find((q) => q.id === L.body)!;
    // (on the water: it rides it, or its engine lifts it off)
    const W = flown ? seaFrame(this, L, fwd, up, dvT, t0, simDt) : null;
    if (W?.on) {
      this.properTime += simDt;
      setHomePose(s, W.X, W.fwd, W.up, W.V);
      s.motion = "geodesic";
      this.landed = true;
      this.sync();
      return t0 + simDt;
    }
    // (standing on its gear: each leg kept on the ground as it comes — the relief's tiles refined under a craft set
    // down on their first heights, an apron's roofs and bridges smoothed in them, left an A320 parked at a stand a
    // wheel a metre in the ground, the other in the air: let go by its tug, flung onto its side)
    if (!W && !this.onBelly && flown && VESSELS[fleet.active].lands) {
      const r = seatOnGear(this, L, fwd, up, t0);
      if (r) {
        fwd = r.fwd;
        up = r.up;
      }
    }
    // (on the ground as it is known now: a scene placed before the Earth's relief was read back
    // stood at its sphere, inside the mountain — raised onto it once the heights are in)
    const qr = Math.hypot(...L.q);
    // (to 5 cm: the gear's stroke is 0.45 m — set a metre low, as 1 m allowed with the old 6 m legs, the
    // Ranger sat on its bottomed oleos and was flung up as it moved off — PLAN-COCKPIT K4b)
    // (on its belly — gear up —: its belly on the ground, not its gear's height)
    // (set down on a slope: its own height — each wheel on the ground —, kept as the ground comes)
    const off = (this.onBelly ? 0 : (L.h ?? GEAR)) - heightOverGround(L.body, L.q);
    if (Math.abs(off) > 0.05) {
      const k = 1 + off / M_METRES / qr;
      L.q = [L.q[0] * k, L.q[1] * k, L.q[2] * k];
    }
    const Xg = fromBodyFixed(L.body, L.q, t0);
    const upL = figureUp(L.body, Xg, t0);
    const gSurf = b.mass / Math.hypot(...sub3(Xg, ourState(L.body, t0).pos)) ** 2;
    // (pushed along the ground past the wheels' resistance: rolling)
    const along = Math.hypot(...lin(dvT, 1, upL, -dot3(dvT, upL)));
    const rolls = flown && VESSELS[fleet.active].lands && along > 0.02 * gSurf * simDt;
    if (W) {
      this.ourLanded = null;
      this.landed = false;
      X = W.X;
      V = W.V;
    } else if (dot3(dvT, upL) > gSurf * simDt * 1.001 || rolls) {
      this.ourLanded = null;
      this.landed = false;
      X = Xg;
      V = lin(groundVelocity(L.body, Xg, t0), 1, dvT, 1);
      if (rolls && dot3(dvT, upL) <= gSurf * simDt * 1.001) this.rolling = { body: L.body };
      else this.onPilotMessage?.(tf("Lift-off from {0}", tf(BODY_NAMES[L.body as Body])));
    } else {
      const t1 = t0 + simDt;
      const X1 = fromBodyFixed(L.body, L.q, t1);
      // (the attitude turns with the ground)
      const ang = spinRate(L.body) * simDt;
      const ax = unitV(spinAxis(L.body, t0));
      this.properTime += simDt;
      setHomePose(s, X1, unitV(rotateAbout(fwd, ax, ang)), unitV(rotateAbout(up, ax, ang)), groundVelocity(L.body, X1, t1));
      s.motion = "geodesic";
      this.landed = true;
      this.sync();
      return t1;
    }
  }
  // the ground under the ship: the body of the sphere of influence, if solid (its air: drag)
  const ref = referenceBody(X, t0);
  const ground = solidBody(ref) ? ref : null;
  const atm = ref !== "sun" ? solarBody(ref)?.atmosphere : undefined;
  // (a giant's air only within it: its sphere of influence tens of millions of km wide — the vacuum's steps outside)
  const airy = !!atm && flown && (!!ground || altitudeOver(ref, X, t0) < 1.5 * airTop(atm));
  let g = gravityHome(X, t0, V);
  // (the flown craft's own aerodynamics — its attitude, its configuration — in the home frame)
  const right = cross(fwd, up);
  const S = this.shipMatrix();
  const axes = [0, 1, 2].map((i) => unitV(lin(lin(right, S[0]![i]!, up, S[1]![i]!), 1, fwd, S[2]![i]!))) as [Vec3, Vec3, Vec3];
  const aero = airy ? this.airFlight.forceFn(atm, ref, fleet.massProps().mass, axes, this.spinPhysical()) : null;
  const kA = M_METRES / C_MPS ** 2;
  let aAir = 0;
  // the landing gear (gear.ts): the flown craft's legs on a solid ground — springs and dampers along the
  // ground's normal, tyres, brakes —; its torque turns the craft after the frame (this.gearDw)
  // (the gear not down and locked — up, or in transit —: the belly's skids, scraping — PLAN-COCKPIT K4b)
  // (over the water, low: no ground there for its wheels — its hull meets the sea, controller/afloat.ts)
  const sea = flown && ground === "earth" ? seaUnder(X, t0, gearHeight(ground, X, t0)) : null;
  if (sea && this.rolling) this.rolling = this.rollSite = null;
  const lands = flown && ground && VESSELS[fleet.active].lands && !sea;
  const belly = lands && this.gearExt < 1 ? BELLY[fleet.active] : undefined;
  const gdef = lands ? (belly ?? GEARS[fleet.active]) : undefined;
  // (the reference point found this far in the ground: set on it — on the belly it is the gear's whole height lower)
  const deep = belly ? -GEAR - 0.4 : -1.5;
  const mass = fleet.massProps().mass;
  const secM = M_METRES / C_MPS;
  const Iw = gdef ? worldTensor(fleet.massProps().I, axes) : null;
  // (the centre of mass, from the reference point: the gear's torque about it)
  const comB = fleet.massProps().com;
  const comW = (): Vec3 => lin(lin(axes[0], comB[0], axes[1], comB[1]), 1, axes[2], comB[2]);
  const IwInv = Iw ? inv3(Iw) : null;
  // (the gear's change of the craft's turn over the frame; on the gear, the whole turn is integrated here)
  let gearDw: Vec3 = [0, 0, 0];
  const turnAll = !!gdef && this.turnOnGear;
  let gearOut: GearOut | null = null;
  // (the wheel brakes, the engine idle, once every wheel is down — the nose wheel lowered first: braked
  // on the mains alone at speed, the craft would slam its nose down)
  const allDown = !!gdef && this.gearLast?.contact === gdef.legs.length;
  // (and the pedals' toe brakes, as hard as pressed — PLAN-HOTAS)
  // (the A320: its autobrake's pressure — src/a320/fcs.ts —, the levers at idle braking as the others' with it off)
  const ab = fleet.active === "a320" ? this.a320 : null;
  // (pushed back by its tug: not braked at idle — controller/a320ground.ts)
  const pushed = !!ab && !!this.a320PushOut && this.a320Push?.phase !== "idle";
  const idleBrake =
    this.pilot.throttle <= 0 && this.pilot.auto === "none" && allDown && !pushed && !(ab && this.a320Reverse > 0)
      ? (ab?.idleBrakes ?? 1)
      : 0;
  // (its parking brake set, its chocks: braked hard)
  const park = ab && (this.a320Park || this.a320Ground?.chocked) ? 1 : 0;
  // (the A320's brakes by its hydraulics: the green's normal ones, the yellow's alternate without the anti-skid — some
  // 60 % —, none without either; the parking brake on its accumulator; the nose wheel steered by the yellow —
  // failures.ts surfacesPowered)
  const pw = ab ? this.a320Pw : null;
  // (the Shuttle's by its three hydraulic systems — controller/orbiter.ts)
  const sh = fleet.active === "shuttle" ? this.orbiter.effects : null;
  const brakeK = sh ? sh.brakes : !pw || pw.brakes.normal ? 1 : pw.brakes.altn ? 0.6 : 0;
  const brake = Math.max(brakeK * Math.max(idleBrake, allDown ? this.toeBrake : 0, ab && allDown ? ab.brake : 0), park);
  const steer = (pw && !pw.nws) || (sh && !sh.steer) ? 0 : this.noseSteer;
  // (the craft's turn in the home frame: the camera's basis — right = fwd × up — is left-handed there,
  // the pilot's rates turn the other way: ω = −Σ ωᵢ axisᵢ [rad/s])
  const wWorld = (): Vec3 =>
    lin(
      lin(axes[0], -(this.pilot.omega[0] + gearDw[0]), axes[1], -(this.pilot.omega[1] + gearDw[1])),
      1,
      axes[2],
      -(this.pilot.omega[2] + gearDw[2]),
    );
  const gearAt = (Xq: Vec3, Vq: Vec3, tq: number): Vec3 => {
    if (!gdef || !ground) return [0, 0, 0];
    // (cheap far off: the legs reach some metres below the reference point)
    // (and deep in it — the relief come in over the craft between two frames —: no spring past its stop, metres
    // down, flinging it out at Mach 40 to burn; the step sets it on the ground — below, "found deep in the ground")
    const gh = gearHeight(ground, Xq, tq);
    if (gh > 12 || gh < deep) {
      gearOut = null;
      return [0, 0, 0];
    }
    const gv = groundVelocity(ground, Xq, tq);
    const Vrel = sub3(Vq, gv);
    gearOut = gearForces(
      gdef,
      { mass, X: [0, 0, 0], V: [Vrel[0] * C_MPS, Vrel[1] * C_MPS, Vrel[2] * C_MPS], axes, w: wWorld(), brake, steer, com: comW() },
      groundUnder(ground, Xq, tq),
    );
    return lin(gearOut.F, kA / mass, gearOut.F, 0);
  };
  const accAt = (Xq: Vec3, Vq: Vec3, tq: number, gq: typeof g) => {
    // (an arresting wire caught: its pull along the deck — controller/trap.ts —, with the gear's)
    const aW = this.trapWire ? this.trapAccel(Xq, Vq, tq) : null;
    const aG = aW ? lin(gearAt(Xq, Vq, tq), 1, aW, kA) : gearAt(Xq, Vq, tq);
    if (!aero) return lin(gq.acc, 1, aG, 1);
    // (a giant's air at its level — PLAN-GEANTES-VOLUME V4: its isobars closer at the poles)
    const h = airLevelOver(ref, Xq, tq);
    // (the wing's height over the ground: its ground effect — the reference point is the gear's height up)
    this.airFlight.cfg.agl = ground ? gearHeight(ground, Xq, tq) + GEAR : undefined;
    // (the air's own motion: the wind — the craft flies through the air, not over the ground)
    const vg = sub3(Vq, groundVelocity(ref, Xq, tq));
    const va = this.windHome ? sub3(vg, this.windHome) : vg;
    const f = aero(h, [va[0] * C_MPS, va[1] * C_MPS, va[2] * C_MPS]);
    const a: Vec3 = [f[0] * kA, f[1] * kA, f[2] * kA];
    aAir = Math.hypot(...a) / (Math.hypot(...va) + 1e-30);
    return lin(lin(gq.acc, 1, a, 1), 1, aG, 1);
  };
  // steps: a small part of the fall time; near the ground, of the time to reach it
  const stepOf = () => {
    // (fourth order in the vacuum: longer steps — the map's prediction's own)
    let dt = airy ? 0.01 * g.tDyn : symmetricStep(0.025, g.tDyn, g.tDot);
    if (ground || airy) {
      // (a solid world's ground: a small part of the time to reach it; a giant has none)
      if (ground) {
        const h = Math.max(gearHeight(ref, X, t), 0) / M_METRES;
        const vr = Math.hypot(...sub3(V, groundVelocity(ref, X, t))) + 1e-12;
        dt = Math.min(dt, Math.max((0.1 * h) / vr, 2e-4));
      }
      // (a small part of the time the air takes to change the speed)
      if (aAir > 0) dt = Math.min(dt, Math.max(0.05 / aAir, 1e-6));
      // (on the gear, or about to be: steps of 4 ms — its springs' few hertz; a giant's signed height under its 1 bar is no
      // gear's: its steps the air's — once 4 ms under it, a time warp's frame millions of them, the page hung)
      if (gdef && ground && gearHeight(ref, X, t) < 12) dt = Math.min(dt, 0.004 / secM);
    }
    return dt;
  };
  let t = t0;
  const tEnd = t0 + simDt;
  // on rails: a stable orbit, the engine off, a frame a good part of a turn — Kepler's orbit
  // around the body, carried along with it (as KSP's time warp)
  const rails = Math.hypot(...dvT) < 1e-15 ? this.stableOrbit(X, V, t0) : null;
  if (rails && simDt > 0.02 * rails.period) {
    // (the fleet's craft coast so too: our-coast.ts)
    ({ X, V } = railsCoast(rails, X, V, t0, simDt));
    this.properTime += simDt * Math.sqrt(Math.max(1 - dot3(V, V), 0));
    setHomePose(s, X, unitV(fwd), unitV(up), V);
    s.motion = "geodesic";
    this.sync();
    return tEnd;
  }
  let a = accAt(X, V, t, g);
  let touched: { speed: number; vh?: number; wheels?: boolean; gear?: "landed" | "hard" | "crashed" | "tipped" | "hull" | "belly" } | null =
    null;
  for (let i = 0; i < this.subCap && t < tEnd - 1e-12; i++) {
    // (the velocity before this step: a touchdown is judged by the sink it came down with, not by what
    // the springs gave back within it)
    const Vin = V;
    // (the step the clock can take: t is counted from 2067 in M — in 2026, 40 years off, a double resolves it to ~0.1 µs, and each
    // 4 ms sub-step on the gear moved the clock by a rounded step while the craft moved by the exact one — 14 µs a second lost,
    // the craft slipping 0.42 m/s against the Earth carried on its orbit at 29.8 km/s: an A320 rolling 8 m off Edwards's axis by
    // its rotation, its tyres feeling nothing — Sam, 16 Nov 2026. The craft moved by the step the clock really took)
    const want = Math.min(stepOf(), tEnd - t);
    const dt = t + want - t;
    // (in the vacuum, clear of the ground: Yoshida's fourth-order composition — the planner's
    // integrator; the flight follows its plans over months)
    let last = dt;
    const tn = t + dt;
    if (!airy && dt > CRUISE_STEP) {
      // (across the planets, at a high warp: about the Sun, as the map's path — cruise.ts)
      ({ X, V } = cruiseStep(X, V, t, tn, a, (x, v, tq) => gravityHome(x, tq, v).acc));
      t = tn;
      last = 0;
    } else if (!airy && !(ground && gearHeight(ground, X, t) < 1e5)) {
      for (const w of YOSHIDA.slice(0, 2)) {
        const h = w * dt;
        V = lin(V, 1, a, h / 2);
        X = lin(X, 1, V, h);
        t += h;
        g = gravityHome(X, t, V);
        a = g.acc;
        V = lin(V, 1, a, h / 2);
      }
      const h = YOSHIDA[2]! * dt;
      V = lin(V, 1, a, h / 2);
      X = lin(X, 1, V, h);
      t = tn;
      last = h;
      // (the thermosphere, above the flight's air: its drag a small kick each step — an orbit decays)
      if (atm) V = lin(V, 1, dragAccel(ref, X, V, t), dt);
    } else {
      V = lin(V, 1, a, dt / 2);
      X = lin(X, 1, V, dt);
      t = tn;
    }
    g = gravityHome(X, t, V);
    // (found deep in the ground — a scene placed before the relief was known, the relief come in under
    // it —: set on it, its fall stopped, no spring flung from metres down)
    // (on the belly the reference point is down to the ground: the gear's whole height lower)
    if (gdef && ground && gearHeight(ground, X, t) < deep) {
      const n = unitV(sub3(X, ourState(ground, t).pos));
      X = lin(X, 1, n, -gearHeight(ground, X, t) / M_METRES);
      const vr = sub3(V, groundVelocity(ground, X, t));
      // (flown into it, not on its legs — the nose or the tail first, the legs never touching —: the hull
      // struck the ground, a crash; it was once set on it and left standing on its tail, never landed)
      const sink = -dot3(vr, n) * C_MPS;
      if (sink > 0.5) {
        touched = { speed: sink, vh: Math.hypot(...lin(vr, 1, n, -dot3(vr, n))) * C_MPS, gear: "hull" };
        V = groundVelocity(ground, X, t);
        this.ourLanded = landedAt(ground, X, t);
        break;
      }
      if (dot3(vr, n) < 0) V = lin(V, 1, n, -dot3(vr, n));
    }
    // rolling on the ground (no gear of its own: held on it, the wheels' friction along it, the tyres'
    // grip across — a gear's craft is on its springs, below)
    if (sea) {
      const Vr = sub3(V, groundVelocity("earth", X, t));
      if (meets(X, Vr, gearHeight("earth", X, t), t)) {
        this.ourLanded = meetWater(this, sea, X, Vr, unitV(fwd), unitV(up), t);
        V = groundVelocity("earth", X, t);
        break;
      }
    } else if (!gdef && this.rolling && ground === this.rolling.body) {
      const P = ourState(ground, t).pos;
      const n = unitV(sub3(X, P));
      const gv = groundVelocity(ground, X, t);
      let vr = sub3(V, gv);
      const vn = dot3(vr, n);
      // (pressed on it: the weight less the lift and the turn of the ground's curve)
      const aNow = accAt(X, V, t, g);
      const vt = lin(vr, 1, n, -vn);
      const press = -dot3(aNow, n) - dot3(vt, vt) / Math.hypot(...sub3(X, P)) + dot3(dvT, n) * (-1 / simDt);
      if (press <= 0 && vn >= 0) {
        this.rolling = null;
        this.rollSite = null;
        this.onPilotMessage?.(tf("Airborne · {0}", unitsOf(this.s.units).fSpd(Math.hypot(...vt) * C_MPS)));
      } else {
        X = lin(X, 1, n, -gearHeight(ground, X, t) / M_METRES);
        vr = vt;
        const sp = Math.hypot(...vr);
        if (sp > 0) {
          // (rolling 0.015, braking 0.3 with the engine at idle; across: the tyres, 0.6)
          const side = unitV(lin(axes[0], 1, n, -dot3(axes[0], n)));
          const vs = dot3(vr, side);
          const fl = Math.max(press, 0) * dt;
          const mu = 0.015 + (this.pilot.throttle <= 0 && this.pilot.auto === "none" ? 0.3 : 0);
          const vsN = Math.sign(vs) * Math.max(Math.abs(vs) - 0.6 * fl, 0);
          let va = lin(vr, 1, side, vsN - vs);
          const sa = Math.hypot(...va);
          if (sa > 0) va = lin(va, Math.max(sa - mu * fl, 0) / sa, va, 0);
          vr = va;
        }
        V = lin(gv, 1, vr, 1);
        // (at rest, the engine idle: standing)
        if (Math.hypot(...vr) * C_MPS < 0.05 && this.pilot.throttle <= 0) {
          this.rolling = null;
          this.rollSite = null;
          this.ourLanded = landedAt(ground, X, t);
          V = gv;
          break;
        }
      }
    }
    // touchdown on a solid ground — coming down onto it (just lifted off, the gear a few mm up and
    // the home ↔ rep round trip as fine as that: climbing, it is no landing)
    else if (
      !gdef &&
      ground &&
      gearHeight(ground, X, t) < 0 &&
      dot3(sub3(V, groundVelocity(ground, X, t)), sub3(X, ourState(ground, t).pos)) < 0
    ) {
      const gv = groundVelocity(ground, X, t);
      const P = ourState(ground, t).pos;
      const n = unitV(sub3(X, P));
      const vr = sub3(V, gv);
      const vn = dot3(vr, n) * C_MPS;
      const vh = Math.hypot(...lin(vr, 1, n, -dot3(vr, n))) * C_MPS;
      // (on its wheels: belly down, wings level enough, not too fast — the vertical speed is the crash)
      const level = dot3(axes[1], n) > Math.cos((25 * Math.PI) / 180);
      const wheels = flown && VESSELS[fleet.active].lands && level && vh > 0.5 && vh < 220;
      touched = { speed: wheels ? -vn : Math.hypot(vn, vh), vh, wheels };
      if (wheels && -vn <= TUNING.crashSpeed) {
        X = lin(X, 1, n, -gearHeight(ground, X, t) / M_METRES);
        V = lin(gv, 1, vr, 1);
        V = lin(V, 1, n, -dot3(vr, n));
        this.rolling = { body: ground };
        continue;
      }
      // (resting on the relief, the gear on it)
      X = lin(X, 1, n, -gearHeight(ground, X, t) / M_METRES);
      V = gv;
      this.ourLanded = landedAt(ground, X, t);
      break;
    }
    // (within a solid body's mean figure is no surface: its ground is its relief — a mare, a crater, a
    // basin under it (the Moon's Tranquility 2 km, Jezero 2.6 km): the gear stands on that, not on the
    // sphere it once stopped on in mid-air)
    if (g.inside && g.inside !== ground) {
      // (into a body with no ground to stand on: resting on its surface, moving with it — a giant's deep floor, ~1 400 km
      // under its 1 bar: its clouds flown through — P11 D5; once its 1 bar sphere, 171 km over its clouds at 12° S —, on
      // its flattened figure: its equatorial sphere stood ~3 900 km over Jupiter's poles' clouds — D1c)
      const b = ourState(g.inside, t);
      const d = lin(X, 1, b.pos, -1);
      const dl = Math.hypot(...d);
      const r = deepFloorR(g.inside, OUR_BODIES.find((q) => q.id === g.inside)!.radius, dot3(d, poleOfDate(g.inside, t)) / dl);
      X = lin(b.pos, 1, d, (r * 1.0000001) / dl);
      V = b.vel;
      break;
    }
    a = accAt(X, V, t, g);
    V = lin(V, 1, a, last / 2);
    const sp = Math.hypot(...V);
    if (sp > 0.999) V = lin(V, 0.999 / sp, V, 0);
    // the gear's events: its torque turning the craft, the touchdown judged, a tip-over, at rest, airborne
    if (gdef && ground) {
      const o = gearOut as GearOut | null;
      if (o && o.contact > 0) {
        const al = mulM3(IwInv!, o.M);
        const dtSec = last * secM;
        gearDw = [0, 1, 2].map((i) => gearDw[i]! - dot3(al, axes[i]!) * dtSec) as Vec3;
        // (and the craft turned within the frame — its legs' compression answering its turn: a frame's
        // impulse on a frozen attitude would fling it; on the gear, its whole turn, the pilot's too)
        const wt: Vec3 = turnAll
          ? [this.pilot.omega[0] + gearDw[0], this.pilot.omega[1] + gearDw[1], this.pilot.omega[2] + gearDw[2]]
          : gearDw;
        const wg = lin(lin(axes[0], -wt[0], axes[1], -wt[1]), 1, axes[2], -wt[2]);
        const ang = Math.hypot(...wg) * dtSec;
        if (ang > 1e-12) {
          const k = unitV(wg);
          fwd = rotateAbout(fwd, k, ang);
          up = rotateAbout(up, k, ang);
          for (let j = 0; j < 3; j++) axes[j] = rotateAbout(axes[j]!, k, ang);
        }
        const n = unitV(sub3(X, ourState(ground, t).pos));
        const gv = groundVelocity(ground, X, t);
        const vr = sub3(V, gv);
        if (!this.rolling) {
          const vin = sub3(Vin, gv);
          const sink = -dot3(vin, n) * C_MPS;
          const vh = Math.hypot(...lin(vin, 1, n, -dot3(vin, n))) * C_MPS;
          // (the F-35C's gear a carrier's: built for some 7.6 m/s down — the deck met without a flare)
          const crash = fleet.active === "f35" && f35Variant() === "C" ? Math.max(TUNING.crashSpeed, 8) : TUNING.crashSpeed;
          const verdict = touchdownVerdict(sink, crash, s.gearForgiving);
          // (back on the gear within half a second of leaving it, gently — a leg lifted for a sub-step as the
          // craft turns onto its other legs, a tyre's skip —: the same touchdown, not a new one said)
          const rebound = verdict === "landed" && (t - this.offGround) * secM < 0.5;
          // (on the belly: a landing on it, the hull scraped — or a crash past the crash speed)
          if (!rebound) touched = { speed: sink, vh, wheels: !belly, gear: belly && verdict !== "crashed" ? "belly" : verdict };
          if (verdict === "crashed") {
            X = lin(X, 1, n, -gearHeight(ground, X, t) / M_METRES);
            V = gv;
            this.ourLanded = landedAt(ground, X, t);
            break;
          }
          this.rolling = { body: ground };
          if (!rebound) this.rollSince = t;
          // (the ground spoilers out at the touchdown itself — the lift dumped before any bounce)
          // (the A320's: armed, or its reversers — src/a320/spoilers.ts)
          if (this.pilot.throttle <= 0 && (fleet.active !== "a320" || this.a320Splr !== "off")) this.groundSpoilers = true;
        } else if (tippedOver(gdef, axes[1], n)) {
          touched = { speed: Math.hypot(...vr) * C_MPS, wheels: true, gear: "tipped" };
          V = gv;
          this.rolling = null;
          this.ourLanded = landedAt(ground, X, t);
          break;
        }
        // (at rest on all its legs, the engine idle, not turning: standing — carried by the ground)
        // (judged in the ground's plane — with a sink bounded: the legs hold the craft on the ground each step but leave its velocity a
        // steady few tenths of a m/s down (after an ILS rollout: −0.29 m/s), which the 3D test never let under 0.05 — the craft never at
        // rest, its position re-set on the ground each step turning that sink into a slide of 0.27 m/s, brakes on, the pilot unable to get
        // out: PLAN-J6 J6-3, 15 Nov 2026)
        const vrN = dot3(vr, n) * C_MPS;
        const vrT = Math.hypot(...lin(vr, 1, n, -dot3(vr, n))) * C_MPS;
        const still = vrT < 0.05 && Math.abs(vrN) < 0.5 && Math.hypot(...wWorld()) < 0.003;
        // (on the belly, its underside not flat: still on two skids is at rest)
        // (the A320's tug pushing: not at rest — its pull a centimetre a second each frame from a stand —
        // controller/a320ground.ts)
        const towing = fleet.active === "a320" && (this.a320PushOut?.accel ?? 0) !== 0;
        if (o.contact >= (belly ? 2 : gdef.legs.length) && still && this.pilot.throttle <= 0 && !towing) {
          this.rolling = null;
          this.rollSite = null;
          this.ourLanded = landedAt(ground, X, t);
          V = gv;
          gearDw = [0, 0, 0];
          this.pilot.omega = [0, 0, 0];
          break;
        }
      } else if (this.rolling && (!o || o.contact === 0)) {
        // (off the ground: a bounce says nothing — two seconds on the wheels first —, a lift-off its speed)
        const vt = sub3(V, groundVelocity(ground, X, t));
        const spd = Math.hypot(...vt) * C_MPS;
        if (spd > 20 && (t - this.rollSince) * secM > 2) this.onPilotMessage?.(tf("Airborne · {0}", unitsOf(this.s.units).fSpd(spd)));
        this.offGround = t;
        this.rolling = null;
        // (the rollout's runway kept: a tyre's skip back on the wheels — the same touchdown — steers on
        // along it; dropped, a gentle touchdown's skip left the craft rolling straight off the axis, 60 m.
        // Used on the wheels only, set anew at the next touchdown said)
      }
    }
  }
  // (the gear's torque, over the frame: the pilot's rates turned by it after the flight; its last state,
  // for the displays — each leg's load and compression)
  this.gearDw = gdef ? gearDw : null;
  this.gearLast = gdef ? (gearOut as GearOut | null) : null;
  // (the frame's thrust went in whole before the fall; when the sub-steps ran out short of the
  // frame — the ship's clock lagging a warp — only the part flown counts, as for the propellant)
  if (t < tEnd - 1e-12 && !touched && !this.ourLanded && !g.inside) V = lin(V, 1, dvT, (t - t0) / simDt - 1);
  const speed = Math.hypot(...V);
  this.properTime += (t - t0) * Math.sqrt(Math.max(1 - speed * speed, 0));
  setHomePose(s, X, unitV(fwd), unitV(up), V);
  s.motion = "geodesic";
  this.sync();
  // (the touchdown, for whoever marks it — a challenge's judge: controller/challenge.ts)
  if (touched)
    this.lastTouch = { n: (this.lastTouch?.n ?? 0) + 1, sink: touched.speed, along: touched.vh ?? 0, gear: touched.gear ?? "hull" };
  if (touched?.gear) {
    // the gear's verdict (gear.ts): landed, a hard landing that damaged it, a collapse, tipped over
    this.landed = true;
    const name = BODY_NAMES[ground as Body];
    const craft = VESSELS[fleet.active].name;
    const v = unitsOf(this.s.units).fVs(touched.speed);
    const nameT = tf(name);
    if (touched.gear === "landed")
      this.onPilotMessage?.(tf("Touchdown on {0} · {1} down, {2} along", nameT, v, unitsOf(this.s.units).fSpd(touched.vh!)));
    else if (touched.gear === "hard") this.onPilotMessage?.(tf("Hard landing on {0} · {1} down — the gear damaged", nameT, v));
    else if (touched.gear === "belly") {
      // (gear up: on the belly, sliding to a stop — the gear stays in, jammed)
      this.onBelly = true;
      this.onPilotMessage?.(tf("Belly landing on {0} · {1} down — gear up, the hull scraped", nameT, v));
    }
    if (touched.gear === "landed" || touched.gear === "hard" || touched.gear === "belly")
      this.reportLanding(name, touched.gear === "landed" ? "landed" : "hard", touched.speed, touched.vh ?? 0);
    else {
      const nav = this.ourNav(cameraFrame(s));
      if (nav && touched.gear === "crashed") this.levelShip(nav.radial);
      const why =
        touched.gear === "tipped"
          ? tf("{0}: tipped over on {1}", craft, name)
          : touched.gear === "hull"
            ? tf("{0}: crashed into {1} at {2}, off its gear", craft, nameT, unitsOf(this.s.units).fSpd(touched.speed))
            : tf("{0}: the gear collapsed on {1} at {2}", craft, nameT, unitsOf(this.s.units).fSpd(touched.speed));
      this.onPilotMessage?.(why);
      this.crashed(why);
    }
    // (the wheels touched — rolling still at the frame's end or skipped back up within it: a gentle touchdown
    // into a head wind skims; asked rolling, the runway was lost there while the autopilot handed over, and
    // the rollout ran 25 m off the axis two times in three —; back on the wheels after the skip, the same
    // touchdown's runway steered on along)
    const ok = touched.gear !== "crashed" && touched.gear !== "tipped";
    this.rollSite = ok && this.pilot.auto === "entry" && this.entryRun?.site?.runway ? this.entryRun.site : ok ? this.rollSite : null;
    if (this.pilot.auto !== "none" && this.pilot.auto !== "takeoff") this.pilot.setAuto(this.pilot.auto);
  } else if (touched) {
    this.landed = true;
    const name = BODY_NAMES[ground as Body];
    const v = touched.speed;
    if (touched.wheels && this.rolling) {
      this.onPilotMessage?.(
        tf("Touchdown on {0} · {1} down, {2} along", tf(name), unitsOf(this.s.units).fVs(v), unitsOf(this.s.units).fSpd(touched.vh!)),
      );
      this.reportLanding(name, "landed", v, touched.vh ?? 0);
    } else {
      const nav = this.ourNav(cameraFrame(s));
      if (nav) this.levelShip(nav.radial);
      this.onPilotMessage?.(
        v > TUNING.crashSpeed ? tf("Crashed on {0} at {1} m/s", name, num(v)) : tf("Landed on {0} · {1} m/s", name, num(v, 1)),
      );
      if (v > TUNING.crashSpeed) this.crashed(`${VESSELS[fleet.active].name}: crashed on ${name} at ${v.toFixed(0)} m/s`);
    }
    // (the entry's glide down on its runway: the rollout steered along it)
    // (the wheels touched, rolling or skipped back up: the touchdown's runway kept, as above)
    const ok = !!touched.wheels;
    this.rollSite = ok && this.pilot.auto === "entry" && this.entryRun?.site?.runway ? this.entryRun.site : ok ? this.rollSite : null;
    if (this.pilot.auto !== "none" && this.pilot.auto !== "takeoff") this.pilot.setAuto(this.pilot.auto);
  }
  if (flown) this.landed = !!this.rolling || !!this.ourLanded;
  return t;
}

/**
 * The ship's orbit round the body of its sphere of influence, when it is one to put on rails: bound,
 * its periapsis clear of the ground and of 30 scale heights of air, its apoapsis well inside the
 * sphere (the other bodies' pulls a small part of it). Null otherwise.
 */
function stableOrbit(this: CameraController, X: Vec3, V: Vec3, t: number) {
  return stableOrbitOf(X, V, t);
}

/**
 * Our universe, near a solid body or in its air: the landing figures (ground-relative), as near the
 * hole — height of the gear, vertical and horizontal speeds, local gravity, thrust / weight, the
 * air's density, the re-entry glow's heat flux ρ v³.
 */
function ourSurfaceInfo(this: CameraController) {
  const nav = this.ourNav(cameraFrame(this.s));
  if (!nav || nav.ref === "sun") return null;
  const id = nav.ref;
  const sb = solarBody(id)!;
  const alt = gearHeight(id, nav.X, nav.t);
  const solid = solidBody(id);
  // (a giant: its air without a ground — within its air's top; its height under the 1 bar level signed)
  const reach = solid ? Math.max(30 * (sb.atmosphere?.H ?? 0), 0.5 * sb.radius * M_METRES) : airTop(sb.atmosphere);
  if (!(solid || ourAir(id, 0) > 0) || alt > reach) return null;
  const sp = groundSpeeds(id, nav.X, nav.V, nav.t);
  const r = Math.hypot(...sub3(nav.X, nav.refPos));
  const g = sb.mass / (r * r);
  const aUnit = C_MPS ** 2 / M_METRES;
  const air = ourAir(id, alt);
  const vAir = Math.hypot(sp.vv, sp.vh);
  // (the stagnation heat flux, Sutton–Graves for air with a 1 m nose: 1.74·10⁻⁴ √ρ v³ [W/m²] —
  // nothing climbing at a few hundred m/s, ~1 MW/m² for a return from orbit at 70 km)
  const q = 1.7415e-4 * Math.sqrt(air) * vAir ** 3;
  const cam = cameraFrame(this.s);
  const fl = nav.toRep(sp.va);
  const fll = Math.hypot(...fl) || 1;
  const flow: Vec3 = [-dot3(fl, cam.right) / fll, -dot3(fl, cam.up) / fll, -dot3(fl, cam.fwd) / fll];
  return {
    plasma: { q, flow, level: Math.min(Math.max((Math.log10(Math.max(q, 1)) - 5) / 1.5, 0), 1) },
    body: id as Body,
    // (a giant's: no ground under — the radio altimeter, the ground's guard, the descent card see none)
    alt: solid ? Math.max(alt, 0) : Number.POSITIVE_INFINITY,
    // (a giant's: its signed height over its 1 bar level [m] — the readouts' — P11 D5)
    level: solid ? undefined : alt,
    vVert: sp.vv,
    vHor: sp.vh,
    gLocal: (g * aUnit) / G0,
    twr: this.thrustMax() / Math.max(g, 1e-30),
    landed: !!this.ourLanded,
    /** held on a launch pad (controller/launchpad.ts) */
    pad: !!this.pads.on,
    /** on the water (controller/afloat.ts) */
    afloat: !!this.ourLanded?.sea,
    rolling: !!this.rolling,
    air,
  };
}

/**
 * Our universe, low over a world's ground: the seconds before the straight flight path — along the
 * velocity over the ground — meets it (game/gpws.ts terrainAhead: the ground ahead, a hill, a ridge, not
 * the free fall's impact a wing never follows). Infinity: none within 20 s, high (over 3 km), landed.
 */
function terrainAheadNow(this: CameraController): number {
  const nav = this.ourNav(cameraFrame(this.s));
  if (!nav || nav.ref === "sun" || this.ourLanded || this.rolling || !solidBody(nav.ref)) return Infinity;
  const id = nav.ref;
  if (gearHeight(id, nav.X, nav.t) > 3000) return Infinity;
  const va = sub3(nav.V, groundVelocity(id, nav.X, nav.t));
  // (va in c: a second's step in M — the ground's frame frozen at now: 20 s of the Earth's turn is ~1 m)
  const k = C_MPS / M_METRES;
  return terrainAhead((s) => gearHeight(id, [nav.X[0] + va[0] * k * s, nav.X[1] + va[1] * k * s, nav.X[2] + va[2] * k * s], nav.t));
}

/** Puts the ship down on a body's ground (a scene's start). */
function setOurLanded(this: CameraController, l: Landed | null) {
  this.ourLanded = l;
  this.rolling = null;
  this.landed = !!l;
}

/**
 * Finer heights came in under what rests on the ground (main.ts, at each change of the relief drawn): a craft flown —
 * or the camera falling freely — set down there raised or lowered onto them at once, the clock held or not (a step of
 * no time). Not a view the rig holds — a tripod, the free camera —: the rig keeps its own floor and its height over
 * the ground (controller/rig.ts); a rest left from a scene's start, set back on, took it back where it was set down.
 */
function groundChanged(this: CameraController) {
  if (!this.ourLanded || this.character.active) return;
  if (this.piloting || this.gravity) return this.fall(0, [0, 0, 0], false);
  // (a view a scene set down and that has not moved since — its rest still its own: releaseRest drops it once the view
  // moves — set on the relief that came in: a frozen view's rig does not step to do it — a landscape's tripod stood
  // in the Vosges' rock)
  this.releaseRest(false);
  if (this.ourLanded) this.fall(0, [0, 0, 0], false);
}

/** How far a view may stand off the place it was set down on and still be resting there [m]. */
const REST_SLIP_M = 1;

/**
 * The view, no craft flown and not falling, moved off where it was set down (a scene's start on the ground, a craft
 * left): that rest no longer its own — dropped. Kept, a fall's step put the view back on it: gravity turned on, a
 * craft boarded, the relief's tiles come in — the tripod walked 500 m away and back to its start at a tile's load.
 * travelling: a travel moves the view this frame (controller/travel.ts).
 */
function releaseRest(this: CameraController, travelling: boolean) {
  const L = this.ourLanded;
  if (!L || this.piloting || this.gravity || this.character.active) return;
  const R = this.rig;
  let away = travelling;
  if (!away && R.on) {
    // (the rig's place on the body's own axes — the rest's —: off it along the ground; none — around a body,
    // following it, high —: not standing there)
    const q = R.ref === L.body ? R.fixed : null;
    if (!q) away = true;
    else {
      const u = unitV(L.q);
      const d = sub3(q, L.q);
      away = Math.hypot(...lin(d, 1, u, -dot3(d, u))) * M_METRES > REST_SLIP_M;
    }
  }
  if (away) this.setOurLanded(null);
}

/** Puts these methods on the controller's prototype (controls.ts, once). */
/**
 * The landing's report (game/report.ts): at the gear's verdict, its figures — the sink and the speed along,
 * on a runway the axis and the threshold (runwayView: near its axis between its ends), else the distance to
 * the site the autopilot aimed at (the entry's, the powered landing's) —, the flight's greatest load, the
 * Δv spent, the flight's length; once a touchdown (a bounce's second contact is no new report).
 */
function reportLanding(this: CameraController, body: string, verdict: "landed" | "hard", sink: number, along: number) {
  // (the flight's clock — frameclock.ts —: a stepped flight's 20 s are its own, not the wall's — audit AR-08)
  const now = frameNow();
  if (now - (this.reportedAt ?? -1e9) < 20e3) return;
  this.reportedAt = now;
  // (graded at the next frame's start — flyShip —, not within the touchdown's step: the runway's figures
  // read there were the place's of seconds before — 2 m off the axis and 260 m in, graded 119 m off and 840
  // m in: F —; one step on, the craft a few metres further, they are its own)
  this.reportDue = { body, verdict, sink, along };
}

/** The landing's report, due since the touchdown's step (reportLanding). */
function reportLandingDue(this: CameraController) {
  const due = this.reportDue;
  this.reportDue = null;
  if (!due) return;
  const { body, verdict, sink, along } = due;
  // (on a carrier's deck: the LSO grades it — the wire, the ball —, not a runway's report: a trap's 4 m/s and 2.3 g
  // read as a hard landing, a D over the deck)
  const g = this.geoNow();
  if (
    this.trapRun ||
    this.deckRun ||
    (g &&
      this.carrierNow().some(
        ({ P }) => Math.hypot((P.lat - g.lat) * 111_195, (P.lon - g.lon) * 111_195 * Math.cos((g.lat * Math.PI) / 180)) < 500,
      ))
  )
    return;
  const cam = cameraFrame(this.s);
  const rw = this.runwayCompute();
  // (a runway's landing rolls on: a craft put down on its engines beside one — the Lander at Kennedy, 0 m/s
  // along, 54 m off the axis — is graded on its site, not on the runway's axis)
  const onRunway = !!rw && along > 15 && Math.abs(rw.across) < 150 && rw.along > -300 && rw.along < 5000;
  // (the site an autopilot flew to — not one only chosen on the map)
  const site = this.landRun?.site ?? this.entryRun?.site ?? null;
  let padM: number | null = null;
  if (!onRunway && site) {
    const fr = this.entryFrame(cam);
    if (fr && fr.body === site.body) {
      const T = fr.place(site);
      const ang = Math.acos(Math.max(-1, Math.min(1, dot3(unitV(T), unitV(fr.s.x)))));
      padM = ang * Math.hypot(...T);
    }
  }
  const S = recorder.samples;
  const report = gradeLanding(
    {
      body,
      site: onRunway ? rw!.name : site && padM !== null ? site.name : null,
      verdict,
      sink,
      along,
      runway: onRunway ? { across: rw!.across, along: rw!.along } : null,
      padM,
      // (nothing recorded — a save loaded just before —: no load to judge, not 0 g)
      gMax: Math.max(this.airFlight.gPeak, ...S.map((x) => x.g)) || Number.NaN,
      dv: this.spent * C_MPS,
      flightS: S.length > 1 ? S[S.length - 1]!.t - S[0]!.t : Number.NaN,
      // (the weather it landed in — the runway's surface wind, the visibility —: the marks widened by it)
      weather:
        rw?.wind && this.weatherNow
          ? { cross: rw.wind.cross, head: rw.wind.head, gust: rw.wind.gust, vis: this.weatherNow.visibility }
          : this.weatherNow
            ? { cross: 0, head: 0, gust: this.weatherNow.wind.gust, vis: this.weatherNow.visibility }
            : null,
    },
    unitsOf(this.s.units),
  );
  if (this.spaceChal) this.spaceChal.mark = report.score;
  this.onFlightReport?.(report);
}

export function installMotion(C: { prototype: CameraController }) {
  Object.assign(C.prototype, {
    fly,
    fall,
    fallStep,
    flyHome,
    stableOrbit,
    ourSurfaceInfo,
    terrainAheadNow,
    setOurLanded,
    groundChanged,
    releaseRest,
    reportLanding,
    reportLandingDue,
  });
}

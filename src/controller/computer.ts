import { profileOf } from "../traffic/profile";
import { damaged, damageRead, smokePoints } from "../game/damage";
import { roomSmokes } from "./helinet";
import { heliTaskSmoke } from "./helitask";
import { poseOf } from "./wingmen";
import { cartToGeodetic, WGS84_A, WGS84_F } from "../system/ellipsoid";
// The CameraController — the flight computer's operations.
// (Its methods, out of controls.ts: installed on its prototype — `this` the controller.)
import { earthView } from "./netcraft";
import { trafficMatrices, posedEmission } from "../traffic/rig";
import { pointInFrame } from "../traffic/effect-frame";

import { GROUND_MESH } from "../game/ground-units";
import { timeRate } from "../clock";
import { cameraFrame } from "../camera";
import type { Vec3 } from "../physics";
import type { Target } from "../settings";
import { bodyCentre, BODY_NAMES, type Body, bodyVelocity, isCraft } from "../targeting";
import { fuelOn } from "../engine";
import { attitudeFor, siteReach } from "../entry";
import { siteDir, siteName, type Site } from "../game/sites";
import { MISSED_HOLD, MISSED_SIDE, MISSED_TOP_H, MISSED_TURN_H, RUNWAY_DH, unstableWhy } from "../game/procedures";
import type { SiteTrack } from "../fc/land-ops";
import { elements as kepElements, fromPNR, propagate as kepProp, type V3 as KV3 } from "../fc/kepler";
import type { Burn, FcContext, OpResult } from "../fc/ops";
import { contrailPersistence, engineTrail, sheetTrail, tipTrail, type ContrailSource } from "../contrails";
import { A320Fx, humidityOf } from "../a320/effects";
import { WING_AREA } from "../shuttle/aero";
import { APU } from "../shuttle/systems";
import { ATTACHMENTS, attachmentScale, attachmentOffset, effectPoint } from "../traffic/attachments";
import { trafficPresentation, trafficFlapAngle } from "./traffic";
import { airportState } from "./airportview";
import { MISSILES } from "../game/combat";
import {
  kApoapsis,
  kCircularize,
  kerrOrbit,
  kHohmann,
  kInclination,
  kMatchPlane,
  kPeriapsis,
  kResonant,
  type KerrOp,
  type KerrOrbit,
} from "../fc/kerr-ops";
import { issOrbit } from "../system/iss";
import { isProbe, PROBES } from "../system/probes";
import { isLagrangeId, lagrangeName, lagrangeState, parseLagrangeId } from "../system/lagrange";
import { aeroForces, airAt, STALL_MACH } from "../aero";
import { GEAR, groundR, toGlobal } from "../landing";
import { planPath, type ManeuverNode } from "../maneuver";
import { fleet } from "../fleet";
import { airTopKm } from "../game/place";
import { isPlane, isSpacecraft, VESSELS, type VesselId } from "../vessels";
import { mouth } from "../wormhole";
import { ourState } from "../system/our-side";
import type { OurPath } from "../system/our-predict";
import { plan as runPlanner } from "../system/plan-client";
import { bodyFixedOf, fromBodyFixed, gearHeight, groundRelief, toBodyFixed } from "../system/our-surface";
import { solarBody, solarState } from "../system/solar";
import { C_MPS, M_METRES, M_SECONDS } from "../units";
import { cross, dot as dot3, lin, sub as sub3 } from "../math/vec3";
import { frameNow } from "../frameclock";
import { t, tf } from "../i18n";
import { nodeName } from "../game/node-names";
import { unitsOf } from "../ui/unitsys";

import { netFrame } from "./netcraft";
import type { CameraController } from "../controls";
import { LANDING, clamp, finalGate, fmtDur, landingProfile, spinAxis, unitV } from "./util";
import { GearWarn } from "../game/gear-warn";
import { newTaem, SHUTTLE_LANDING, shuttleProfile, taemStep } from "../shuttle/taem";

declare module "../controls" {
  interface CameraController {
    fcContext: typeof fcContext;
    fcSiteTrack: typeof fcSiteTrack;
    fcPreview: typeof fcPreview;
    localTrack: typeof localTrack;
    fcSetPlan: typeof fcSetPlan;
    localPlanNow: typeof localPlanNow;
    fcExecute: typeof fcExecute;
    fcClear: typeof fcClear;
    fcPlan: typeof fcPlan;
    fcAboutHole: typeof fcAboutHole;
    fcKerrInfo: typeof fcKerrInfo;
    fcKerrOp: typeof fcKerrOp;
    fcBudget: typeof fcBudget;
    burnsStep: typeof burnsStep;
    glideAlpha: typeof glideAlpha;
    bestGlide: typeof bestGlide;
    glideCache?: { key: string; rho: number; sp: number; ld: number };
    aglNow: typeof aglNow;
    approach: typeof approach;
    goAround: typeof goAround;
    missedStep: typeof missedStep;
    crashed: typeof crashed;
    rolloutSteer: typeof rolloutSteer;
    groundAttitude: typeof groundAttitude;
    entryInfo: typeof entryInfo;
    airInfo: typeof airInfo;
    airVelocity: typeof airVelocity;
    contrailsFrame: typeof contrailsFrame;
    pathAngle: typeof pathAngle;
    attitudeNow: typeof attitudeNow;
    spinPhysical: typeof spinPhysical;
    measureSpin: typeof measureSpin;
    coastCom: typeof coastCom;
  }
}

/**
 * The flight computer's context (fc/ops.ts): the craft about the body of its sphere, SI — our side in
 * the home axes (centred on the body), Gargantua's worlds in their frames made inertial (their turn
 * about their pole added) —, the body's pole, and the target if it goes about the same body (a moon,
 * a craft, the station). Null far from any body.
 */
function fcContext(
  this: CameraController,
): { ctx: FcContext; body: string; bodyName: string; targetName: string | null; universe: "ours" | "gargantua" } | null {
  const s = this.s;
  const cam = cameraFrame(s);
  const c = C_MPS;
  const nav = this.ourNav(cam);
  if (nav) {
    const id = nav.ref;
    const b = solarBody(id);
    if (!b || b.kind === "star") return null;
    const rel = (X: Vec3, V: Vec3) => ({
      r: lin(sub3(X, nav.refPos), M_METRES, X, 0) as KV3,
      v: lin(sub3(V, nav.refVel), c, V, 0) as KV3,
    });
    const ctx: FcContext = {
      mu: b.mass * M_METRES * c * c,
      R: b.radius * M_METRES,
      ...rel(nav.X, nav.V),
      pole: unitV(spinAxis(id, nav.t)) as KV3,
    };
    const T = s.target as string;
    let st: { X: Vec3; V: Vec3 } | null = null;
    let targetName: string | null = null;
    if (T === "iss") {
      targetName = "ISS";
      const o = id === "earth" ? issOrbit(nav.t) : null;
      if (o) st = o;
    } else if (isProbe(T)) {
      targetName = BODY_NAMES[T];
      const o = id === "sun" ? PROBES[T].orbit(nav.t) : null;
      if (o) st = o;
    } else if (isLagrangeId(T)) {
      targetName = lagrangeName(T);
      const p = parseLagrangeId(T);
      if (p && p.primary === id) {
        const ls = lagrangeState(T, nav.t);
        if (ls) st = { X: ls.pos, V: ls.vel };
      }
    } else if (isCraft(T as Target)) {
      targetName = VESSELS[T as VesselId].name;
      const p = fleet.pose(T as VesselId, nav.t);
      if (p && !fleet.flownAssembly().includes(T as VesselId)) st = { X: p.X, V: p.V };
    } else {
      const tb = solarBody(T);
      targetName = tb ? t(tb.name) : null;
      if (tb && tb.parent === id) {
        const o = ourState(T, nav.t);
        st = { X: o.pos, V: o.vel };
      }
    }
    if (st && targetName) ctx.target = { ...rel(st.X, st.V), name: targetName };
    return { ctx, body: id, bodyName: t(b.name), targetName, universe: "ours" };
  }
  const lf = this.local;
  if (!lf || cam.region !== "hole") return null;
  const { F, L } = lf;
  const Msec = 4.925490947e-6 * s.massSolar;
  const x = lin(L.xi, F.mPerM, L.xi, 0) as KV3;
  const n = F.n / Msec;
  const v = [L.w[0] * c - n * x[1], L.w[1] * c + n * x[0], L.w[2] * c] as KV3;
  return {
    ctx: { mu: F.m * F.mPerM * c * c, R: F.R * F.mPerM, r: x, v, pole: [0, 0, 1] },
    body: F.id,
    bodyName: BODY_NAMES[F.id as Body] ?? F.id,
    targetName: null,
    universe: "gargantua",
  };
}

/**
 * A landing site as the flight computer's LAND tab follows it (fc/land-ops.ts): where it will be in
 * the context's axes (fcContext's: body-centred, not turning — the body turning the site under the
 * orbit: ours on their own axes, Gargantua's worlds with their frame) at dt seconds from now, and the
 * craft's reach across its track (entry.ts siteReach: the entry's crossrange, or the powered descent's). Null away from its body.
 */
function fcSiteTrack(this: CameraController, site: Site): SiteTrack | null {
  const c = this.fcContext();
  if (!c || c.body !== site.body) return null;
  const lift = airTopKm(site.body) > 0,
    reach = siteReach(fleet.active, lift);
  const name = siteName(site).split(",")[0]!;
  const cam = cameraFrame(this.s);
  const nav = this.ourNav(cam);
  if (nav) {
    const id = nav.ref,
      bf = bodyFixedOf(id, site.lat, site.lon, 0),
      t0 = nav.t;
    return {
      name,
      reach,
      lift,
      at: (dt) => {
        const t = t0 + dt / M_SECONDS;
        const X = sub3(fromBodyFixed(id, bf, t), solarState(id, t).pos);
        return lin(X, M_METRES, X, 0);
      },
    };
  }
  const lf = this.local;
  if (!lf) return null;
  const F = lf.F;
  const n = F.n / (4.925490947e-6 * this.s.massSolar);
  const d0 = siteDir(site),
    Rm = F.R * F.mPerM;
  return {
    name,
    reach,
    lift,
    at: (dt) => {
      const a = n * dt;
      return [(d0[0] * Math.cos(a) - d0[1] * Math.sin(a)) * Rm, (d0[0] * Math.sin(a) + d0[1] * Math.cos(a)) * Rm, d0[2] * Rm];
    },
  };
}

/**
 * Previews burns (seconds from now; their parts, m/s), or a mission's planned path; null clears the
 * candidate. The path computed now (the hole's, the worlds') or in the worker (ours).
 */
function fcPreview(
  this: CameraController,
  burns: Burn[] | null,
  note = "",
  o: { ours?: OurPath | null; arrive?: { body: string; t: number } | null } = {},
) {
  const gen = ++this.candGen;
  if (!burns || !burns.length) {
    this.fcCand = null;
    return;
  }
  const s = this.s;
  const cam = cameraFrame(s);
  const c = C_MPS;
  const Msec = 4.925490947e-6 * s.massSolar;
  const key = `${gen}`;
  const nav = this.ourNav(cam);
  if (nav) {
    const nodes = burns.map((b) => ({ t: nav.t + b.t / Msec, dv: [b.dv[0] / c, b.dv[1] / c, b.dv[2] / c] as Vec3 }));
    this.fcCand = { key, note, kind: "ours", t0: nav.t, nodes, ours: o.ours ?? null, arrive: o.arrive ?? null, busy: !o.ours };
    if (o.ours) return;
    const mouthR = mouth(s).w.rho,
      accel = this.thrustMax();
    void runPlanner<OurPath>({ kind: "predictPlan", X: nav.X, V: nav.V, t: nav.t, nodes, mouthR, accel, drag: this.dragPerMass() })
      .then((path) => {
        if (gen !== this.candGen || !this.fcCand || !path || (path as unknown as { error?: string }).error) return;
        this.fcCand.ours = path;
        this.fcCand.busy = false;
      })
      .catch(() => this.fcCand && gen === this.candGen && (this.fcCand.busy = false));
    return;
  }
  if (this.fcAboutHole()) {
    const st = this.stateNow();
    if (!st) return;
    const nodes: ManeuverNode[] = burns.map((b) => ({
      t: st.t + b.t / Msec,
      dv: [b.dv[0] / c, b.dv[1] / c, b.dv[2] / c] as Vec3,
      goal: b.goal,
    }));
    const last = nodes[nodes.length - 1]!.t;
    const tail = Math.max(2 * 2 * Math.PI * st.r ** 1.5, 1.5 * (last - st.t), 600);
    const res = planPath(st, nodes, this.world(), Math.min(tail, 60000));
    this.fcCand = { key, note, kind: "hole", t0: st.t, nodes, kerr: res?.path ?? null, busy: false };
    return;
  }
  // about one of Gargantua's worlds: the burns on its two bodies (the frame made inertial), the path
  // carried onto the hole's map
  const tr = this.localTrack(burns, 1.2);
  if (!tr) return;
  const now = this.nowTime() * Msec;
  const C = this.local!.F.C;
  const rel = { pts: tr.pts.map((q) => sub3(q, C)), times: tr.times, nodeAt: tr.nodeAt, world: this.local!.F.id, rot: tr.rot };
  this.fcCand = {
    key,
    note,
    kind: "local",
    t0: now / Msec,
    nodes: burns.map((b) => ({ t: (now + b.t) / Msec })),
    local: rel,
    busy: false,
  };
}

/**
 * About one of Gargantua's worlds: the path through burns (seconds from now; their parts, m/s) on
 * its two bodies — the world's frame made inertial —, `turns` orbits on after the last, as points on
 * the hole's map: the orbit about the world as it is now (the map does not turn, the world's frame
 * does), at even times [M]. Null away from a world.
 */
function localTrack(
  this: CameraController,
  burns: Burn[],
  turns: number,
  N = 360,
): { pts: Vec3[]; times: number[]; nodeAt: number[]; dt: number; rot: Vec3[] } | null {
  const fc = this.fcContext();
  const lf = this.local;
  if (!fc || !lf || fc.universe !== "gargantua") return null;
  const Msec = 4.925490947e-6 * this.s.massSolar;
  const now = this.nowTime() * Msec;
  const F0 = lf.F;
  const total = burns.length ? burns[burns.length - 1]!.t : 0;
  const el = kepElements(fc.ctx.mu, fc.ctx.r, fc.ctx.v);
  const T = Number.isFinite(el.T) && el.T > 0 ? el.T : 3600;
  const span = total + turns * T;
  const pts: Vec3[] = [],
    times: number[] = [],
    nodeAt: number[] = [],
    rot: Vec3[] = [];
  let r = fc.ctx.r,
    v = fc.ctx.v,
    tPrev = 0,
    k = 0;
  const n = F0.n / Msec;
  for (let j = 0; j <= N; j++) {
    const t = (span * j) / N;
    // (a burn on the way: the state at it, the burn, then on)
    while (k < burns.length && burns[k]!.t <= t) {
      const st = kepProp(fc.ctx.mu, r, v, burns[k]!.t - tPrev);
      r = st.r;
      v = lin(st.v as Vec3, 1, fromPNR(st.r, st.v, burns[k]!.dv) as Vec3, 1) as KV3;
      tPrev = burns[k]!.t;
      nodeAt.push(pts.length);
      k++;
    }
    const q = kepProp(fc.ctx.mu, r, v, t - tPrev);
    // (impact: the path ends on the ground)
    if (Math.hypot(...q.r) < fc.ctx.R) break;
    const xi: Vec3 = [q.r[0] / F0.mPerM, q.r[1] / F0.mPerM, q.r[2] / F0.mPerM];
    pts.push(toGlobal(F0, { xi, w: [0, 0, 0], landed: false }).X);
    times.push((now + t) / Msec);
    // (over the ground: the world's frame turned on by then — its sites and its ground fixed in it)
    const ca = Math.cos(-n * t),
      sa = Math.sin(-n * t);
    rot.push(unitV([q.r[0] * ca - q.r[1] * sa, q.r[0] * sa + q.r[1] * ca, q.r[2]]));
  }
  return pts.length > 1 ? { pts, times, nodeAt, dt: span / N / Msec, rot } : null;
}

/** The flight computer's plan set: our side, as manoeuvre nodes (the map's path, the node autopilot);
 *  about Gargantua's worlds, its own burns. Why not, or null. */
function fcSetPlan(this: CameraController, burns: Burn[], note: string): string | null {
  // (the candidate adopted: the plan's own path from now on)
  this.fcPreview(null);
  const s = this.s;
  const cam = cameraFrame(s);
  const c = C_MPS;
  const Msec = 4.925490947e-6 * s.massSolar;
  const nav = this.ourNav(cam);
  if (nav) {
    const was = this.pilot.auto === "node";
    this.clearPlan();
    this.plan = {
      nodes: burns.map((b) => ({ t: nav.t + b.t / Msec, dv: [b.dv[0] / c, b.dv[1] / c, b.dv[2] / c] as Vec3 })),
      path: null,
      at: 0,
      note,
    };
    this.refreshPlan(true);
    if (was) this.pilot.setAuto("node");
    return null;
  }
  if (this.fcAboutHole()) {
    const st = this.stateNow()!;
    this.clearPlan();
    this.plan = {
      nodes: burns.map((b, i) => ({
        t: st.t + b.t / Msec,
        dv: [b.dv[0] / c, b.dv[1] / c, b.dv[2] / c] as Vec3,
        then: null,
        goal: b.goal,
        label: b.label,
      })),
      path: null,
      at: 0,
      note,
    };
    this.refreshPlan(true);
    return null;
  }
  if (!this.local || cam.region !== "hole") return t("The flight computer: near a body");
  const now = this.nowTime() * Msec;
  this.fcBurns = burns.map((b) => ({ tAbs: now + b.t, dv: b.dv, label: b.label, firing: false, done: 0 }));
  this.fcNote = note;
  this.fcLocalPlan = null;
  return null;
}

function localPlanNow(this: CameraController) {
  if (!this.fcBurns.length || !this.local) return null;
  const P = this.fcPlan();
  if (!P) return null;
  const key = P.burns.map((b) => `${b.dv.join()}@${Math.round(b.t)}`).join(";");
  const now = frameNow();
  const c = this.fcLocalPlan;
  if (c && c.key === key && now - c.at < 1000) return c.v;
  const tr = this.localTrack(P.burns, 1.2);
  const C = this.local.F.C;
  const v = tr ? { pts: tr.pts.map((q) => sub3(q, C)), times: tr.times, nodeAt: tr.nodeAt, world: this.local.F.id, rot: tr.rot } : null;
  this.fcLocalPlan = { at: now, key, v };
  return v;
}

/** Flies the plan: the node autopilot (our side), the flight computer's burns (Gargantua's worlds). */
function fcExecute(this: CameraController): string | null {
  // (a voyage longer than its stocks last: said again as it begins, before the time is sped up)
  const short = this.plan.nodes.length ? this.systemsInfo()?.short : null;
  const warn = short ? this.tripWarning(short.trip) : null;
  if (warn) this.onPilotMessage?.(warn);
  const nav = this.ourNav(cameraFrame(this.s));
  if (nav) {
    if (!this.plan.nodes.length) return t("No burns planned");
    if (this.pilot.auto !== "node") this.pilot.setAuto("node");
    return null;
  }
  if (this.fcAboutHole()) {
    if (!this.plan.nodes.length) return t("No burns planned");
    if (this.pilot.auto !== "node") this.pilot.setAuto("node");
    return null;
  }
  if (!this.fcBurns.length) return t("No burns planned");
  if (this.pilot.auto !== "burns") this.pilot.setAuto("burns");
  return null;
}

function fcClear(this: CameraController) {
  this.clearPlan();
  this.fcBurns = [];
  if (this.pilot.auto === "burns") this.pilot.setAuto("burns");
}

/** The plan as burns (seconds from now). */
function fcPlan(this: CameraController): { burns: Burn[]; note: string; executing: boolean } | null {
  const s = this.s;
  const c = C_MPS;
  const Msec = 4.925490947e-6 * s.massSolar;
  const nav = this.ourNav(cameraFrame(s));
  if (nav) {
    if (!this.plan.nodes.length) return null;
    return {
      burns: this.plan.nodes.map((n, i) => ({
        t: (n.t - nav.t) * Msec,
        dv: [n.dv[0] * c, n.dv[1] * c, n.dv[2] * c] as KV3,
        label: nodeName((n as { role?: string }).role) ?? tf("node {0}", i + 1),
      })),
      note: this.plan.note,
      executing: this.pilot.auto === "node",
    };
  }
  if (this.fcAboutHole()) {
    const st = this.stateNow();
    // (the node burning kept past its time: a burn is centred on it)
    const nodes = st ? this.plan.nodes.filter((n, i) => n.t > st.t - 1e-9 || (i === 0 && this.nodeBurning)) : [];
    if (!st || !nodes.length) return null;
    return {
      burns: nodes.map((n, i) => ({
        t: (n.t - st.t) * Msec,
        dv: [n.dv[0] * c, n.dv[1] * c, n.dv[2] * c] as KV3,
        label: n.label ?? tf("burn {0}", i + 1),
        goal: n.goal,
      })),
      note: this.plan.note,
      executing: this.pilot.auto === "node",
    };
  }
  if (!this.fcBurns.length) return null;
  const now = this.nowTime() * Msec;
  return {
    burns: this.fcBurns.map((b) => ({ t: b.tAbs - now, dv: b.dv, label: b.label })),
    note: this.fcNote,
    executing: this.pilot.auto === "burns",
  };
}

/** About Gargantua itself (no world's frame, not our side): the hole's operations, on its geodesics. */
function fcAboutHole(this: CameraController): boolean {
  const cam = cameraFrame(this.s);
  return cam.region === "hole" && !this.ourNav(cam) && !this.fcContext();
}

/** The orbit about the hole as its path shows it (once a second, or when a burn changed it), with
 *  the scene's units: seconds and metres per M. */
function fcKerrInfo(this: CameraController): { o: KerrOrbit; t: number; Msec: number; Mm: number; a: number } | null {
  if (!this.fcAboutHole()) return null;
  const st = this.stateNow();
  if (!st) return null;
  const now = frameNow();
  const key = `${st.E.toFixed(9)}|${st.L.toFixed(7)}|${this.s.spin}`;
  const C = this.kerrInfoCache;
  if (!C || C.key !== key || now - C.at > 1000) this.kerrInfoCache = { at: now, key, o: kerrOrbit(st, this.world()), t: st.t };
  const K = this.kerrInfoCache!;
  return { o: K.o, t: st.t, Msec: 4.925490947e-6 * this.s.massSolar, Mm: 1476.625 * this.s.massSolar, a: this.s.spin };
}

/** One of the hole's orbital operations (fc/kerr-ops.ts), as the flight computer shows it: burns in
 *  seconds and m/s, the orbit after on the geodesics. A string: why not. */
function fcKerrOp(
  this: CameraController,
  kind: "circ" | "ap" | "pe" | "hohmann" | "inc" | "res" | "plane",
  x?: number | "now" | "pe" | "ap",
): OpResult | string {
  if (!this.fcAboutHole()) return t("About Gargantua itself (away from its worlds)");
  const st = this.stateNow();
  if (!st) return t("About Gargantua itself");
  const s = this.s;
  const w = this.world();
  const D = Math.PI / 180;
  let r: KerrOp;
  if (kind === "circ") r = kCircularize(st, w, (x as "now" | "pe" | "ap") ?? "ap");
  else if (kind === "ap") r = kApoapsis(st, w, x as number);
  else if (kind === "pe") r = kPeriapsis(st, w, x as number);
  else if (kind === "hohmann") r = kHohmann(st, w, x as number);
  else if (kind === "inc") r = kInclination(st, w, (x as number) * D);
  else if (kind === "res") r = kResonant(st, w, x as number);
  else {
    // the target's plane: a world's (or the companion's) orbit about the hole
    const body = s.target as Body;
    if (s.system === "none" && body !== "star") return t("No target in this scene");
    if (s.target === "hole" || s.target === "wormhole" || s.target === "barycentre")
      return t("Target a world or the star (a click on the map)");
    if (body === "star" && !s.sun) return t("No companion star in this scene");
    const n = cross(bodyCentre(s, body, st.t), bodyVelocity(s, body, st.t));
    if (Math.hypot(...n) < 1e-12) return t("The target has no orbit's plane");
    r = kMatchPlane(st, w, n, tf("{0}'s plane", BODY_NAMES[body]));
  }
  const c = C_MPS;
  const Msec = 4.925490947e-6 * s.massSolar;
  if (!r.ok) return { ok: false, note: r.note, burns: [], dvTotal: 0 };
  const burns: Burn[] = r.nodes.map((n, i) => ({
    t: (n.t - st.t) * Msec,
    dv: [n.dv[0] * c, n.dv[1] * c, n.dv[2] * c] as KV3,
    label:
      kind === "circ" || (kind === "hohmann" && i === 1)
        ? t("circularize")
        : kind === "hohmann"
          ? t("transfer")
          : kind === "inc" || kind === "plane"
            ? t("plane change")
            : kind === "ap"
              ? t("apoapsis")
              : kind === "pe"
                ? t("periapsis")
                : kind === "res"
                  ? t("resonance")
                  : tf("burn {0}", i + 1),
    goal: n.goal,
  }));
  const a = r.after;
  const afterText = a
    ? a.fate === "horizon"
      ? t("After: into the horizon")
      : a.fate === "escape"
        ? tf("After: an escape (periapsis {0} M)", a.rp.toFixed(2))
        : tf(
            "After: Pe {0} M · Ap {1} M · i {2}° · period {3}",
            a.rp.toFixed(2),
            a.ra.toFixed(2),
            (a.inc / D).toFixed(2),
            fmtDur(a.T * Msec),
          ) +
          (a.advance ? ` · ${tf("the periapsis {0}° on a turn", (a.advance / D).toFixed(1))}` : "") +
          (a.prograde ? "" : ` · ${t("retrograde")}`)
    : undefined;
  // (a burn a good part of an orbit long — the hole's are, at its scale —: flown to its goal, but the
  // orbit's other side moves with it)
  const acc = this.fcBudget().accel;
  const T = r.after?.T ?? kerrOrbit(st, w).T;
  const long = acc > 0 && Number.isFinite(T) ? Math.max(...burns.map((b) => Math.hypot(...b.dv) / acc)) / (T * Msec) : 0;
  const warn =
    long > 0.2 ? ` · ⚠ ${tf("a burn {0} % of an orbit long: flown to its goal, the other side moves", (long * 100).toFixed(0))}` : "";
  return {
    ok: true,
    note: r.note,
    burns,
    dvTotal: burns.reduce((q, b) => q + Math.hypot(...b.dv), 0),
    afterText: afterText && afterText + warn,
  };
}

/** The propellant's Δv left [m/s] (no gauge: a full tank's), the acceleration at full thrust [m/s²]. */
function fcBudget(this: CameraController): { dv: number; accel: number } {
  const s = this.s;
  const c = C_MPS;
  // (no gauge: the propellant is not counted)
  const left = fuelOn(s) ? this.tankNow().left * c : Infinity;
  return { dv: left, accel: (this.thrustMax() * c * c) / (1476.625 * s.massSolar) };
}

/**
 * The flight computer's burns flown about one of Gargantua's worlds: each pointed at its time — its
 * prograde, normal and radial parts at the orbit then (two bodies about the world: its frame made
 * inertial) — and fired until its Δv is given (the proper acceleration's), the time sped up between.
 */
function burnsStep(
  this: CameraController,
  cam: ReturnType<typeof cameraFrame>,
): { nose: Vec3; up: Vec3; throttle?: number; burn?: boolean } | null {
  const s = this.s;
  const P = this.pilot;
  const say = (t: string) => {
    P.setAuto("none");
    this.onPilotMessage?.(t);
    return null;
  };
  const B = this.fcBurns[0];
  if (!B) return say(tf("Flight computer: {0} — done", this.fcNote || t("the plan")));
  const fr = this.entryFrame(cam);
  const fc = this.fcContext();
  if (!fr || !fc) return say(t("Flight computer: away from the world — the burns dropped"));
  const Msec = 4.925490947e-6 * s.massSolar;
  const now = fr.now;
  const thr = (this.thrustMax() * C_MPS ** 2) / (1476.625 * s.massSolar);
  const size = Math.hypot(...B.dv);
  const burnT = thr > 0 ? size / thr : 0;
  // the burn's direction where the craft is then (the inertial frame's: its parts as the orbit then)
  const wait = Math.max(B.tAbs - burnT / 2 - now, 0);
  const at = kepProp(fc.ctx.mu, fc.ctx.r, fc.ctx.v, Math.max(B.tAbs - now, 0));
  const dir = unitV(fromPNR(at.r, at.v, B.dv) as Vec3);
  const att = { nose: fr.toLocal(dir), up: fr.toLocal(unitV(fc.ctx.r as Vec3)), burn: true };
  if (!B.firing) {
    this.setHubWarp((wait > 40 ? Math.min(1000, Math.max((wait - 25) / 3, 1)) : 1) / Msec);
    // (assisted: the pilot lighting it in the last half burn before its start starts it)
    if (wait <= 0 || (P.assist && P.throttle > 0.02 && wait < burnT / 2)) {
      B.firing = true;
      B.done = 0;
      this.setHubWarp(1 / Msec);
      this.onPilotMessage?.(tf("Burn {0}: {1} m/s", B.label, size.toFixed(1)));
    }
    return att;
  }
  this.setHubWarp(1 / Msec);
  // (assisted: done within what a hand cuts — 0.2 % or 10 cm/s — and once the engine is cut)
  const tol = P.assist ? Math.max(2e-3 * size, 0.1) : 0;
  if (B.done >= size - tol && (!P.assist || P.throttle <= 0.01)) {
    this.fcBurns.shift();
    this.onPilotMessage?.(tf("Burn {0} done ({1} m/s)", B.label, B.done.toFixed(1)));
    return att;
  }
  return { ...att, throttle: B.done >= size - tol ? 0 : Math.min(1, Math.max((size - B.done) / Math.max(thr * 0.5, 1e-9), 0.05)) };
}

/**
 * The angle of attack a glide asks: the lift that turns the path onto the climb angle wanted —
 * m (g cos γ + V k (γ_ref − γ) − V γ̇ d) / cos bank — from the lift the wing gives now at the angle it has
 * (its slope), eased over a few tenths of a second; slower than ~1.25 × the stall's, the nose
 * lowered. Low (1.5 km), the time back to real.
 */
function glideAlpha(
  this: CameraController,
  R: NonNullable<CameraController["entryRun"]>,
  gRef: number,
  gam: number,
  gdot: number,
  sp: number,
  bank: number,
  agl: number,
  dt: number,
  stall: number,
  prot: number,
  gdotRef = 0,
  spAir = sp,
): number {
  const LA = this.airFlight.last;
  const m = fleet.massProps().mass;
  const g = 9.81;
  const k = agl < 80 ? 1.6 : 0.8;
  // (the reference's own turn fed forward — gdotRef —, the damping on what departs from it)
  let need = (m * (g * Math.cos(gam) + sp * (gdotRef + k * (gRef - gam) - 0.6 * (gdot - gdotRef)))) / Math.max(Math.cos(bank), 0.5);
  // (the Shuttle: 2.2 g asked at most — 2.5 its limit in the air)
  if (fleet.active === "shuttle") need = clamp(need, -0.5 * m * g, 2.2 * m * g);
  // (the angle whose lift — signed, the craft's own aerodynamics in the air it is in — is that:
  // Newton's steps from the angle it has)
  let want = R.alpha;
  let vStall = 0;
  // (the wing's lift at the speed through the air — `spAir`, the wind taken off —, the path turned at the speed
  // over the ground: in a 7 m/s head wind, the lift reckoned at the ground speed was short of the wing's, and
  // the craft floated 2.5 km past the touchdown point, stalled and dropped at 2.9 m/s)
  if (LA && LA.air.rho > 0 && spAir > 1) {
    const A = VESSELS[fleet.active].aero;
    const lift = (al: number) => {
      const o = aeroForces(A, [0, -spAir * Math.sin(al), spAir * Math.cos(al)], LA.air, [0, 0, 0], this.airFlight.cfg);
      return o.F[1] * Math.cos(al) + o.F[2] * Math.sin(al);
    };
    for (let i = 0; i < 3; i++) {
      const l0 = lift(want),
        l1 = lift(want + 0.01);
      const slope = (l1 - l0) / 0.01;
      if (!(slope > 1e-6)) break;
      want = clamp(want + (need - l0) / slope, -0.05, stall);
    }
    // (the stall's speed here: the lift at the stall's angle grows as the speed squared)
    const ls = lift(stall);
    if (ls > 0) vStall = spAir * Math.sqrt((m * g) / ls);
  }
  // (the speed kept — `prot` × the stall's: the energy the flare needs, ×1.1 in it; slower, the nose down, the path
  // given up rather than the wing). Supersonic, by 0.1 rad at most: high in thin air the stall's speed is the
  // craft's own (Mach 2.4 at 25 km), hundreds of m/s short of the margin — unbounded, the nose went to no lift
  // at all, the craft fell 9° past its path and pulled 3 g out of the dive
  const short = 0.01 * Math.max(prot * vStall - spAir, 0);
  // (and so high up, 1.5 km over the ground, transonic too: at Mach 0.95, 11 km up, the nose went to no
  // lift, the craft dived at 150 m/s and pulled 3.5 g out of it)
  // (the last 5 m none: the flare's attitude held onto the wheels — the nose dropped at 2 m, floating past the
  // touchdown point, met the runway at 2.2 m/s)
  if (agl > 5) want -= (LA?.out.mach ?? 0) > 1 || agl > 1500 ? Math.min(short, 0.1) : short;
  const a = R.alpha + (clamp(want, 0, stall) - R.alpha) * Math.min(1, dt / 0.35);
  if (agl < 1500) {
    const Msec = 4.925490947e-6 * this.s.massSolar;
    if (this.pilot.auto !== "none") this.setHubWarp(1 / Msec);
    else if (this.s.timeSpeed > 1 / Msec) {
      // (the pilot's own glide: held to real time, their warp given back by the rails once climbed out)
      this.warpWant ??= this.s.timeSpeed;
      this.s.timeSpeed = this.warpSet = 1 / Msec;
    }
  }
  return clamp(a, 0, stall);
}

/** The approach's energy management (26 Nov 2026) — a lever for the A/B of the tests (entry-glide.test.ts): off, the approach as it
 *  was before it (the speed held whatever the way left, the circuit's downwind whatever the offset). */
export const APPROACH = { energy: true, brake: true, far: true, lead: true, low: true, high: true, spiral: true };

/**
 * The craft's best glide ratio now [L/D]: its lift over its drag at the angle that makes it the most, in the air it is in, at its
 * speed through it — the gear and the flaps as they are, the air brake in (what a glide short of energy flies). Mach's own: the
 * Ranger's ~2 supersonic, ~4.5 subsonic (the approach's energy reckoned at a fixed 4.5 thought a supersonic leg cheap — its
 * circuit at Edwards bled 11 km of energy height in 10 km of track, 26 Nov 2026). Kept while the speed (20 m/s), the air's density
 * (5 %) and the configuration stay — no wall's clock in the flight's logic (tests/flight-clock.test.ts).
 */
function bestGlide(this: CameraController, spAir: number): number {
  const LA = this.airFlight.last;
  if (!LA || !(LA.air.rho > 0) || !(spAir > 1)) return 4;
  const C = this.glideCache;
  const cfg = { ...this.airFlight.cfg, brake: 0 };
  const key = `${fleet.active}|${cfg.flaps ?? 0}|${cfg.gear ?? 0}`;
  const rho = LA.air.rho;
  if (C && C.key === key && Math.abs(C.sp - spAir) < 20 && Math.abs(C.rho - rho) < 0.05 * rho) return C.ld;
  const A = VESSELS[fleet.active].aero;
  let ld = 0;
  for (let al = 0.02; al < 0.5; al += 0.02) {
    const o = aeroForces(A, [0, -spAir * Math.sin(al), spAir * Math.cos(al)], LA.air, [0, 0, 0], cfg);
    if (o.D > 0) ld = Math.max(ld, o.L / o.D);
  }
  ld = ld > 0.5 ? ld : 4;
  this.glideCache = { key, rho, sp: spAir, ld };
  return ld;
}

/** The gear's height over the ground below — its relief: our worlds', Gargantua's (h: over the sphere,
 *  the fallback) [m]. */
function aglNow(this: CameraController, cam: ReturnType<typeof cameraFrame>, h: number): number {
  const nav = this.ourNav(cam);
  if (nav) return Math.max(gearHeight(nav.ref, nav.X, nav.t), 0);
  const lf = this.local;
  if (lf) return Math.max((Math.hypot(...lf.L.xi) - groundR(lf.F, lf.L.xi)) * lf.F.mPerM - GEAR, 0);
  return Math.max(h - GEAR, 0);
}

/**
 * The Ranger's approach to a runway: the axis intercepted well before the final's start (12 km before
 * the threshold, ~2 km up: finalGate) — or, from too close, flown to it and turned there; then the final — the bank against the cross-track error and
 * its rate, a steep glide path (as the Shuttle's, 18°) to an aim point 2 km short, the flare to a
 * shallow one, the touchdown on the centreline, the wheels and the brakes after.
 */
function approach(
  this: CameraController,
  fr: NonNullable<ReturnType<CameraController["entryFrame"]>>,
  R: NonNullable<CameraController["entryRun"]>,
  site: Site,
  va: Vec3,
  up: Vec3,
  h: number,
  dt: number,
  cam: ReturnType<typeof cameraFrame>,
) {
  const D = Math.PI / 180;
  const T = fr.place(site);
  const tu = fr.env.normal?.(T) ?? unitV(T);
  // (the site's north: the body's pole on it — ours: the spin axis; Gargantua's worlds: their z)
  const nav = this.ourNav(cam);
  const pole: Vec3 = nav ? unitV(spinAxis(fr.body, nav.t)) : [0, 0, 1];
  const north = unitV(lin(pole, 1, tu, -dot3(pole, tu)));
  const east = cross(north, tu);
  const hd = (site.rwy ?? 0) * D;
  const along = lin(north, Math.cos(hd), east, Math.sin(hd));
  const rgt = cross(along, tu);
  const x = fr.s.x;
  const rel = sub3(x, T);
  const sAl = dot3(rel, along); // (negative before the threshold)
  const xt = dot3(rel, rgt);
  const sp = Math.hypot(...va);
  const spAir = Math.hypot(...this.airVelocity(va));
  const agl = this.aglNow(cam, h);
  // (the height the final's profile and its minima read: over the threshold — a barometric one, as a pilot's
  // decision height is —, the ground under the craft's only in the last 300 m before it, down to the wheels.
  // On the ground's: a 40 m rise 3.3 km out of Edwards set off the minima there — 60 m over it, 108 over the
  // runway —, a go-around "45 m low". The last 300 m, where the ground is the strip's own level (sites.ts runwayGrade): read from
  // 1.5 km out, a strip on ground 33 m under it broke the Shuttle's gear, its flare flown over the low ground — White Sands, 26 Dec 2026)
  const hThr = nav
    ? agl + groundRelief(nav.ref, toBodyFixed(nav.ref, nav.X, nav.t)) - groundRelief(nav.ref, bodyFixedOf(nav.ref, site.lat, site.lon, 0))
    : agl;
  const hp = Math.max(hThr + (agl - hThr) * smooth01((sAl + 300) / 300), 0);
  const vh = unitV(lin(va, 1, up, -dot3(va, up)));
  const gam = Math.asin(clamp(dot3(va, up) / Math.max(sp, 1e-9), -1, 1));
  const gdot = R.gPrev !== null && dt > 0 ? (gam - R.gPrev) / dt : 0;
  R.gPrev = gam;
  if (fleet.active === "shuttle") {
    // (the Shuttle, no engine to go around on: its own terminal guidance — src/shuttle/taem.ts —, flown by the same laws)
    const out = this.airFlight.last?.out;
    // (flown to where it believes it is: src/shuttle/navigation.ts — nothing off with its aids alive; the last feet by its radar altimeters)
    const E = this.orbiterNavError(site.rwy ?? 0);
    const T3 = taemStep((R.taem ??= newTaem()), {
      along: sAl + E.along,
      across: xt + E.across,
      h: Math.max(hp + E.up, 0),
      agl: E.radar ? agl : Math.max(agl + E.up, 0),
      chi: Math.atan2(dot3(vh, rgt), dot3(vh, along)),
      gam,
      speed: sp,
      air: spAir,
      eas: Math.sqrt((2 * (out?.q ?? 0)) / 1.225),
      mach: out?.mach ?? 0,
      dt,
    });
    R.leg = T3.leg === "acquire" ? "join" : T3.leg === "cone" ? "spiral" : "final";
    R.prof = T3.phase ? { phase: T3.phase, aim: shuttleProfile(sAl).aim, td: SHUTTLE_LANDING.td, h: T3.hRef } : undefined;
    R.bank = T3.bank;
    // (the path turned no faster than 0.6 g, but on the final's own profile)
    let gRef = T3.gRef;
    const last = R.app?.gRef;
    if (T3.leg !== "final" && last !== undefined && dt > 0) {
      const rate = (0.6 * 9.81 * dt) / Math.max(sp, 50);
      gRef = clamp(gRef, last - rate, last + rate);
    }
    R.app = {
      along: sAl,
      across: xt,
      final: T3.leg === "final",
      agl,
      hp,
      speed: sp,
      gRef,
      gam,
      energy: { e: T3.energy, need: T3.need, toGo: T3.toGo, ld: 0, low: T3.energy < T3.need - 1500 },
    };
    const stall = (VESSELS.shuttle.aero.wing?.stall ?? 0.35) - 0.05;
    R.alpha = this.glideAlpha(R, gRef, gam, gdot, sp, T3.bank, agl, dt, stall, T3.phase ? 1.05 : 1.15, T3.gdotRef, spAir);
    this.airBrake = this.shuttle.byHand ? 1 - this.shuttle.lever : T3.brake;
    const vA = this.airVelocity(va);
    const kick = T3.phase && agl < 12 ? 1 - agl / 12 : 0;
    const att = attitudeFor(fr.s.x, lin(vA, 1 - kick, va, kick), R.alpha, T3.bank, fr.env.normal?.(fr.s.x));
    return { nose: fr.toLocal(att[2]), up: fr.toLocal(att[1]), throttle: 0 };
  }
  // (too high to make it — the gate over the final's start even at the steepest glide, 24°; the final's
  // corner even down its steepest slope, 19° —: the heading alignment cylinder, as the Shuttle's — a circle
  // tangent to the runway's axis at the final's start, on the craft's side, its radius a 29° bank's at the
  // speed then (6–12 km); flown round as many times as the height to lose asks, 17° down at most, and left
  // at its tangent, on the axis, heading down it, at the final's height. Straight in from 60 km out, 28 km
  // up, the final began 15 km high and dived at 20° into the runway; a spiral about no point drifted 25 km
  // off the axis and left it there, 900 m up)
  const dn = dot3(vh, along);
  const hT = finalGate();
  let hacRem = 0;
  if (R.spiral) {
    // (the circle shrunk as the craft slows, to a 29° bank's at its speed — the air brake brings it to 200 m/s:
    // kept at the 12 km it began with at 614 m/s, its last arc was 70 km for 34 km of glide left; begun at
    // 200 m/s's 7.5 km, the craft at 545 m/s flew 12 km wide of it)
    R.spiral.r = Math.max(Math.min(R.spiral.r, Math.max(sp, 180) ** 2 / (9.81 * Math.tan(0.5))), 6e3);
    const phi = Math.atan2(xt - R.spiral.side * R.spiral.r, sAl + 12e3);
    hacRem = (((R.spiral.side * (-R.spiral.side * (Math.PI / 2) - phi)) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    // (left at its tangent once down to the final's height — or below it anywhere: the legs below then)
    if ((hacRem < 0.35 && agl < hT + 500) || agl < hT - 300) R.spiral = undefined;
  }
  // (the final: within 6 km of the axis, heading down it — the turn onto it at the final's start
  // leaves the craft a turn's diameter off, ~4 km at 120 m/s: joined from there, not sent back to the
  // start behind it to turn again, and again)
  // (and before the threshold — or over the runway low, the flare and the wheels: past it 8 km up, heading
  // down it, a final flew on 50 km beyond the runway's far end)
  const onFinal = !R.spiral && sAl > -16e3 && (sAl < 0 || agl < 300) && Math.abs(xt) < 6e3 && dn > 0.5;
  // (the minima — the decision height on the final's shallow glide, game/procedures.ts —: stabilised, on to the
  // touchdown; not — over 25 m off the axis or the profile —, the missed approach. Twice at most: the third
  // approach lands whatever, as a pilot short of fuel would)
  if (onFinal && !R.ga && !R.dhSeen && R.prof && sAl < 0 && hp <= RUNWAY_DH) {
    R.dhSeen = true;
    const why = unstableWhy(xt, hp - R.prof.h);
    R.dhCheck = { across: xt, dh: hp - R.prof.h, ga: !!why && (R.gaN ?? 0) < 2 };
    if (why && (R.gaN ?? 0) < 2) this.goAround(why);
  }
  // (the missed approach flown — climbed out, turned back, out along the reciprocal, turned in at its hold 20
  // km out —: done heading down the axis again, the legs below — to the final's start — take the craft on)
  if (R.ga?.phase === "back" && dn > 0.9) {
    R.ga = undefined;
    R.dhSeen = undefined;
    this.onPilotMessage?.(tf("Missed approach done: {0} up — a new approach", `${(agl / 1000).toFixed(1)} km`));
  }
  if (R.ga) return this.missedStep(fr, R, along, rgt, sAl, xt, va, up, vh, gam, gdot, agl, dt);
  // (the energy managed: the craft's energy height — its height and its speed through the air's v²/2g — against what the way left
  // to the threshold asks at its best glide (Mach's own, a fifth kept for the turns), down to 130 m/s over it. Short of it, the
  // shortest way — to the final's start, no circuit flown away from the runway —, the air brake in, no steeper than the glide.
  // Before 26 Nov 2026 the speed alone was held, 170–230 m/s whatever the way left: handed over 106 km out at Mach 2.9, the
  // circuit's air brake full out for four minutes, the Ranger came down 5 to 20 km beside Edwards, four flights out of four)
  const E = APPROACH.energy && !!R.rescue;
  const g0 = 9.81;
  const eH = agl + (spAir * spAir) / (2 * g0);
  const toA = sub3(lin(T, 1, along, -12e3), x);
  const toAh = lin(toA, 1, up, -dot3(toA, up));
  const dA = Math.hypot(...toAh);
  // (off the final: to the final's start, the turn there onto the axis, the final; and the turn now towards that start — its radius at
  // the speed and a 31° bank's, 30 km at most: at Mach 3 a turn back is a hundred km of glide)
  const turnNow = Math.acos(clamp(dot3(vh, unitV(toAh)), -1, 1)) * Math.min((sp * sp) / (9.81 * Math.tan(0.6)), 30e3);
  // (inside the final's start already, short of energy — latched, R.inside —: the axis joined towards the threshold from there, the
  // turn onto the runway's course and the offset to close, the way left down it)
  const turnAlong = Math.acos(clamp(dn, -1, 1)) * Math.min((sp * sp) / (9.81 * Math.tan(0.6)), 30e3);
  const toGo = onFinal
    ? Math.max(-sAl, 0)
    : R.inside
      ? turnAlong + 1.2 * Math.abs(xt) + Math.max(-sAl, 0)
      : dA + 8e3 * Math.acos(clamp(dot3(unitV(toAh), along), -1, 1)) + 12e3 + turnNow;
  // (the glide's range from an energy height: under ~13 km of it — Mach 0.9 at 9 km — at the subsonic best glide, over it at the mean of
  // that and the one now: the craft slows through its supersonic glide, worst at Mach 2–3; a fifth kept for the turns. The energy the
  // way left asks: that range's inverse, down to 130 m/s over the threshold)
  const ld = 1.0 * this.bestGlide(spAir);
  const ldSub = 1.0 * this.bestGlide(Math.min(spAir, 220));
  const eEnd = (130 * 130) / (2 * g0),
    eSub = 13e3;
  const subRange = (eSub - eEnd) * ldSub;
  const eNeed = toGo <= subRange ? eEnd + toGo / ldSub : eSub + (toGo - subRange) / (0.5 * (ld + ldSub));
  const excess = eH - eNeed;
  // (kept on the final too: short of energy there, no spiral to lose height it does not have — 26 Nov 2026, the glide test from
  // Edwards's hand-over: on the final's start at 4.2 km and 163 m/s, its profile's height under it, a spiral, the energy gone)
  // (the energy managed only once the approach is short of it — 2.5 km of energy height under what the way left asks, latched for
  // the approach (R.rescue): its estimate's error on the glides that made it, 1.1–1.7 km under (26 Nov 2026, entry-glide.test.ts),
  // the approach as it always flew them; the one that did not, 6.5 km under)
  if (APPROACH.energy && excess < -2500) R.rescue = true;
  if (R.wide === undefined) R.wide = Math.abs(xt) > 20e3;
  if (!APPROACH.energy || !APPROACH.low || !R.rescue) R.lowEnergy = false;
  else if (excess < 0) R.lowEnergy = true;
  else if (excess > 1500) R.lowEnergy = false;
  const low = !!R.lowEnergy;
  // (short of energy: no spiral flown on — it is for height to lose —, the axis joined from where the craft is)
  if (low && R.spiral) R.spiral = undefined;
  // (short of energy inside the final's start — over 6 km off the axis, or not yet heading down it —: the axis joined towards the
  // threshold, not the start 12 km out behind — turned back there from 7 km out, a glide came down 10 km short; latched until the
  // final or a go-around)
  if (onFinal || R.ga || !APPROACH.energy) R.inside = undefined;
  else if (low && sAl > -12e3) R.inside = true;

  const spiralFrom = () => {
    if (!R.spiral) R.spiral = { side: Math.sign(xt) || 1, r: clamp(Math.max(sp, 180) ** 2 / (9.81 * Math.tan(0.5)), 6e3, 12e3) };
  };
  let bank: number,
    gRef: number,
    gdotRef = 0;
  if (R.spiral) {
    // (round the circle: the course its tangent's, turned in or out by the distance off it — atan of 1.5 ×
    // the error over the radius —, the bank its turn's own plus 1.2 × the course's error)
    R.leg = "spiral";
    const { side, r } = R.spiral;
    const pu = sAl + 12e3,
      pw = xt - side * r;
    const d = Math.hypot(pu, pw);
    const chi = Math.atan2(pw, pu) + side * (Math.PI / 2 + Math.atan((1.5 * (d - r)) / r));
    const psi = Math.atan2(dot3(vh, rgt), dn);
    const dpsi = Math.atan2(Math.sin(chi - psi), Math.cos(chi - psi));
    const turn = side * Math.atan((sp * sp) / (9.81 * r)) * clamp(2 - d / r, 0, 1);
    bank = clamp(1.2 * dpsi + turn, -0.6, 0.6);
    // (its energy managed — the height and the speed's to 200 m/s, against the gate's, 160 m/s at hT —: the whole turns
    // a banked glide of 1 in 4.5 asks, rounded down (a turned glide's best is 1 in 5.2: short of it, the air
    // brake and a steeper path lose the rest; past it nothing makes it up). By the height alone, rounded
    // up, the turns bled the speed: the final began 1.85 km up 15 km out at 135 m/s, sank short of the
    // runway and broke the gear)
    const per = 2 * Math.PI * r;
    const n = Math.max(
      0,
      Math.floor(((agl + Math.min(sp, 200) ** 2 / (2 * 9.81) - hT - (160 * 160) / (2 * 9.81)) * 4.5 - hacRem * r) / per),
    );
    // (the last turn's arc the path itself: down to the gate at its tangent, the speed let bleed to the
    // final's 160 m/s)
    gRef = clamp(-Math.atan2(Math.max(agl - hT, 0), Math.max(hacRem * r + n * per, 1500)), -0.42, -0.02);
    gRef -= clamp(0.004 * ((n > 0 ? 200 : 160) - sp), 0, 0.15);
  } else if (!onFinal) {
    // (far enough back: the axis joined — the course turned onto it as the offset closes, atan(xt/L)
    // off it, L about a turn's radius: no overshoot. Down the runway but wide: to the final's start.
    // Against it, closer: a circuit — downwind, a turn's diameter off the axis on the craft's side,
    // then abeam the final's start the turn towards the axis, rolled out on it. A glide path to the
    // gate over the final's start along the way still to fly.)
    const L0 = Math.max(6e3, (0.8 * Math.min(sp, 350) ** 2) / (9.81 * Math.tan(0.6)));
    const far = sAl < -(12e3 + 0.5 * Math.abs(xt) + L0);
    let tdir: Vec3 | null = null,
      dGo: number;
    bank = 0;
    if (R.inside) {
      const rT = Math.max(sp, 120) ** 2 / (9.81 * Math.tan(0.5));
      const off = Math.min(Math.atan2(Math.abs(xt), rT), 1.4);
      tdir = lin(along, Math.cos(off), rgt, -Math.sign(xt) * Math.sin(off));
      dGo = Math.max(-sAl, 1500);
      R.side = undefined;
      R.turning = false;
      R.leg = "join";
    } else if (far) {
      const off = Math.min(Math.atan2(Math.abs(xt), L0), 1.4);
      tdir = lin(along, Math.cos(off), rgt, -Math.sign(xt) * Math.sin(off));
      dGo = -12e3 - sAl + 0.5 * Math.abs(xt);
      R.side = undefined;
      R.turning = false;
      R.leg = "join";
    } else if ((dn >= 0.5 && !(E && R.turning && dn < 0.9)) || low || (E && APPROACH.far && !R.turning && Math.abs(xt) > 20e3)) {
      // (and far aside of the axis — over 20 km, the circuit's offset two or three times —: straight to the final's start, not down a
      // circuit's downwind parallel to the runway: handed over 88 km aside of Edwards, the downwind kept the 88 km for 50 km of glide)
      // (heading down the runway, or short of energy: to the final's start — a turn begun towards the axis is flown on to
      // 25° of it, not handed back and forth between the two at 60°)
      const toA = sub3(lin(T, 1, along, -12e3), x);
      tdir = unitV(lin(toA, 1, up, -dot3(toA, up)));
      const dToA = Math.hypot(...lin(toA, 1, up, -dot3(toA, up)));
      // (and the turn onto the axis there: an arc of ~8 km radius)
      dGo = dToA + 8e3 * Math.acos(clamp(dot3(tdir, along), -1, 1));
      // (the turn onto the axis led — begun its radius × tan(θ/2) before the final's start, θ the angle to turn: the axis joined
      // tangentially, as the far join flies it (atan(xt / r) off the runway's course). Flown into the start at 60–90°, the craft swung
      // 5 km through the axis at the bank's limit and went around at the minima — 26 Nov 2026, the glide test from Edwards's hand-over)
      const rT = Math.max(sp, 120) ** 2 / (9.81 * Math.tan(0.5));
      const theta = Math.acos(clamp(dot3(tdir, along), -1, 1));
      if (E && APPROACH.lead && dToA < rT * Math.tan(Math.min(theta, 2.6) / 2) + 500) {
        const off = Math.min(Math.atan2(Math.abs(xt), rT), 1.4);
        tdir = lin(along, Math.cos(off), rgt, -Math.sign(xt) * Math.sin(off));
      }
      R.side = undefined;
      R.turning = false;
      R.leg = "toStart";
    } else {
      // (the side kept once chosen: the turn crosses nothing, rolled out on the axis)
      const side = (R.side ??= Math.sign(xt) || 1);
      const Dd = clamp((2 * sp * sp) / (9.81 * Math.tan(0.6)), 4e3, 8e3);
      // (turned early when the height left would no longer bring the craft round the turn and down
      // the final to the runway — a glide ratio of 5.5, the turn's height counted: from a short final)
      const hNeed = (Math.max(-sAl, 0) + 500 + (Math.PI * Dd) / 2) / 5.5;
      if (!R.turning && sAl < -3e3 && agl < hNeed) R.turning = true;
      R.leg = sAl > -12e3 && !R.turning ? "downwind" : "turn";
      if (sAl > -12e3 && !R.turning) {
        // downwind: the line a turn's diameter off the axis joined (atan(e / 3 km), 40° at most)
        const e = xt - side * Dd;
        const off = Math.min(Math.atan2(Math.abs(e), 3000), 0.7);
        tdir = lin(along, -Math.cos(off), rgt, -Math.sign(e) * Math.sin(off));
        dGo = sAl + 12e3 + 0.5 * Math.abs(e) + (Math.PI * Dd) / 2;
      } else {
        // abeam the final's start (or sooner, low): the turn towards the axis, all the way round
        R.turning = true;
        bank = 0.6 * side;
        dGo = (Math.acos(clamp(dn, -1, 1)) * Dd) / 2;
      }
    }
    if (tdir) {
      const dpsi = Math.atan2(-dot3(cross(vh, tdir), up), dot3(vh, tdir));
      bank = clamp(1.4 * dpsi, -0.6, 0.6);
    }
    // (the gate, finalGate: ~2 km over the final's start, on its nominal steep slope — 3.5 km was above
    // the steepest: every final began with a dive onto it. Down to it 24° at most, the air brake out: the
    // energy of a hand-over 80 km out, 25 km up)
    gRef = clamp(-Math.atan2(Math.max(agl - hT, 0), Math.max(dGo, 1500)), -0.42, -0.035);
    // (short of energy: no steeper than the best glide)
    if (low) gRef = Math.max(gRef, -Math.atan(1 / ld));
    // (no spiral short of energy — under what the way left asks —: high on the geometry alone, a glide short of energy spiralled at the
    // final's start and came down short of the runway)
    if ((!E || !APPROACH.spiral || !low) && sp < 400 && sAl > -40e3 && agl > hT + dGo * Math.tan(0.42) + 500) spiralFrom();
  } else {
    R.side = undefined;
    R.turning = false;
    R.leg = "final";
    // (the final: the axis joined — the course to it atan(xt / 3 km) off the runway's, 40° at most:
    // the offset closed in ~20 s once near, a turn's width away from it in ~40 —, held; steep to
    // 300 m, then the flare)
    const dpsi = Math.atan2(dot3(vh, rgt), dot3(vh, along));
    // (two loops, the inner the faster: the track turned by the bank, 2.5 × its error — the track's own
    // time v / (2.5 g), ~7 s at 170 m/s —, the offset closed over 2.5 times that — the course to the axis
    // atan(xt / L), L = 2.5 v² / (2.5 g). A slower inner loop — 1.2, and L shrunk to the distance's third
    // — swung the craft across the axis: 430 m out of the circuit's turn, 30 m at the touchdown)
    const kB = 2.5;
    const want = -clamp(Math.atan2(xt, clamp((2.5 * sp * sp) / (9.81 * kB), 800, 3000)), -0.7, 0.7);
    // (held down to the touchdown — a crosswind drifts the craft off the axis in the last seconds
    // otherwise —, to 3° at most there: the wing low into the wind)
    const bMax = agl < 15 ? 0.05 + (0.45 * agl) / 15 : 0.5;
    // (the course's error integrated over 5 s, the last 600 m down: the wind's shear as the craft comes
    // down is a steady push across — 0.9° of bank only held the drift at 0.3 m/s, 9 m at the wheels; the
    // offset's own loop is slow by need, a turn's time over its inner one, and its integral too)
    if (agl < 600 && dt > 0) R.trkInt = clamp((R.trkInt ?? 0) + (dpsi - want) * dt, -0.1, 0.1);
    bank = clamp(-kB * (dpsi - want + (R.trkInt ?? 0) / 5), -bMax, bMax);
    // (the height down a profile to the touchdown aimed, 450 m past the threshold — landing.ts-free:
    // landingProfile below —, its slope followed and the height's error closed over ~4 s)
    const L = landingProfile(sAl, hp, sp, R.gOuter);
    if (
      (!E || !APPROACH.spiral || !low) &&
      R.gOuter === undefined &&
      sAl < -6e3 &&
      hp > landingProfile(sAl, 0, sp, { go: LANDING.goMax, lb: L.fix.lb }).h + 300
    )
      spiralFrom();
    if (L.freeze && R.gOuter === undefined) R.gOuter = L.fix;
    // (high over the profile — over 200 m —: down to 24° and the air brake full out (below), the height lost before the pull-up; at
    // 20° and the brake half out a final begun 800 m high was still 900 m up 1.5 km out — 26 Nov 2026, the glide test from Edwards)
    const highBy = hp - L.h;
    gRef = clamp(
      Math.atan(L.slope) + clamp((L.h - hp) / (Math.max(sp, 50) * 4), -0.12, 0.12),
      E && APPROACH.high && highBy > 200 ? -0.42 : -0.35,
      0.05,
    );
    R.highBy = highBy;
    // (over the threshold still well above the profile — 150 m and more, long and fast —: a go-around on the engines, not a landing
    // half way down the runway, nor a glide on past it out of energy into the ground beyond)
    if (E && APPROACH.high && !R.ga && sAl > -300 && sAl < 1500 && highBy > 150 && L.phase !== "rollout")
      this.goAround({ what: "high", by: highBy });
    // (the last metres: the sink eased to a touchdown a real gear takes — 0.6 m/s plus the height over
    // 4 s, whatever the parabola's tracking left: under 1 m/s at the wheels. Over 2.5 s, a flare floating
    // 2 m up past the touchdown point was pushed down at 1.6 m/s, 2.6 at the wheels)
    // (both measured from the ground under the craft: its rise along the track — the vertical speed less the
    // height's over it —, 1 s smoothed; a runway falling away 1 m a km — Edwards's 04, landed downhill into
    // the wind — floated the flare 2.5 km, the ground leaving as fast as the sink asked)
    if (dt > 0 && R.aglPrev !== undefined) {
      const rise = clamp(dot3(va, up) - (agl - R.aglPrev) / dt, -0.05 * Math.max(sp, 1), 0.05 * Math.max(sp, 1));
      R.gRise = (R.gRise ?? rise) + (rise - (R.gRise ?? rise)) * Math.min(dt, 1);
    }
    R.aglPrev = agl;
    const gS = Math.asin(clamp((R.gRise ?? 0) / Math.max(sp, 1), -0.05, 0.05));
    // (0.5 m/s at the wheels' height: the gear down the whole final since it is commanded — its drag there
    // — the tailwind's touchdown came at 1.1 m/s on 0.6)
    if (L.phase === "flare" || agl < 15) gRef = Math.max(gRef, gS - Math.asin(Math.min((0.5 + agl / 4) / Math.max(sp, 1), 0.5)));
    // (and past the touchdown point, still up, 0.6 m/s at least: the profile there is the runway, level — a
    // flare floated 2 m up for 12 s in a light wind, bled to 74 m/s and 20° of incidence, and dropped at 1.7)
    if (L.phase === "rollout" && agl > 0.2) gRef = Math.min(gRef, gS - Math.asin(Math.min(0.6 / Math.max(sp, 1), 0.5)));
    // (the slope's turn ahead — the pull-up, the flare —: its rate fed forward, half a second on)
    gdotRef = (Math.atan(landingProfile(sAl + sp * 0.5, hp, sp, L.fix).slope) - Math.atan(L.slope)) / 0.5;
    R.flareTau = L.phase === "flare" ? 1 : undefined;
    R.prof = { phase: L.phase, aim: L.aim, td: LANDING.td, h: L.h };
  }
  if (!onFinal) {
    R.highBy = undefined;
    R.gOuter = undefined;
    R.prof = undefined;
    R.trkInt = undefined;
    R.gRise = undefined;
    R.aglPrev = undefined;
    // (the path's angle turned no faster than 0.7 g more than the weight turns it — and the spiral's 34° of
    // bank on top, 2.2 g in all: into the spiral at 613 m/s the reference went from 24° down to 8° at once, the
    // pull-up 3.8 g; at 1.2 g, 2.8)
    const prev = R.app?.gRef;
    if (prev !== undefined && dt > 0) {
      const rate = (0.7 * 9.81 * dt) / Math.max(sp, 50);
      gRef = clamp(gRef, prev - rate, prev + rate);
    }
  }
  R.app = {
    along: sAl,
    across: xt,
    final: onFinal,
    agl,
    hp,
    speed: sp,
    gRef,
    gam,
    energy: { e: eH, need: eNeed, toGo, ld: 0.5 * (ld + ldSub), low },
  };
  // (the bank commanded now — the HUD's "cmd", the map's —: the approach's, not the entry guidance's last)
  R.bank = bank;
  const stall = (VESSELS[fleet.active].aero.wing?.stall ?? 0.35) - 0.05;
  R.alpha = this.glideAlpha(
    R,
    gRef,
    gam,
    gdot,
    sp,
    bank,
    agl,
    dt,
    stall,
    onFinal && R.flareTau !== undefined ? 1.1 : agl > 600 ? 1.6 : 1.35,
    gdotRef,
    spAir,
  );
  // (the air brake: the speed held down the steep slope, then bled on the shallow one; in the circuit —
  // downwind and its turn — the final's own speed, the turn then the 8 km the downwind's offset allows:
  // at 230 m/s it was 15 km across, the craft swung through the axis and back, low, and sank short)
  const circuit = R.leg === "downwind" || R.leg === "turn";
  // (on the final, the pilots' margin for a gusty or strong wind: the gusts' rise and half the wind past 5 m/s,
  // 15 m/s at most — a thunderstorm's 13 m/s gusting 21, shear and turbulence on top, left the craft short of
  // energy at the flare: down 460 m before the threshold at 3.6 m/s)
  const wx = this.weatherNow?.wind;
  const vAdd = onFinal && wx ? Math.min(wx.gust + 0.5 * Math.max(wx.u10 - 5, 0), 15) : 0;
  // (on the final, 160 m/s down the steep slope, 130 on the shallow one: eased down over the pull-up's heights,
  // 500 to 90 m — a step at the pull-up's start threw the air brake from half out to full in a frame, α
  // swinging 6° under it four times in 8 s)
  const vFinal = R.prof && R.prof.phase !== "outer" ? 130 + 30 * smooth01((hp - LANDING.hC) / (500 - LANDING.hC)) : 160;
  const vT = (!onFinal ? (circuit ? 170 : R.spiral ? 200 : 230) : E && APPROACH.high && (R.highBy ?? 0) > 150 ? 120 : vFinal) + vAdd;
  // (the speed through the air held: a head wind's ground speed short of it left the brake in, the wing fast)
  // (handed over far aside of the axis — over 20 km, R.wide — or found short of energy: the brake drawn in as the energy nears what the
  // way left asks and a 3 km margin, none under it, as before 7 km over it. Close to the axis the brake as it always was: the speed
  // brought to the circuit's early — flown fast low, the transonic drag took more than the brake, a glide 6 km aside came down short)
  this.airBrake =
    clamp((spAir - vT) / 50, 0, 1) *
    (onFinal || !APPROACH.energy || !APPROACH.brake || !(R.wide || R.rescue) ? 1 : clamp((excess - 3000) / 4000, 0, 1));
  // (the nose on the motion through the air, the wind's crab: the track kept by the bank, not by a slip;
  // the crab kicked out in the last 12 m — the nose onto the runway's track, the wheels touching straight)
  const vAir = this.airVelocity(va);
  const k = onFinal && agl < 12 ? 1 - agl / 12 : 0;
  const ax = attitudeFor(fr.s.x, lin(vAir, 1 - k, va, k), R.alpha, bank, fr.env.normal?.(fr.s.x));
  // (after a missed approach, the legs back to the final powered: the engines hold the speed — from its hold,
  // 3 km up and 20 km out, a glide round and down to the final's start was 400 m short at the minima)
  const thr = R.gaN && !onFinal ? clamp((vT - spAir) / 20, 0, 1) : 0;
  return { nose: fr.toLocal(ax[2]), up: fr.toLocal(ax[1]), throttle: thr };
}

/**
 * The missed approach (PLAN-AEROPORTS A5, game/procedures.ts): the engines on, the approach's state let go —
 * from the autopilot at the minima (`why`: what was not stabilised) or from the pilot (full throttle on the
 * entry autopilot's approach: TOGA). False when there is no runway approach to leave, or the wheels are down.
 */
function goAround(this: CameraController, why: { what: "axis" | "high" | "low"; by: number } | null = null): boolean {
  const R = this.entryRun;
  if (this.pilot.auto !== "entry" || !R || R.phase !== "glide" || !R.site?.runway || R.ga || this.rolling) return false;
  // (a glider: no engine to go around on — the pilot's key refused, in words; its minima missed, it lands as it can)
  if (fleet.active === "shuttle") {
    if (!why) this.onPilotMessage?.(t("No go-around: the Shuttle glides, its engines are dead — this approach is the one"));
    return !why;
  }
  R.ga = { phase: "climb" };
  R.gaN = (R.gaN ?? 0) + 1;
  R.gOuter = R.prof = R.trkInt = R.gRise = R.aglPrev = R.flareTau = R.spiral = R.side = undefined;
  R.turning = false;
  const by = unitsOf(this.s.units).fAlt(why ? why.by : 0);
  this.onPilotMessage?.(
    !why
      ? t("Go-around: climbing out on the engines")
      : why.what === "axis"
        ? tf("Go-around: {0} off the axis at the minima", by)
        : why.what === "high"
          ? tf("Go-around: {0} high at the minima", by)
          : tf("Go-around: {0} low at the minima", by),
  );
  return true;
}

/**
 * The missed approach flown: straight ahead on the engines, the axis held, climbing at 10° to 1 500 m; a left
 * turn back (34° of bank at 170 m/s: ~8.5 km across, the circuit's own); out along the reciprocal 8 km to the
 * left, climbing on to 3 km; at its hold 20 km out, a left turn back onto the axis — then the approach's legs
 * again. The engines hold the speed through the air (180 m/s climbing out, 170 after); the air brake in.
 */
function missedStep(
  this: CameraController,
  fr: NonNullable<ReturnType<CameraController["entryFrame"]>>,
  R: NonNullable<CameraController["entryRun"]>,
  along: Vec3,
  rgt: Vec3,
  sAl: number,
  xt: number,
  va: Vec3,
  up: Vec3,
  vh: Vec3,
  gam: number,
  gdot: number,
  agl: number,
  dt: number,
) {
  const G = R.ga!;
  const dn = dot3(vh, along);
  if (G.phase === "climb" && agl >= MISSED_TURN_H) G.phase = "turn";
  if (G.phase === "turn" && dn < -0.85) G.phase = "up";
  if (G.phase === "up" && sAl < MISSED_HOLD) G.phase = "back";
  const sp = Math.hypot(...va);
  let bank: number;
  if (G.phase === "turn") bank = -0.6;
  // (in at the hold: a left turn back onto the axis, its radius half the 8 km offset — the bank its own at the
  // speed: the circuit's turn, flown there at 230 m/s, crossed the axis by 6 km)
  else if (G.phase === "back") bank = -Math.min(Math.atan((sp * sp) / (9.81 * 0.5 * Math.abs(MISSED_SIDE))), 0.6);
  else {
    // (the course: ahead down the axis — back to it atan(xt / 3 km) —, or out along the reciprocal, its
    // line 8 km to the left joined as the circuit's downwind is — atan(e / 3 km), 40° at most)
    const e = G.phase === "climb" ? xt : xt - MISSED_SIDE;
    const off = Math.min(Math.atan2(Math.abs(e), 3000), G.phase === "climb" ? 0.3 : 0.7);
    const tdir = lin(along, G.phase === "climb" ? Math.cos(off) : -Math.cos(off), rgt, -Math.sign(e) * Math.sin(off));
    const dpsi = Math.atan2(-dot3(cross(vh, tdir), up), dot3(vh, tdir));
    bank = clamp(1.4 * dpsi, G.phase === "climb" ? -0.35 : -0.6, G.phase === "climb" ? 0.35 : 0.6);
  }
  const spAir = Math.hypot(...this.airVelocity(va));
  // (the climb at 10°, eased in no faster than the final's other turns of the path — 0.7 g over the weight's —,
  // levelled off at 3 km over ~10 s)
  let gRef = clamp((MISSED_TOP_H - agl) / (Math.max(sp, 50) * 10), -0.05, 0.17);
  const prev = R.app?.gRef;
  if (prev !== undefined && dt > 0) {
    const rate = (0.7 * 9.81 * dt) / Math.max(sp, 50);
    gRef = clamp(gRef, prev - rate, prev + rate);
  }
  R.leg = "missed";
  R.app = { along: sAl, across: xt, final: false, agl, speed: sp, gRef, gam };
  R.bank = bank;
  const stall = (VESSELS[fleet.active].aero.wing?.stall ?? 0.35) - 0.05;
  R.alpha = this.glideAlpha(R, gRef, gam, gdot, sp, bank, agl, dt, stall, 1.35, 0, spAir);
  this.airBrake = 0;
  const ax = attitudeFor(fr.s.x, this.airVelocity(va), R.alpha, bank, fr.env.normal?.(fr.s.x));
  const vT = G.phase === "climb" ? 180 : 170;
  return { nose: fr.toLocal(ax[2]), up: fr.toLocal(ax[1]), throttle: clamp(0.5 + (vT - spAir) / 25, 0, 1) };
}

/** A smoothstep on [0, 1]. */
function smooth01(x: number) {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
}

/** A ground-relative velocity [m/s, the entry frame's axes] made relative to the air: the wind taken off. */
function airVelocity(this: CameraController, va: Vec3): Vec3 {
  const w = this.windHome;
  return w ? sub3(va, [w[0] * C_MPS, w[1] * C_MPS, w[2] * C_MPS]) : va;
}

/** A crash (the damage on): the craft lost. */
function crashed(this: CameraController, why: string) {
  if (!this.damageOn || this.airFlight.failure) return;
  this.airFlight.failure = why;
  this.onCraftLost?.(why);
}

/**
 * The rollout after an autopilot's landing: the nose wheel steered along the runway — the course back
 * to its axis atan(xt / 150 m), 8° at most —, 4° a second at most; the pilot's yaw takes it over.
 */
function rolloutSteer(this: CameraController, upL: Vec3, dt: number, yawIn: number, lock?: number) {
  const site = this.rollSite;
  const cam = cameraFrame(this.s);
  const fr = site ? this.entryFrame(cam) : null;
  if (!site || !fr || Math.abs(yawIn) > 0.05) {
    this.rollSite = null;
    return;
  }
  const D = Math.PI / 180;
  const T = fr.place(site);
  const tu = fr.env.normal?.(T) ?? unitV(T);
  const pole = unitV(spinAxis(fr.body, this.nowTime()));
  const north = unitV(lin(pole, 1, tu, -dot3(pole, tu)));
  const east = cross(north, tu);
  const hd = (site.rwy ?? 0) * D;
  const along = lin(north, Math.cos(hd), east, Math.sin(hd));
  const rgt = cross(along, tu);
  const xt = dot3(sub3(fr.s.x, T), rgt);
  const w = clamp(Math.atan2(xt, 150), -8 * D, 8 * D);
  const want = lin(along, Math.cos(w), rgt, -Math.sin(w));
  const toC = (v: Vec3): Vec3 => [dot3(v, cam.right), dot3(v, cam.up), dot3(v, cam.fwd)];
  const U = unitV(toC(upL)),
    W0 = toC(fr.toLocal(want));
  const W = unitV(lin(W0, 1, U, -dot3(W0, U)));
  const S = this.shipMatrix();
  const Z: Vec3 = [S[0][2]!, S[1][2]!, S[2][2]!];
  const Zh = unitV(lin(Z, 1, U, -dot3(Z, U)));
  const a = Math.atan2(dot3(cross(Zh, W), U), dot3(Zh, W));
  // (rolling backwards or across: not a rollout)
  if (Math.abs(a) > 60 * D) {
    this.rollSite = null;
    return;
  }
  // (a gear of its own: the nose wheel steered onto the line — a turn about the ship's up the other way
  // from the wheel's left; without, the heading turned to it)
  if (lock !== undefined) {
    this.noseSteer = -clamp(1.5 * a, -lock, lock);
    return;
  }
  const simS = timeRate(this.s) * dt * 4.925490947e-6 * this.s.massSolar;
  const step = clamp(a, -4 * D * simS, 4 * D * simS);
  if (Math.abs(step) > 1e-7) this.rotateC(lin(U, step, U, 0));
  this.pilot.omega[1] = 0;
}

function groundAttitude(this: CameraController, up: Vec3) {
  const toC = (v: Vec3): Vec3 => {
    const cam = cameraFrame(this.s);
    return [dot3(v, cam.right), dot3(v, cam.up), dot3(v, cam.fwd)];
  };
  const S = this.shipMatrix();
  const col = (i: number): Vec3 => [S[0][i]!, S[1][i]!, S[2][i]!];
  const X = col(0),
    Z = col(2);
  const u = unitV(toC(up));
  const pitch = Math.asin(clamp(dot3(Z, u), -1, 1));
  const D = Math.PI / 180;
  const want = clamp(pitch, -3 * D, 15 * D);
  // Check the actual rotation direction of `cross(X, Z)` against `u` so clamping ALWAYS pulls pitch toward `want`
  // (never runaway-flips the ship backwards when pitching up past 15° during takeoff roll!)
  if (Math.abs(want - pitch) > 1e-6) {
    const sgn = dot3(cross(X, Z), u) >= 0 ? 1 : -1;
    this.rotateC(lin(X, sgn * (want - pitch), X, 0));
    this.pilot.omega[0] = 0;
  }
  const S2 = this.shipMatrix();
  const Y2: Vec3 = [S2[0][1]!, S2[1][1]!, S2[2][1]!],
    Z2: Vec3 = [S2[0][2]!, S2[1][2]!, S2[2][2]!];
  const uNow = unitV(toC(up));
  const u2 = unitV(lin(uNow, 1, Z2, -dot3(uNow, Z2)));
  const ra = Math.atan2(dot3(cross(Y2, u2), Z2), dot3(Y2, u2));
  if (Math.abs(ra) > 1e-6) this.rotateC(lin(Z2, ra, Z2, 0));
  this.pilot.omega[2] = 0;
}

/** The entry autopilot, for the map: its phase, the site (its place, body-centred home axes [M]), the
 *  guidance's predicted fall (likewise), its bank and miss. Null when off. */
function entryInfo(this: CameraController) {
  const R = this.entryRun;
  if (!R) return null;
  const cam = cameraFrame(this.s);
  const nav = this.ourNav(cam);
  const fr = this.entryFrame(cam);
  if (!fr) return null;
  const k = nav ? 1 / M_METRES : 1;
  const toMap = (x: Vec3): Vec3 => lin(x, k, x, 0);
  const path = R.guid?.last?.path.map((x) => toMap(x as Vec3)) ?? null;
  // (the site from here: the distance over the ground [m], and how far off the heading to it the
  // velocity runs [rad, > 0: the site to the left])
  let range = NaN,
    dpsi = NaN;
  if (R.site) {
    const up = fr.env.normal?.(fr.s.x) ?? unitV(fr.s.x);
    const place = fr.place(R.site);
    const pu = fr.env.normal?.(place) ?? unitV(place);
    range = Math.acos(clamp(dot3(up, pu), -1, 1)) * fr.env.R;
    const va = sub3(fr.s.v, fr.env.ground(fr.s.x));
    const vh = unitV(lin(va, 1, up, -dot3(va, up)));
    const tdir = unitV(lin(pu, 1, up, -dot3(pu, up)));
    dpsi = Math.atan2(-dot3(cross(vh, tdir), up), dot3(vh, tdir));
  }
  return {
    phase: R.phase,
    range,
    dpsi,
    body: fr.body,
    site: R.site ? { name: R.site.name, X: toMap(fr.place(R.site)) } : null,
    path,
    // (the bank flown — the guidance's damped against the phugoid in the entry —; the guidance's own beside)
    bank: R.phase === "entry" ? (R.bankFlown ?? R.bank) : R.bank,
    guidanceBank: R.bank,
    miss: R.guid?.lastMiss ?? null,
    tBurn: R.phase === "wait" ? R.tBurn - fr.now : null,
    dv: R.dv,
    plan: R.plan ?? null,
    ours: !!nav,
    app: R.app ?? null,
  };
}

/** The gear's alarm's memory (the take-off's climb): one flown craft at a time */
const GEAR_MODE4 = new GearWarn();
/** The flown craft in the air, for the displays: the flow (q, Mach, α, β), the heat, the skin, the load. */
function airInfo(this: CameraController) {
  const A = this.airFlight;
  const L = A.last;
  const V = VESSELS[fleet.active].aero;
  return {
    inAir: A.inAir,
    q: L?.out.q ?? 0,
    mach: L?.out.mach ?? 0,
    alpha: L?.out.alpha ?? 0,
    beta: L?.out.beta ?? 0,
    heat: L?.out.heat ?? 0,
    u: L?.u ?? null,
    rho: L?.air.rho ?? 0,
    glow: L?.air.gas.glow ?? null,
    lift: L?.out.L ?? 0,
    drag: L?.out.D ?? 0,
    // (the normal load, signed [g]; the buffet 0…1 — high incidence —; the incidence too high without the computer)
    nz: L ? L.out.F[1] / (fleet.massProps().mass * 9.80665) : 1,
    buffet: L?.out.buffet ?? 0,
    aoaWarn: !!L && fleet.active === "f35" && this.s.f35Law === "direct" && Math.abs(L.out.alpha) > 0.52,
    // (past the wing's lift peak — but the F-35 on its own law flies there under control, to 50°: no stall to say)
    // (nor in the entry: 40° held on purpose, the alarm red all the way down — 29 Dec 2026)
    stalled:
      (L?.out.stalled ?? false) &&
      (L?.out.mach ?? 0) < STALL_MACH &&
      !(fleet.active === "f35" && this.s.f35Law === "normal" && this.flightModeNow() === "plane"),
    h: L?.h ?? NaN,
    speed: L?.speed ?? 0,
    airT: L?.air.T ?? NaN,
    shield: A.skin.shield,
    hull: A.skin.hull,
    shieldMax: V.shield?.tMax ?? 0,
    hullMax: V.hull.tMax,
    g: A.g,
    gMax: V.gMax,
    gPeak: A.gPeak,
    margins: A.margins(),
    // (the outside pressure, what the hull holds now: the giants' depths — D1c)
    pressure: A.pressure(),
    failure: A.failure,
    damage: this.damageOn,
    body: A.body,
    rolling: !!this.rolling || !!this.local?.L.rolling,
    mode: this.flightModeNow(),
    antigrav: this.s.antigrav,
    flaps: A.cfg.flaps ?? 0,
    brake: A.cfg.brake ?? 0,
    gear: !!A.cfg.gear,
    // (the gear: commanded down, how far out; its alarm — the GPWS's mode 4A, game/gear-warn.ts: the gear up (its lever: lowered,
    // the alarm stops — it is coming), under 500 ft and 190 kt (the Ranger and the Shuttle, gliders: 200 m/s), coming down, not in
    // the take-off's climb; before 16 Nov 2026 every
    // aeroplane under 300 m and 150 m/s, the F-35 warned climbing out after its take-off and cruising level over hills)
    gearDown: this.gearDown,
    gearExt: this.gearExt,
    gearWarn:
      isPlane(fleet.active) &&
      GEAR_MODE4.step({
        inAir: A.inAir && !this.rolling,
        gearDown: this.gearDown || !!A.cfg.gear,
        agl: (A.cfg.agl ?? Infinity) - GEAR,
        speed: L?.speed ?? Infinity,
        vs: this.geoNow()?.vs ?? 0,
        glider: isSpacecraft(fleet.active),
      }),
    // (the wind there: its speed [m/s], where it blows from [°])
    wind: this.windNow,
    sf: this.sfFlown ? { ...this.sfFlown } : this.sfCmd ? { ...this.sfCmd } : null,
    sfU: this.sfDirector ? (this.shipAxesLocal(cameraFrame(this.s)).map((a) => dot3(a, this.sfDirector!)) as Vec3) : null,
    // (the approach's flight director — PLAN-APPROCHES AP7b —: the cue to put the flight path on, in the same axes)
    fdU: fdCue(this),
    ...this.attitudeNow(),
    // (the wing's incidences, for the HUD's angle-of-attack cues: the stall; the best lift-to-drag —
    // where the induced drag equals the zero-lift one, C_L = √(C_D0 π AR e))
    stallA: (L?.out.mach ?? 0) < STALL_MACH ? (V.wing?.stall ?? null) : null,
    bestA: V.wing && (L?.out.mach ?? 0) < STALL_MACH ? Math.sqrt((V.cdA0 / V.wing.S) * Math.PI * V.wing.AR * V.wing.e) / V.wing.cla : null,
  };
}

/**
 * The condensation trails this frame: drawn on from the main engines (their exhaust, when the air is
 * cold enough for it to freeze — contrails.ts) and the Ranger's wingtips (pulling hard in moist air),
 * carried with the air, aged; handed over in the ship's frame for the renderer. Null: none.
 */
function contrailsFrame(this: CameraController): { data: Float32Array<ArrayBuffer>; n: number } | null {
  this.contrailStep = null;
  const cam = cameraFrame(this.s);
  const fr = this.s.ship ? this.entryFrame(cam) : null;
  if (!fr || !fr.env.atm) {
    if (this.contrails.trails.length) this.contrails.clear();
    return null;
  }
  const x = fr.s.x;
  const ax = this.shipAxesLocal(cam).map((a) => fr.fromLocal(a)) as [Vec3, Vec3, Vec3];
  // (a ship-frame point in the body's frame)
  const at = (q: Vec3): Vec3 => [0, 1, 2].map((k) => x[k]! + ax[0][k]! * q[0] + ax[1][k]! * q[1] + ax[2][k]! * q[2]) as Vec3;
  const src: ContrailSource[] = [];
  // (an Earth-fixed point [m] in this frame, the home frame's way — the room's others' (netcraft relHome) —; null: no Earth view, or
  // over 40 km)
  const sfE = this.sfFrame(cam);
  const EVE = sfE ? earthView(this) : null;
  const ecefHere = (q: readonly number[], far = 40_000): Vec3 | null => {
    if (!sfE || !EVE) return null;
    const r = [q[0]! - EVE.p0[0]!, q[1]! - EVE.p0[1]!, q[2]! - EVE.p0[2]!] as Vec3;
    const l = Math.hypot(r[0], r[1], r[2]);
    if (l > far) return null;
    if (l < 1e-6) return [...x] as Vec3;
    const h = EVE.toHome(r);
    const hl = Math.hypot(...h);
    const d = fr.fromLocal(sfE.toLocal(lin(h, 1 / hl, h, 0))).map((c) => c * hl);
    return [0, 1, 2].map((k) => x[k]! + d[k]!) as Vec3;
  };
  const LA = this.airFlight.last;
  const V = VESSELS[fleet.active];
  if (LA && LA.air.rho > 0) {
    const f = this.pilot.fired;
    const thr = performance.now() - f.at < 300 ? f.throttle : 0;
    const e = engineTrail(thr, LA.air.rho, LA.air.T, LA.air.gas.R);
    // (from a little behind each exit: the exhaust condenses as it mixes)
    // (a launcher's: its smoke is the launch's own — controller/launchfx.ts)
    if (e > 0 && !this.ascent)
      V.jets.forEach((J, i) => J.main && !J.launch && src.push({ key: `e${i}`, p: at(lin(J.p, 1, J.d, 2)), kind: 0, str: e }));
    const wing = V.aero.wing;
    // (the A320's own — src/a320/effects.ts: its wing's vapour, its vortices in humid air, its inlets', its tyres',
    // a wet runway's spray —, in place of the generic wingtips')
    const tip = fleet.active === "a320" ? null : V.wingtip;
    if (fleet.active === "a320" && wing && this.s.a320Effects !== false) {
      const A = this.a320;
      const g = this.geoNow();
      const onGround = !!this.rolling || !!this.ourLanded;
      for (const f of (this.a320Fx ??= new A320Fx()).step({
        dt: Math.min(Math.max(fr.now - (this.a320FxAt ?? fr.now), 0), 0.25),
        cl: LA.out.q > 0 ? Math.abs(LA.out.L) / (LA.out.q * wing.S) : 0,
        rho: LA.air.rho,
        T: LA.air.T,
        speed: LA.speed,
        humidity: humidityOf(this.weatherNow),
        flap: A?.surfaces.flap ?? 0,
        onGround,
        gs: g?.gs ?? LA.speed,
        vz: g?.vs ?? 0,
        engines: A ? A.engines.map((e) => ({ n1: e.n1, rev: e.rev })) : [],
        wet: this.weatherNow?.rain ?? 0,
        legs: this.gearLast?.legs.map((l) => l.load) ?? null,
      }))
        src.push({
          key: f.key,
          p: at(f.q),
          kind: f.kind,
          str: f.str,
          ...(f.to ? { to: at(f.to) } : {}),
          ...(f.mid ? { mid: at(f.mid) } : {}),
        });
      this.a320FxAt = fr.now;
      // (the de-icing truck's boom spraying the wings — src/a320/services.ts —: its fluid's mist sweeping along the
      // right wing's upper surface, then the left's)
      const Gs = this.a320Ground;
      if (Gs?.on.has("deice") && Gs.deiceLeft > 0) {
        const u = (fr.now / 6) % 2;
        const side = u < 1 ? -1 : 1;
        const s = u % 1;
        src.push({ key: "a320deice", p: at([side * (3 + 13 * s), 2.3 + 0.9 * s, -0.5 - 3.5 * s]), kind: 7, str: 0.9 });
      }
    }

    // (the Shuttle's — src/shuttle/effects.ts: its tyres' smoke, its tips' vortices, the wet runway's spray, its power units' breath)
    if (fleet.active === "shuttle" && !this.ascent) {
      const g = this.geoNow();
      const S = this.shuttle;
      for (const f of S.fx.step({
        dt: Math.min(Math.max(fr.now - (S.fxAt ?? fr.now), 0), 0.25),
        cl: LA.out.q > 0 ? Math.abs(LA.out.L) / (LA.out.q * WING_AREA) : 0,
        rho: LA.air.rho,
        T: LA.air.T,
        speed: LA.speed,
        humidity: humidityOf(this.weatherNow),
        onGround: !!this.rolling || !!this.ourLanded,
        gs: g?.gs ?? LA.speed,
        vz: g?.vs ?? 0,
        wet: this.weatherNow?.rain ?? 0,
        legs: this.gearLast?.legs.map((l) => l.load) ?? null,
        apus: this.orbiter.state.apus.map((a) => a.speed / APU.norm),
      }))
        src.push({ key: f.key, p: at(f.q), kind: f.kind, str: f.str });
      S.fxAt = fr.now;
    }
    if (tip && wing && LA.out.q > 0) {
      const cl = Math.abs(LA.out.L) / (LA.out.q * wing.S);
      const t = tipTrail(cl, LA.air.rho, LA.air.T, LA.speed);
      if (t > 0)
        for (const sx of [1, -1]) src.push({ key: `t${sx}`, p: at([tip[0] * sx, tip[1], tip[2]]), kind: V.vapour ? 3 : 1, str: t });
      // (a fighter's: the vapour sheet over each wing pulling hard, its apex vortices at a high incidence)
      const vp = this.s.f35Vapour === false && fleet.active === "f35" ? undefined : V.vapour;
      if (vp) {
        const sh = sheetTrail(cl, LA.air.rho, LA.air.T, LA.speed);
        // (one sheet a wing, from the middle of its root and tip, laid along its span — contrails.ts KIND[2])
        if (sh > 0)
          for (const sx of [1, -1]) {
            const q: Vec3 = [((vp.root[0] + vp.tip[0]) / 2) * sx, (vp.root[1] + vp.tip[1]) / 2, (vp.root[2] + vp.tip[2]) / 2];
            src.push({ key: `v${sx}`, p: at(q), kind: 2, str: sh, side: ax[0] });
          }
        const apx = tipTrail(cl * Math.min(Math.max((LA.out.alpha - 0.22) / 0.2, 0), 1), LA.air.rho, LA.air.T, LA.speed);
        if (apx > 0)
          for (const sx of [1, -1]) src.push({ key: `x${sx}`, p: at([vp.apex[0] * sx, vp.apex[1], vp.apex[2]]), kind: 3, str: apx });
      }
    }
  }
  // (a rescue's: the orange smoke by the one waiting — controller/helitask.ts —, one plume bent by the wind; a helicopter flies in its
  // own air, not the planes' above)
  if (this.heliTask) {
    const m = heliTaskSmoke(this);
    const [p, mid, to] = m ? [ecefHere(m.p), ecefHere(m.mid), ecefHere(m.to)] : [];
    if (p && mid && to) src.push({ key: "heli-smoke", p, mid, to, kind: 11, str: 0.9 });
  }
  // (the others' — controller/helinet.ts)
  if (this.roomTasks.told.size)
    for (const m of roomSmokes(this)) {
      const [p, mid, to] = [ecefHere(m.p), ecefHere(m.mid), ecefHere(m.to)];
      if (p && mid && to) src.push({ key: `heli-smoke-${m.slot}`, p, mid, to, kind: 11, str: 0.9 });
    }
  // (the others' craft — docs/PLAN-RESEAU.md R1, controller/netcraft.ts —: their engines' trails, their
  // wingtips' threads and their vapour sheets, from where they are and how hard they pull, in this air)
  const NS = netFrame.ships;
  const sfn = NS.length && LA && LA.air.rho > 0 ? this.sfFrame(cam) : null;
  if (sfn && LA)
    for (const o of NS) {
      if (o.ghost || o.dist > 30_000) continue;
      const toHere = (h: Vec3): Vec3 => {
        const l = Math.hypot(...h);
        return l < 1e-9 ? [0, 0, 0] : (fr.fromLocal(sfn.toLocal(lin(h, 1 / l, h, 0))).map((c) => c * l) as Vec3);
      };
      const base = lin(x, 1, toHere(o.relHome), 1);
      const oa = o.axesHome.map((a) => fr.fromLocal(sfn.toLocal(a))) as [Vec3, Vec3, Vec3];
      const atO = (q: Vec3): Vec3 => [0, 1, 2].map((k) => base[k]! + oa[0][k]! * q[0] + oa[1][k]! * q[1] + oa[2][k]! * q[2]) as Vec3;
      const OV = VESSELS[o.id];
      const vis = o.state.vis;
      const speed = Math.hypot(...o.state.v);
      const key = `n${o.slot}`;
      // (a Space Shuttle climbing on its stack: its smoke is the launch's own — controller/launchfx.ts)
      const e = vis.shuttle?.tank ? 0 : engineTrail(vis.throttle, LA.air.rho, LA.air.T, LA.air.gas.R);
      if (e > 0) OV.jets.forEach((J, i) => J.main && src.push({ key: `${key}e${i}`, p: atO(lin(J.p, 1, J.d, 2)), kind: 0, str: e }));
      const tip = OV.wingtip;
      const cl = Math.abs(vis.cl);
      if (tip && OV.aero.wing && speed > 30) {
        const tt = tipTrail(cl, LA.air.rho, LA.air.T, speed);
        if (tt > 0)
          for (const sx of [1, -1])
            src.push({ key: `${key}t${sx}`, p: atO([tip[0] * sx, tip[1], tip[2]]), kind: OV.vapour ? 3 : 1, str: tt });
        const vp = this.s.f35Vapour === false ? undefined : OV.vapour;
        if (vp) {
          const sh = sheetTrail(cl, LA.air.rho, LA.air.T, speed);
          if (sh > 0)
            for (const sx of [1, -1]) {
              const q: Vec3 = [((vp.root[0] + vp.tip[0]) / 2) * sx, (vp.root[1] + vp.tip[1]) / 2, (vp.root[2] + vp.tip[2]) / 2];
              src.push({ key: `${key}v${sx}`, p: atO(q), kind: 2, str: sh, side: oa[0] });
            }
          const apx = tipTrail(cl * Math.min(Math.max((vis.alpha * (Math.PI / 180) - 0.22) / 0.2, 0), 1), LA.air.rho, LA.air.T, speed);
          if (apx > 0)
            for (const sx of [1, -1])
              src.push({ key: `${key}x${sx}`, p: atO([vp.apex[0] * sx, vp.apex[1], vp.apex[2]]), kind: 3, str: apx });
        }
      }
    }
  // (the real traffic — controller/traffic.ts —: the airliners' engines' trails in the air where each flies — its
  // own height's cold —, within 30 km)
  const TR = this.traffic?.planes.size ? this.trafficNow() : [];
  const earth = TR.length ? earthView(this) : null;
  const own = TR.length ? this.netOwn() : null;
  if (earth && own) {
    // Use the exact Earth → home → entry rotation used by the mesh. A radial ENU
    // approximation disagrees with WGS84's surface normal and displaces remote trails.
    const basis = (
      [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ] as Vec3[]
    ).map((v) => fr.fromLocal(earth.fr.toLocal(earth.toHome(v)))) as [Vec3, Vec3, Vec3];
    const toFrame = (q: readonly number[]): Vec3 => pointInFrame(q, earth.p0, x, basis);
    const rigs = new Set(
      this.trafficShips(this.viewController())
        .filter((c) => c.a320 && (this.trafficRigVisible?.(c) ?? true))
        .map((c) => c.uid),
    );
    const atm = solarBody("earth")!.atmosphere;
    for (const c of TR) {
      if (c.gnd || c.alt < 6000 || !c.mesh) continue;
      const d0 = c.p.map((v, k) => v - own.p[k]!);
      if (Math.hypot(d0[0]!, d0[1]!, d0[2]!) > 30_000) continue;
      const air = airAt(atm, c.alt);
      const e = engineTrail(0.8, air.rho, air.T, air.gas.R);
      if (e <= 0) continue;
      const A = attachmentScale(c.mesh, c.len, rigs.has(c.id));
      const anchors = ATTACHMENTS[A.model];
      const engines = "outerExhaust" in anchors ? [anchors.exhaust, anchors.outerExhaust] : [anchors.exhaust];
      for (const [engine, exhaust] of engines.entries()) {
        for (const sx of [1, -1]) {
          const offset = attachmentOffset(A, [sx * exhaust[0], exhaust[1], exhaust[2]], c.right, c.up, c.fwd);
          const q = c.p.map((v, k) => v + offset[k]!);
          src.push({
            key: `a${c.id}:${engine}:${sx}`,
            p: toFrame(q),
            kind: 0,
            str: e,
          });
        }
      }
    }
    // (the airliners near — the airport view's, PLAN-AEROPORT-AAA V14 —: the A320's own effects — a320/effects.ts: the wing's vapour,
    // the tip and flap vortices in humid air, the inlet vortex at take-off power, the tyres' smoke at the touchdown, a wet runway's
    // spray, the reversers' flow — from each one's flight and configuration (trafficConfig), scaled to its size, in the weather here;
    // the six nearest within 10 km. Before 26 Nov 2026 the flown A320's alone)
    // (those moving only — one at rest makes none of them; parked by the dozen about the A320 at its stand, they took the six places
    // from the airliners landing, 26 Nov 2026 —, the one the airport view films first)
    const filmed = airportState()?.current ?? airportState()?.filler ?? null;
    const dOwn = (c: (typeof TR)[number]) => Math.hypot(...c.p.map((v, k) => v - own.p[k]!)) - (c.id === filmed ? 1e9 : 0);
    const near = TR.filter(
      (c) => c.mesh && Math.hypot(...c.v) > 3 && (c.id === filmed || Math.hypot(...c.p.map((v, k) => v - own.p[k]!)) < 12_000),
    )
      .sort((a, b) => dOwn(a) - dOwn(b))
      .slice(0, 6);
    const hum = humidityOf(this.weatherNow);
    const wet = this.weatherNow?.rain ?? 0;
    for (const c of near) {
      const presented = trafficPresentation(c, this.trafficClock?.() ?? Date.now() / 1000);
      let T = this.trafficFx.get(c.id);
      if (T?.drawnAt !== undefined && (presented.at < T.drawnAt || presented.at - T.drawnAt > 20)) T = undefined;
      const primeContacts = !T;
      if (!T) this.trafficFx.set(c.id, (T = { fx: new A320Fx(), at: fr.now }));
      const dt = Math.min(Math.max(presented.at - (T.drawnAt ?? presented.at), 0), 0.25);
      T.drawnAt = presented.at;
      T.at = fr.now;
      const K = { ...presented.config, n1: presented.pose.n1, rev: presented.pose.rev };
      const air = airAt(atm, Math.max(c.alt, 0));
      const gs = Math.hypot(...c.v);
      const speed = c.airspeed ?? gs;
      const A = attachmentScale(c.mesh!, c.len, rigs.has(c.id));
      const k = A.scale;
      const pose = trafficMatrices(A.model, c.gear, presented.pose);
      // Estimated family wing loading and bank load, in the shared traffic profile; airspeed for condensation, ground speed for wheels.
      const q = 0.5 * air.rho * speed * speed;
      const W = profileOf(c.type, c.len).wingLoad * 122.6 * k * k;
      const geo = cartToGeodetic(WGS84_A, WGS84_F, c.p as Vec3);
      const normal = [Math.cos(geo.lat) * Math.cos(geo.lon), Math.cos(geo.lat) * Math.sin(geo.lon), Math.sin(geo.lat)];
      const vz = c.gnd ? 0 : c.v.reduce((sum, v, i) => sum + v * normal[i]!, 0);
      const cl = c.gnd || q < 50 ? 0 : (W * Math.cos(c.pitch - c.alpha)) / (q * 122.6 * k * k * Math.max(0.5, Math.cos(c.bank)));
      for (const f of T.fx.step({
        primeContacts,
        dt,
        cl,
        rho: air.rho,
        T: air.T,
        speed,
        humidity: hum,
        flap: trafficFlapAngle(presented.pose.flap),
        onGround: c.gnd,
        gs,
        vz,
        engines: [
          { n1: K.n1, rev: K.rev },
          { n1: K.n1, rev: K.rev },
        ],
        wet,
        legs: c.gnd
          ? c.contact
            ? c.contact.map((load, i) => (load / 0.12) * W * (i === 0 ? 0.1 : 0.45))
            : [K.nose ? W * 0.1 : 0, W * 0.45, W * 0.45]
          : null,
      })) {
        if (A.model === "crj900" && f.key.startsWith("a320i")) continue;
        // (the A320 model's frame — x to the left, y up, z ahead — on the airliner's axes, at its size)
        const anchors = ATTACHMENTS[A.model];
        const outer = "outerInlet" in anchors && (f.key.startsWith("a320i") || f.key.startsWith("a320r")) ? anchors.outerInlet : null;
        const at = (p: readonly number[], outerEngine: boolean) => {
          const q = posedEmission(A.model, f.key, effectPoint(A.model, f.key, p), pose);
          if (outerEngine && outer) {
            q[0] += Math.sign(q[0]) * (outer[0] - anchors.inlet[0]);
            q[1] += outer[1] - anchors.inlet[1];
            q[2] += outer[2] - anchors.inlet[2];
          }
          const offset = attachmentOffset(A, q, c.right, c.up, c.fwd);
          return toFrame(c.p.map((v, j) => v + offset[j]!));
        };
        for (const outerEngine of outer ? [false, true] : [false])
          src.push({
            key: `x${c.id}${f.key}${outerEngine ? ":outer" : ""}`,
            p: at(f.q, outerEngine),
            kind: f.kind,
            str: f.str,
            ...(f.to ? { to: at(f.to, outerEngine) } : {}),
            ...(f.mid ? { mid: at(f.mid, outerEngine) } : {}),
          });
      }
    }
    if (this.trafficFx.size > 40) for (const id of this.trafficFx.keys()) if (!TR.some((c) => c.id === id)) this.trafficFx.delete(id);
  }
  // (the damage — PLAN-GUERRE-AAA W4, game/damage.ts —: a burning engine's black plume, a holed wing's or tank's trail; the flown
  // craft's from its own frame, each fleet member's from its place)
  if (LA && LA.air.rho > 0) {
    for (const m of smokePoints(this.damageOn ? this.craftDamage : null))
      src.push({ key: `dm${m.key}`, p: at(m.q), kind: m.kind, str: m.str });
    // (ours, and the room's others' — their damage sent with them, W4)
    const Wd: {
      k: string;
      P: { p: readonly number[]; fwd: readonly number[]; up: readonly number[] };
      d: Parameters<typeof smokePoints>[0];
    }[] = [
      ...(this.wing?.list ?? []).filter((w) => w.alive && w.dmg && damaged(w.dmg)).map((w) => ({ k: `${w.k}`, P: poseOf(w), d: w.dmg })),
      ...[...this.remoteWings].flatMap(([slot, R]) =>
        R.list
          .filter((w) => !w.x && w.d)
          .map((w) => ({ k: `r${slot}:${w.k}`, P: { p: w.p, fwd: w.f, up: w.u }, d: damageRead(w.t === "a320" ? "a320" : "f35", w.d) })),
      ),
    ];
    const EJ = this.ejection;
    // (the AI's aircraft — the fleet's members, a fight's fighters on their flight model —: their engines' trails, their wingtips'
    // threads, their vapour sheets pulling hard, as the room's others' — Sam, 1 Dec 2026: « pareil pour les traînées, effets » — every
    // craft shows them, in every view)
    const CWt = this.combat?.status === "run" ? this.combat.world : null;
    const AIc: {
      key: string;
      P: { p: readonly number[]; fwd: readonly number[]; up: readonly number[] };
      throttle: number;
      n: number;
      V: number;
      alpha: number;
      m: number;
    }[] = [
      ...(this.wing?.list ?? [])
        .filter((w) => w.alive && w.jet.prof.id === "f35")
        .map((w) => ({
          key: `aw${w.k}`,
          P: poseOf(w),
          throttle: w.vis?.throttle ?? w.jet.throttle,
          n: w.jet.n,
          V: w.jet.V,
          alpha: w.jet.alpha,
          m: w.jet.mass,
        })),
      ...(CWt
        ? CWt.targets
            .filter((q) => q.alive && q.jet)
            .map((q) => ({
              key: `ab${q.id}`,
              // (where the craft is drawn — the world's globe mapping, not its flight model's tangent plane)
              P: { p: CWt.earthOf(q.p), fwd: CWt.earthDirOf(q.fwd, q.p), up: CWt.earthDirOf(q.up, q.p) },
              throttle: q.jet!.throttle + q.jet!.ab,
              n: q.jet!.n,
              V: q.jet!.V,
              alpha: q.jet!.alpha,
              m: q.jet!.mass,
            }))
        : []),
    ];
    const sfd = Wd.length || EJ || AIc.length ? this.sfFrame(cam) : null;
    const owd = sfd ? this.netOwn() : null;
    const EVd = sfd ? earthView(this) : null;
    if (sfd && owd && EVd) {
      // (an Earth-fixed point [m] in this frame: its offset from us into the home frame (the Earth's axes now), then the frame's — the
      // room's others' own way (netcraft relHome, above), not an east-north-up rebuilt by hand: the trails left beside their craft, 1 Dec
      // 2026 — « les traînées ne sont pas bien placées »)
      const here = (q: readonly number[]): Vec3 | null => {
        const r = [q[0]! - EVd.p0[0]!, q[1]! - EVd.p0[1]!, q[2]! - EVd.p0[2]!] as Vec3;
        const l = Math.hypot(r[0], r[1], r[2]);
        if (l > 40_000) return null;
        if (l < 1e-6) return [...x] as Vec3;
        const h = EVd.toHome(r);
        const hl = Math.hypot(...h);
        const d = fr.fromLocal(sfd.toLocal(lin(h, 1 / hl, h, 0))).map((c) => c * hl);
        return [0, 1, 2].map((k) => x[k]! + d[k]!) as Vec3;
      };
      // (the AI's aircraft's trails — the F-35's own figures: its exits, its wingtips, its vapour sheet's root to tip)
      if (LA && LA.air.rho > 0 && AIc.length) {
        const OV = VESSELS.f35;
        const S = OV.aero.wing?.S ?? 42.7;
        for (const a of AIc) {
          const left = [
            a.P.up[1]! * a.P.fwd[2]! - a.P.up[2]! * a.P.fwd[1]!,
            a.P.up[2]! * a.P.fwd[0]! - a.P.up[0]! * a.P.fwd[2]!,
            a.P.up[0]! * a.P.fwd[1]! - a.P.up[1]! * a.P.fwd[0]!,
          ];
          const at = (q: readonly number[]) => here(a.P.p.map((v, k) => v + left[k]! * q[0]! + a.P.up[k]! * q[1]! + a.P.fwd[k]! * q[2]!));
          const e = engineTrail(Math.min(a.throttle, 1), LA.air.rho, LA.air.T, LA.air.gas.R);
          if (e > 0)
            OV.jets.forEach((J, i) => {
              const q = J.main ? at(lin(J.p, 1, J.d, 2)) : null;
              if (q) src.push({ key: `${a.key}e${i}`, p: q, kind: 0, str: e });
            });
          const qd = 0.5 * LA.air.rho * a.V * a.V;
          const cl = qd > 0 ? Math.abs(a.n * a.m * 9.80665) / (qd * S) : 0;
          const tip = OV.wingtip;
          if (tip && a.V > 30) {
            const tt = tipTrail(cl, LA.air.rho, LA.air.T, a.V);
            if (tt > 0)
              for (const sx of [1, -1]) {
                const q = at([tip[0] * sx, tip[1], tip[2]]);
                if (q) src.push({ key: `${a.key}t${sx}`, p: q, kind: OV.vapour ? 3 : 1, str: tt });
              }
            const vp = this.s.f35Vapour === false ? undefined : OV.vapour;
            const sh = vp ? sheetTrail(cl, LA.air.rho, LA.air.T, a.V) : 0;
            if (vp && sh > 0)
              for (const sx of [1, -1])
                for (let k = 0; k < 6; k++) {
                  const f = k / 5;
                  const q = at([
                    (vp.root[0] + (vp.tip[0] - vp.root[0]) * f) * sx,
                    vp.root[1] + (vp.tip[1] - vp.root[1]) * f,
                    vp.root[2] + (vp.tip[2] - vp.root[2]) * f,
                  ]);
                  if (q) src.push({ key: `${a.key}v${sx}${k}`, p: q, kind: 2, str: sh * (0.7 + 0.3 * Math.sin(3 * f)) });
                }
          }
        }
      }
      // (an ejection — W5 —: the seat's rocket's smoke, its first second — balls (kind 12): a ribbon ten metres wide and
      // no longer was a square with dotted seams, 29 Dec 2026 —; the wreck's crash, a column of black smoke rising a minute
      // and a half)
      if (EJ) {
        if (EJ.E.t < 1.2 && EJ.E.t > 0.15) {
          const q = here(EJ.E.p.map((v, k) => v - EJ.E.up[k]! * 0.5));
          if (q)
            src.push({
              key: "ejr",
              p: q,
              kind: 12,
              str: Math.min((EJ.E.t - 0.15) / 0.1, 1) * (EJ.E.t < 0.6 ? 1 : 0.4 * (1 - (EJ.E.t - 0.6) / 0.6)),
            });
        }
        const C = EJ.crash;
        const age = C ? EJ.t - C.t : -1;
        if (C && age >= 0 && age < 90) {
          const nrm = C.p.map((v) => v / Math.hypot(...C.p));
          const q = here(C.p.map((v, k) => v + nrm[k]! * (3 + Math.min(age * 6, 320))));
          if (q) src.push({ key: "ejx", p: q, kind: 10, str: 1 });
        }
      }
      for (const w of Wd) {
        const P = w.P;
        const left = [
          P.up[1]! * P.fwd[2]! - P.up[2]! * P.fwd[1]!,
          P.up[2]! * P.fwd[0]! - P.up[0]! * P.fwd[2]!,
          P.up[0]! * P.fwd[1]! - P.up[1]! * P.fwd[0]!,
        ];
        for (const m of smokePoints(w.d)) {
          const q = here(P.p.map((v, k) => v + left[k]! * m.q[0] + P.up[k]! * m.q[1] + P.fwd[k]! * m.q[2]));
          if (!q) continue;
          src.push({
            key: `dw${w.k}${m.key}`,
            p: q,
            kind: m.kind,
            str: m.str,
          });
        }
      }
    }
  }
  // (the room's AI wingmen shot down — controller/wingmen.ts, their host's —: burning as their wrecks fall, from their
  // tails)
  const RWf = [...this.remoteWings].flatMap(([slot, R]) => R.list.filter((w) => w.x).map((w) => ({ slot, w })));
  const sfr = RWf.length ? this.sfFrame(cam) : null;
  const owr = sfr ? this.netOwn() : null;
  if (sfr && owr && LA && LA.air.rho > 0) {
    const [E, N, U] = [sfr.east, sfr.north, sfr.up].map((v) => fr.fromLocal(sfr.toLocal(v as Vec3))) as [Vec3, Vec3, Vec3];
    const Uo = owr.p.map((c) => c / Math.hypot(...owr.p));
    const Eo = [-Uo[1]!, Uo[0]!, 0].map((c, _, a) => c / (Math.hypot(a[0]!, a[1]!) || 1));
    const No = [Uo[1]! * Eo[2]! - Uo[2]! * Eo[1]!, Uo[2]! * Eo[0]! - Uo[0]! * Eo[2]!, Uo[0]! * Eo[1]! - Uo[1]! * Eo[0]!];
    for (const { slot, w } of RWf) {
      const r = w.p.map((v, k) => v - w.f[k]! * 8 - owr.p[k]!);
      if (Math.hypot(r[0]!, r[1]!, r[2]!) > 40_000) continue;
      const re = r[0]! * Eo[0]! + r[1]! * Eo[1]! + r[2]! * Eo[2]!,
        rn = r[0]! * No[0]! + r[1]! * No[1]! + r[2]! * No[2]!,
        ru = r[0]! * Uo[0]! + r[1]! * Uo[1]! + r[2]! * Uo[2]!;
      src.push({ key: `rw${slot}:${w.k}`, p: [0, 1, 2].map((k) => x[k]! + E[k]! * re + N[k]! * rn + U[k]! * ru) as Vec3, kind: 4, str: 1 });
    }
  }
  // (a fight's missiles: their motors' smoke — controller/combat.ts —, at their place from the craft in the
  // local east, north, up)
  const CB = this.combat;
  // (a point of the fight where it is on the Earth — the world's own mapping, CombatWorld.earthOf, on the ground's relief when asked —,
  // into this frame as the missiles' (ecefHere), up to 150 km; NaN: not placeable, left out. Until 2 Dec 2026 the units' smoke and the
  // far wrecks' were placed from the flown craft — the flat frame's difference to the fight's player, or the camera's globe mapping —:
  // after a cut, the craft put elsewhere, they rode along with it, a white sheet behind the F-35 on its final (PLAN-VIDEOS-PROMO PV4,
  // promo-mission runs 1–5: every smoke's head moving at the jet's speed, all jumping 115 km with it at the cut))
  const smokeAt = (w: readonly number[], onGround = false, lift = 0): Vec3 => {
    const W = CB?.world;
    if (!W) return [Number.NaN, Number.NaN, Number.NaN];
    let h = w[2]! + lift;
    if (onGround) {
      const rad = Math.PI / 180;
      const lat = W.geo.lat + w[1]! / (rad * 6_371_008.8);
      const lon = W.geo.lon + w[0]! / (rad * 6_371_008.8 * Math.cos(W.geo.lat * rad));
      h = groundRelief("earth", bodyFixedOf("earth", lat, lon, 0)) + lift;
    }
    return ecefHere(W.earthOf([w[0]!, w[1]!, h]), 150_000) ?? [Number.NaN, Number.NaN, Number.NaN];
  };
  const sf = CB?.last ? this.sfFrame(cam) : null;
  if (CB?.last && sf && LA && LA.air.rho > 0) {
    const P = CB.last;
    for (const m of CB.world.missiles) {
      // (the JSM flies on a turbojet — no motor's smoke: its « burn » is its fuel's endurance, 700 s —; run 2 of the cockpit clip, 2 Dec
      // 2026: a white rope 700 s long behind it filled the missile's view)
      if (!m.alive || m.kind === "jsm" || m.t > MISSILES[m.kind].burn + 0.5) continue;
      const r0 = [m.p[0] - P.p[0], m.p[1] - P.p[1], m.p[2] - P.p[2]];
      if (Math.hypot(r0[0]!, r0[1]!, r0[2]!) > 40_000) continue;
      // (where the missile is drawn — the world's globe mapping, CombatWorld.earthOf —, through the home frame as the others' trails)
      src.push({ key: `m${m.id}`, p: smokeAt(m.p), kind: 4, str: 1 });
    }
    // (the decoys — PLAN-RADAR-AAA RD8a —: a flare's white rope while it burns, a chaff bundle's puff as it blooms)
    for (const d of CB.world.decoys) {
      const burning = d.kind === "flare" ? d.t < 4.6 : d.t < 1.2;
      if (!burning) continue;
      const r = [d.p[0] - P.p[0], d.p[1] - P.p[1], d.p[2] - P.p[2]];
      if (Math.hypot(r[0]!, r[1]!, r[2]!) > 30_000) continue;
      src.push({ key: `d${d.id}`, p: smokeAt(d.p), kind: d.kind === "flare" ? 5 : 6, str: 1 });
    }
    // (an aircraft hit: its smoke, thicker the worse it is; destroyed, burning as it falls; crashed, a column of
    // smoke rising from where it hit for 45 s)
    const at = (w: [number, number, number], onGround = false, lift = 0): Vec3 => smokeAt(w, onGround, lift);
    for (const q of CB.world.targets) {
      // (a ground unit — the war mode —: hit, smoking from its engine deck; destroyed, a column of black smoke rising from its
      // wreck two minutes — its source climbing 5 m/s off the ground drawn, the wind leaning it)
      if (GROUND_MESH[q.kind] && !q.proxy) {
        const dead = q.alive ? null : CB.world.t - q.diedAt;
        const dmg = CB.world.damageOf(q);
        // (its explosion's debris and dust, its first 2.5 s: eight sources thrown out and up, slowing — their trails the plume's
        // streaks)
        if (dead !== null && dead < 2.5) {
          const big = q.kind === "bunker" ? 1.8 : q.kind === "sam" ? 1.3 : 1;
          const out = big * 22 * (1 - Math.exp(-dead / 0.5));
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * 2 * Math.PI + q.id;
            const tilt = 0.5 + 0.35 * Math.sin(k * 2.7 + q.id);
            const up = big * (2 + 30 * tilt * (1 - Math.exp(-dead / 0.7)) - 2.5 * dead * dead);
            src.push({
              key: `gx${q.id}:${k}`,
              p: at(
                [q.p[0] + Math.cos(a) * out * (1 - tilt * 0.5), q.p[1] + Math.sin(a) * out * (1 - tilt * 0.5), q.p[2]],
                true,
                Math.max(up, 0.5),
              ),
              kind: 4,
              str: 1,
            });
          }
        }
        if (dead !== null ? dead < 120 : dmg > 0.2)
          src.push({
            key: `g${q.id}`,
            p: at([q.p[0], q.p[1], q.p[2]], true, 3 + (dead !== null ? Math.min(dead * 5, 400) : 0)),
            kind: 4,
            str: dead !== null ? 1 : 0.3 + 0.6 * dmg,
          });
        continue;
      }
      // (a ship hit: smoke from its decks; sunk, a column rising a minute from where it settles)
      if (q.kind === "ship") {
        const sunk = q.alive ? null : CB.world.t - q.diedAt;
        const dmg = CB.world.damageOf(q);
        if (sunk !== null ? sunk < 60 : dmg > 0.1)
          src.push({
            key: `s${q.id}`,
            p: at([q.p[0], q.p[1], q.p[2] + 12 + (sunk !== null ? Math.min(sunk * 6, 300) : 0)]),
            kind: 4,
            str: sunk !== null ? 1 : 0.3 + 0.6 * dmg,
          });
        continue;
      }
      // (another player shot down — ui/netmatch.ts —: burning as his craft falls, from its tail)
      if (q.peer !== undefined && q.falling) {
        src.push({ key: `f${q.id}`, p: at([q.p[0] - q.fwd[0] * 8, q.p[1] - q.fwd[1] * 8, q.p[2] - q.fwd[2] * 8]), kind: 4, str: 1 });
        continue;
      }
      if (!q.ai) continue;
      const crashed = q.wreck && !Number.isNaN(q.wreck.crashedAt) ? CB.world.t - q.wreck.crashedAt : null;
      // (shot down — PLAN-VIDEOS-PROMO, Sam 2 Dec 2026: « une explosion, des effets, des fumées » —: its burning fuel's black smoke
      // (kind 10) from its tail as it falls and in the column where it crashed — the white (kind 4) before was lost against an evening
      // sky at 2 km —; its first 2.5 s the explosion's debris, eight sources thrown out from where it blew up and carried on by its
      // speed, braking, dropping — their trails the burst's black and white streaks)
      const W = q.wreck;
      const dead = q.alive ? null : CB.world.t - q.diedAt;
      // (an aircraft's smoke placed as the missiles' — the world's globe mapping, `earthOf`, through the home frame —: by `at`'s east,
      // north, up rebuilt by hand its points were drawn far off the wreck — run 7 of promo-combat, 2 Dec 2026: 480 black segments
      // handed to the renderer, none seen by the wreck —, the AI's trails' own mistake of 1 Dec)
      const atA = (w: [number, number, number]): Vec3 => smokeAt(w);
      if (W?.at && dead !== null && dead < 2.5) {
        const v0 = W.v0 ?? [0, 0, 0];
        const on = 0.45 * (1 - Math.exp(-dead / 0.45));
        const out = 28 * (1 - Math.exp(-dead / 0.35));
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * 2 * Math.PI + q.id;
          const el = 0.9 * Math.sin(k * 2.7 + q.id);
          const dir = [Math.cos(a) * Math.cos(el), Math.sin(a) * Math.cos(el), Math.sin(el)];
          src.push({
            key: `ax${q.id}:${k}`,
            p: atA([
              W.at[0] + v0[0] * on + dir[0]! * out,
              W.at[1] + v0[1] * on + dir[1]! * out,
              W.at[2] + v0[2] * on + dir[2]! * out - 4.9 * dead * dead,
            ]),
            kind: k % 2 ? 10 : 4,
            str: 1,
          });
        }
      }
      if (crashed !== null) {
        if (crashed < 45)
          src.push({ key: `c${q.id}`, p: atA([q.p[0], q.p[1], q.p[2] + Math.min(crashed * 7, 260)]), kind: W?.at ? 10 : 4, str: 1 });
      } else if (!q.alive) {
        if (q.wreck || CB.world.t - q.diedAt < 20)
          src.push({
            key: `w${q.id}`,
            p: atA([q.p[0] - q.fwd[0] * 6, q.p[1] - q.fwd[1] * 6, q.p[2] - q.fwd[2] * 6]),
            kind: W?.at ? 10 : 4,
            str: 1,
          });
      } else {
        const dmg = CB.world.damageOf(q);
        if (dmg > 0.15) src.push({ key: `w${q.id}`, p: atA(q.p), kind: 4, str: 0.25 + 0.5 * dmg });
      }
    }
  }
  // (shot down in a room — ui/netmatch.ts —: our own craft burning as it falls, from its tail; the crashes seen,
  // ours and the others', a column of smoke rising 45 s)
  if (CB?.last && sf && LA && LA.air.rho > 0) {
    const P = CB.last;
    const [E, N, U] = [sf.east, sf.north, sf.up].map((v) => fr.fromLocal(sf.toLocal(v as Vec3))) as [Vec3, Vec3, Vec3];
    const at = (w: [number, number, number]): Vec3 => {
      const r = [w[0] - P.p[0], w[1] - P.p[1], w[2] - P.p[2]];
      return [0, 1, 2].map((k) => x[k]! + E[k]! * r[0]! + N[k]! * r[1]! + U[k]! * r[2]!) as Vec3;
    };
    // (our own wreck from our own place — P is ours —; the crashes seen, the others' and ours, fixed to the Earth: smokeAt)
    if (CB.fall && CB.fall.endAt === null)
      src.push({ key: "own-fall", p: at([P.p[0] - P.fwd[0] * 8, P.p[1] - P.fwd[1] * 8, P.p[2] - P.fwd[2] * 8]), kind: 4, str: 1 });
    for (const c of CB.crashes ?? []) {
      const age = CB.t - c.t;
      if (age >= 0 && age < 45)
        src.push({ key: `x${c.key}${c.t.toFixed(1)}`, p: smokeAt([c.p[0], c.p[1], c.p[2] + Math.min(age * 7, 260)]), kind: 4, str: 1 });
    }
  }
  this.contrails.persist = fr.body === "earth" ? contrailPersistence(this.weatherNow) : 0;
  // (the smoke beyond reach or with no Earth view left out — smokeAt's NaN —, not drawn where it is not)
  const placed = src.filter((s) => !Number.isNaN(s.p[0]));
  this.contrails.step(fr.now, fr.body, fr.env.carry, placed);
  // (the step's inputs kept for the replay's tape — it plays the trails again from them)
  // (read in the camera's local axes — the view's mapping of the Earth's places, earthView's —, the ship's local axes: contrails.view)
  const axL = this.shipAxesLocal(cam) as [Vec3, Vec3, Vec3];
  const local = (d: Vec3): Vec3 => {
    const l = Math.hypot(d[0], d[1], d[2]);
    if (l < 1e-9) return [0, 0, 0];
    const u = fr.toLocal([d[0] / l, d[1] / l, d[2] / l]);
    return [u[0] * l, u[1] * l, u[2] * l];
  };
  this.contrailStep = { now: fr.now, body: fr.body, carry: fr.env.carry, src: placed, x: [...x] as Vec3, ax: axL, local };
  const n = this.contrails.view(fr.now, x, axL, this.contrailBuf, local);
  return n ? { data: this.contrailBuf, n } : null;
}

/** The flight path's angle over the local horizon [rad] (0 away from a body). */
function pathAngle(this: CameraController, cam: ReturnType<typeof cameraFrame>): number {
  const fr = this.sfFrame(cam);
  const v = fr ? Math.hypot(...fr.vRel) : 0;
  return fr && v > 0 ? Math.asin(clamp(dot3(fr.vRel, fr.up) / v, -1, 1)) : 0;
}

/**
 * The flight director's cue on the HUD (docs/PLAN-APPROCHES.md AP7b; controller/ils.ts flightDirector): where to put the flight
 * path vector — at the flight path's angle asked; off the air's track by a third of the bank still to take (8° at most), so that
 * the cue is met as that bank is reached — a "fly to" cue as a head-up display's guidance cue is. In the ship's axes, as `sfU`.
 */
function fdCue(c: CameraController): Vec3 | null {
  const F = c.flightDirector();
  if (!F) return null;
  const cam = cameraFrame(c.s);
  const fr = c.sfFrame(cam);
  if (!fr) return null;
  const va = sub3(fr.vRel, fr.wind);
  const vh = lin(va, 1, fr.up, -dot3(va, fr.up));
  if (Math.hypot(...vh) < 1) return null;
  const D = Math.PI / 180;
  const az = Math.atan2(dot3(vh, fr.east), dot3(vh, fr.north)) + clamp(F.dBank / 3, -8 * D, 8 * D);
  const cg = Math.cos(F.gamma);
  const dir = lin(lin(fr.north, Math.cos(az) * cg, fr.east, Math.sin(az) * cg), 1, fr.up, Math.sin(F.gamma));
  const u = fr.toLocal(dir);
  return c.shipAxesLocal(cam).map((a) => dot3(a, u)) as Vec3;
}

/** The flown craft's attitude over the ground below: pitch, bank (right: +), heading [rad]. */
function attitudeNow(this: CameraController): { pitch: number; bank: number; heading: number; velBank?: number } | Record<string, never> {
  const cam = cameraFrame(this.s);
  const fr = this.sfFrame(cam);
  if (!fr) return {};
  const ax = this.shipAxesLocal(cam).map((a) => fr.fromLocal(a));
  const [X, Y, Z] = ax as [Vec3, Vec3, Vec3];
  // (the bank about the velocity — the lift's roll from the vertical plane, what the entry's guidance commands
  // (entry.ts attitudeFor) —: at 40° of incidence the body's own bank about its nose is another angle)
  let velBank: number | undefined;
  if (Math.hypot(...fr.vRel) > 1) {
    const vh = unitV(fr.vRel);
    const n0 = lin(fr.up, 1, vh, -dot3(fr.up, vh));
    if (Math.hypot(...n0) > 1e-6) {
      const n = unitV(n0),
        right = cross(vh, n);
      const l = lin(Y, 1, vh, -dot3(Y, vh));
      velBank = Math.atan2(dot3(l, right), dot3(l, n));
    }
  }
  return {
    pitch: Math.asin(clamp(dot3(Z, fr.up), -1, 1)),
    bank: Math.atan2(dot3(X, fr.up), dot3(Y, fr.up)),
    heading: Math.atan2(dot3(Z, fr.east), dot3(Z, fr.north)),
    velBank,
  };
}

/** The flown craft's angular velocity, ship frame, right-handed [rad/s of its time] (the pilot's
 *  rates are the other way round; in the air they run on the craft's clock). */
function spinPhysical(this: CameraController): Vec3 {
  return [-this.pilot.omega[0], -this.pilot.omega[1], -this.pilot.omega[2]];
}

function measureSpin(this: CameraController) {
  const P = this.activePoseNow();
  if (!P) {
    this.spin = null;
    return;
  }
  const S = this.spin;
  if (S && P.t > S.t) {
    // (the rotation from the last axes to these: Σ eᵢ × R eᵢ = 2 sin θ k, Σ eᵢ·R eᵢ = 1 + 2 cos θ)
    let v: Vec3 = [0, 0, 0];
    let tr = 0;
    for (let i = 0; i < 3; i++) {
      v = lin(v, 1, cross(S.ax[i]!, P.ax[i]!), 0.5);
      tr += dot3(S.ax[i]!, P.ax[i]!);
    }
    const sn = Math.hypot(...v);
    const th = Math.atan2(sn, (tr - 1) / 2);
    const w = sn > 1e-12 ? lin(v, th / sn / (P.t - S.t), v, 0) : ([0, 0, 0] as Vec3);
    const k = 0.3;
    this.spin = { ax: P.ax, t: P.t, w: lin(S.w, 1 - k, w, k) };
  } else if (!S || P.t < S.t) this.spin = { ax: P.ax, t: P.t, w: [0, 0, 0] };
}

/** The flown assembly's centre of mass for coasting: its own (an assembly), else the craft's origin —
 *  a lone craft turns about it as flown. */
function coastCom(this: CameraController): Vec3 {
  return fleet.flownAssembly().length > 1 ? fleet.massProps().com : [0, 0, 0];
}

/** Puts these methods on the controller's prototype (controls.ts, once). */
export function installComputer(C: { prototype: CameraController }) {
  Object.assign(C.prototype, {
    fcContext,
    fcSiteTrack,
    fcPreview,
    localTrack,
    fcSetPlan,
    localPlanNow,
    fcExecute,
    fcClear,
    fcPlan,
    fcAboutHole,
    fcKerrInfo,
    fcKerrOp,
    fcBudget,
    burnsStep,
    glideAlpha,
    bestGlide,
    aglNow,
    approach,
    goAround,
    missedStep,
    crashed,
    rolloutSteer,
    groundAttitude,
    entryInfo,
    airInfo,
    airVelocity,
    contrailsFrame,
    pathAngle,
    attitudeNow,
    spinPhysical,
    measureSpin,
    coastCom,
  });
}

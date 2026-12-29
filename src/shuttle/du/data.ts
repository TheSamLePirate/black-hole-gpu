// What the Shuttle's displays show (docs/PLAN-NAVETTE-HELICOPTERES.md, N9): the flight's figures gathered once a frame, in the crew's
// units — feet, feet a second, nautical miles, knots, degrees, pounds — as the Shuttle Crew Operations Manual (2.7) has them on every
// display, whatever the game's units are. The displays (meds.ts, dps.ts) read nothing else.

import type { Props } from "../../a320/rig";
import { cameraFrame } from "../../camera";
import { secondsPerM } from "../../clock";
import type { CameraController } from "../../controls";
import { fleet } from "../../fleet";

import type { Settings } from "../../settings";
import { cartToGeodetic, WGS84_A, WGS84_F } from "../../system/ellipsoid";
import { geoidN } from "../../system/geoid-grid";
import { toBodyFixed } from "../../system/our-surface";
import { M_METRES } from "../../units";
import { enginePower, lostOf } from "../aborts";
import { type Engines, gaugeOf, RCS, type TankId, TANKS, valveOpen } from "../propulsion";
import { feeds, statusMatrix, stringsAlive } from "../computers";
import { airDataFrom, radarAlt } from "../navigation";
import { dpsWorld, imusAt, navWorld, type OrbiterState, type Power } from "../systems";
import type { ClimbData } from "./climb";
import { freshAlign, type Star } from "../alignment";
import { spin } from "../arm";
import type { ArmState } from "../armdrive";
import type { AlignData } from "./align";
import { CATALOGUE } from "../../controller/startrack";
import { middleOf } from "../payload";
import { freeOnShip } from "../../controller/arm";
import type { RelData } from "./relnav";
import type { MedsPages } from "./pages";

type V3 = [number, number, number];
const FT = 3.28084;
const KT = 1.943844;
const NM = 1852;
const D = 180 / Math.PI;

export interface MedsData {
  /** the scene's date; the seconds of its own clock */
  date: Date;
  t: number;
  mode: number;
  auto: boolean;
  onGround: boolean;
  // ---- attitude [deg]
  pitch: number;
  roll: number;
  heading: number;
  track: number;
  /** its rates [deg/s]: roll, pitch, yaw */
  rates: V3;
  alpha: number;
  beta: number;
  nz: number;
  // ---- the way: the height over the sea [ft], its rate [ft/s], the radar altimeter [ft] (null: over 5 000), the speeds
  h: number;
  hdot: number;
  ra: number | null;
  /** relative to the Earth, inertial [ft/s] */
  vrel: number;
  vi: number;
  mach: number;
  keas: number;
  /** dynamic pressure [psf], the drag's deceleration [ft/s²] */
  q: number;
  drag: number;
  lat: number;
  lon: number;
  // ---- the surfaces
  /** elevons left, right [deg, down +], the body flap [%], the rudder [deg], the speed brake: its place, its command [%] */
  elevon: [number, number];
  flap: number;
  rudder: number;
  brake: number;
  brakeCmd: number;
  gear: number;
  /** its weight [lb] */
  weight: number;
  /** each tank: the share left 0…1, its helium's pressure and the propellant's [psi]; the orbital engines' chamber pressure [%, left
   *  right]; the engines a burn uses; the thrusters firing (their names); the manifolds open (module, 1…5) */
  tanks: Record<TankId, ReturnType<typeof gaugeOf>>;
  pc: [number, number];
  engines: Engines;
  /** the forward module emptied: armed, under way */
  fwd: { arm: boolean; dump: boolean };
  firing: string[];
  manifolds: Record<"fwd" | "left" | "right", boolean[]>;
  throttle: number;
  // ---- guidance (null: none flown)
  site: { name: string; hdg: number /** its length, its half width [m] */; len: number; hw: number } | null;
  /** the height over the runway's threshold [ft]; the landing's profile phase */
  hRwy: number | null;
  profile: string;
  /** the way left to the runway [nm], along and across its axis from the threshold [ft], the energy over what the way asks [ft] */
  range: number | null;
  along: number | null;
  across: number | null;
  energy: number | null;
  hRef: number | null;
  leg: string;
  /** the entry's: the azimuth error [deg], the drag asked [ft/s²], the bank asked [deg], its phase */
  delaz: number | null;
  dref: number | null;
  bankCmd: number | null;
  /** flown by hand on the guidance's cue: how far its attitude is — up, right, rolled right [deg]; null: not so */
  err: V3 | null;
  phase: string;
  /** the orbit's apogee, perigee [nm]; the burn's: its change of speed, what is done of it [ft/s], its time to go [s] */
  orbit: { ha: number; hp: number } | null;
  burn: { dv: number; done: number; tgo: number /** how long it burns yet [s] */; left: number } | null;
  /** its climb, from its count on the pad to the tank gone (climb.ts); the speed over the ground gained a second [ft/s²] */
  climb: ClimbData | null;
  /** the attitude ball by its selector: the local horizon's, the stars', the one its button kept; its needles' full scales [deg, deg/s] */
  ball: { pitch: number; roll: number; yaw: number; ref: "LVLH" | "INRTL" | "REF" };
  scale: { err: V3; rate: number };
  /** where the air data come from: a probe, else worked out of the navigation (no wind in them); false: the probe asked gives none */
  air: "left" | "right" | "nav" | false;
  /** the compass's source as asked (its set's number), whether it has it; its course scale */
  hsi: { src: "NAV" | "TAC" | "MLS"; unit: number; ok: boolean; mode: "ENTRY" | "TAEM" | "APPROACH" };
  /** the head-up display's: how much is taken off it 0…3, its test picture */
  hud: { less: number; test: boolean };
  /** the station near it: where it is from its port (relnav.ts); null: none within 5 km */
  rel: RelData | null;
  /** what its radar looks at — the station, Hubble let go —: how far, how fast it goes [ft, ft/s] */
  radar: { range: number; rdot: number } | null;
  /** the seconds since its lift-off (null: begun in orbit) */
  met: number | null;
  arm: ArmState;
  /** its inertial units, its star trackers (SPEC 21 and 22) */
  align: AlignData;
  accel: number;
  /** its computers (computers.ts): the one that feeds each display processor's page, the systems' ones' (null: none, crossed out); a flight
   *  computer at work; the fault summary's line */
  gpc: { flight: (number | null)[]; sm: (number | null)[]; fly: boolean; fault: string };
  /** its systems (systems.ts), its electricity now; the main engines' chamber pressure [%]: left, centre, right */
  systems: OrbiterState;
  power: Power;
  mps: V3;
  /** the deck's properties: its switches; its displays' pages */
  deck: Props;
  pages: MedsPages;
}

/** The way from the attitude it has to the one asked: up, to the right, rolled right [deg] (`M`: the ship's axes — left, up, nose — by column). */
/** Whether its digital autopilot flies (AUTO) or the pilot (CSS): its entry's guidance, its count on the pad, any autopilot — the climb's, the
 *  aborts', the orbit's. The display and the deck's lights both read it (29 Dec 2026: the lights knew the entry and the landing alone). */
export const dapAuto = (c: CameraController): boolean => !!c.entryRun || !!c.pads.on || c.pilot.auto !== "none";

export function attitudeError(
  cue: { nose: readonly number[] | null; up: readonly number[] | null } | null,
  M: readonly (readonly number[])[],
): V3 | null {
  if (!cue?.nose) return null;
  const on = (v: readonly number[]) => [0, 1, 2].map((k) => v[0]! * M[0]![k]! + v[1]! * M[1]![k]! + v[2]! * M[2]![k]!) as V3;
  const n = on(cue.nose);
  const u = cue.up ? on(cue.up) : null;
  return [Math.atan2(n[1], n[2]) * D, -Math.atan2(n[0], n[2]) * D, u && Math.hypot(u[0], u[1]) > 0.1 ? -Math.atan2(u[0], u[1]) * D : 0];
}

/** An attitude read against a reference one (both: the ship's axes — left, up, nose — by column) [deg]: nose up, rolled right, nose right. */
export function attitudeFrom(
  ref: readonly (readonly number[])[],
  M: readonly (readonly number[])[],
): { pitch: number; roll: number; yaw: number } {
  // (the ship's left, up and nose on the reference's own)
  const R = [0, 1, 2].map((a) => [0, 1, 2].map((b) => ref[0]![a]! * M[0]![b]! + ref[1]![a]! * M[1]![b]! + ref[2]![a]! * M[2]![b]!));
  return {
    pitch: Math.asin(Math.min(Math.max(R[1]![2]!, -1), 1)) * D,
    roll: Math.atan2(R[1]![0]!, R[1]![1]!) * D,
    yaw: Math.atan2(-R[0]![2]!, R[2]![2]!) * D,
  };
}
/** The units' and the trackers' figures: each platform stands its own way in space, so that no two gimbals lock together. */
export function alignData(
  S: OrbiterState,
  P: Power,
  M: readonly (readonly number[])[],
  stars: readonly Star[],
  sight: AlignData["sight"],
): AlignData {
  const angles = SKEWED.map((ref) => {
    const a = attitudeFrom(ref, M);
    return [a.roll, a.pitch, a.yaw] as V3;
  }) as unknown as AlignData["angles"];
  const { y, z } = S.doors;
  return {
    ...{ state: S.align ?? freshAlign(), imus: imusAt(S, P), angles, acc: [-0.01, 0.01, -0.02] },
    ...{ stars, doors: [y > 0.98, z > 0.98], sight },
  };
}
const turned = (deg: number, axis: V3): [V3, V3, V3] => {
  const a = (deg * Math.PI) / 180;
  return [spin([1, 0, 0], axis, a), spin([0, 1, 0], axis, a), spin([0, 0, 1], axis, a)];
};
const SKEWED = [turned(0, [0, 0, 1]), turned(35, [0.6, 0, 0.8]), turned(-48, [0, 0.8, 0.6])] as const;
const STARS = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
] as const;
/** « UNIT » as engraved (panels F6, F8), by its switch's place */
const UNIT: Record<number, number> = { 1: 2, 2: 1, 3: 3 };

/** The computers as the displays have them. */
export function gpcData(S: OrbiterState, P: Power): MedsData["gpc"] {
  const W = dpsWorld(S, P);
  const orbit = S.phase === "orbit";
  const by = (sm: boolean) => [1, 2, 3, 4].map((k) => feeds(S.dps, W, k, sm, orbit));
  const M = statusMatrix(S.dps, W);
  // (« GPC 2 * 1 3 4 »: against which, by which)
  const against = [0, 1, 2, 3].map((j) => [0, 1, 2, 3].filter((i) => i !== j && M[i]![j]).map((i) => i + 1));
  const j = against.findIndex((a) => a.length);
  return {
    flight: by(false),
    sm: by(true),
    fly: stringsAlive(S.dps, W).some((x) => x),
    fault: j < 0 ? "" : `GPC ${j + 1} * ${against[j]!.join(" ")}`,
  };
}

let kept: { t: number; att: V3; rates: V3; v: number; accel: number } | null = null;

/** The climb's figures in the crew's units (controller/ascent.ts ascentNow; on its pad, its count's). */
function climbData(c: CameraController, f: { vrel: number; vi: number; h: number; hdot: number; q: number; nz: number }): ClimbData | null {
  const none = { apo: null, peri: null, out: [], abort: null, able: null, ahead: [], back: null };
  const flying = { vrel: f.vrel, vi: f.vi, h: f.h, hdot: f.hdot, q: f.q, nz: f.nz };
  if (c.pads.on) {
    const goal = c.launchGoal;
    const t = c.pads.count?.t ?? -540;
    return {
      ...none,
      ...flying,
      ...{ t, stage: "pad", power: 0, prop: 100, left: 0 },
      altNm: ((goal.altKm ?? 300) * 1000) / NM,
      inc: goal.incDeg ?? 51.6,
    };
  }
  const n = c.ascentNow();
  if (!n) return null;
  const home = c.ascentHome();
  const nm = (m: number) => (Number.isFinite(m) ? m / NM : null);
  return {
    ...flying,
    t: n.t,
    stage: n.stage,
    power: n.stage === "coast" ? 0 : n.power,
    prop: n.tank * 100,
    left: n.left,
    apo: nm(n.apoapsis),
    peri: nm(n.periapsis),
    altNm: (n.altKm * 1000) / NM,
    inc: n.incDeg,
    out: n.enginesOut,
    abort: n.abort,
    able: n.able,
    ahead: (c.ascent?.seen ?? []).map(([v, h]) => [v * FT, h * FT] as const),
    back: home ? { nm: home.d / NM, v: home.v * FT } : null,
  };
}

/** The rendezvous' figures (controller/docking.ts: the docking's geometry; docked, the port held). */
function relData(c: CameraController): RelData | null {
  const g = c.dockInfo;
  const V = c.docked ? c.dockedView : null;
  const A = V?.A ?? (g?.kind === "iss" ? g.A : null);
  if (!A || (!V && !g)) return null;
  const on = (v: V3): V3 => A.map((a) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2]) as V3;
  const nose = on((V ? V.sh : g!.sh)[2] as V3);
  const D = c.dockAuto;
  const at0 = g && !V ? on([0, 1, 2].map((k) => (g.ring[k]! - g.c[k]!) * M_METRES * FT) as V3) : ([0, 0, 0] as V3);
  const v = g && !V ? (on(g.vrel as V3).map((x) => x * FT) as V3) : ([0, 0, 0] as V3);
  const range = Math.hypot(...at0);
  return {
    range,
    rdot: range > 0.01 ? (at0[0] * v[0] + at0[1] * v[1] + at0[2] * v[2]) / range : 0,
    at: at0,
    v,
    along: V ? 0 : g!.along * FT,
    lateral: V ? 0 : g!.lateral * FT,
    angle: V ? 0 : g!.angle,
    phase: D?.phase ?? "",
    turned: ((D?.rdv?.turned ?? 0) * 180) / Math.PI,
    docked: !!V,
    z: c.shuttleProp.dap.z,
    nose: [nose[0], -nose[2]],
  };
}

/** What the radar's dish follows within 20 km: the station, else Hubble in sight. */
function radarData(c: CameraController, rel: RelData | null): MedsData["radar"] {
  if (rel) return rel.docked ? null : { range: rel.range, rdot: rel.rdot };
  const H = c.arm.state.load === "free" ? freeOnShip(c) : null;
  if (!H) return null;
  // (from the dish, on the bay's front sill)
  const p = middleOf(H).map((x, k) => x - [-2.4, 4, 9.5][k]!);
  const r = Math.hypot(...p);
  return r < 20e3 ? { range: r * FT, rdot: ((p[0]! * H.v[0] + p[1]! * H.v[1] + p[2]! * H.v[2]) / Math.max(r, 0.1)) * FT } : null;
}

export function medsData(
  c: CameraController,
  s: Settings,
  deck: Props,
  pages: MedsPages,
  date: Date,
  f: { mode: number; elevon: [number, number]; flap: number; rudder: number; brakeCmd: number; orbit: MedsData["orbit"] },
): MedsData | null {
  const cam = cameraFrame(s);
  const nav = c.ourNav(cam);
  const fr = c.sfFrame(cam);
  if (!nav || nav.ref !== "earth" || !fr) return null;
  const q = toBodyFixed("earth", nav.X, nav.t);
  const geo = cartToGeodetic(WGS84_A, WGS84_F, [q[0] * M_METRES, q[1] * M_METRES, q[2] * M_METRES]);
  const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const v = fr.vRel as V3;
  const [ve, vn, vz] = [dot(v, fr.east as V3), dot(v, fr.north as V3), dot(v, fr.up as V3)];
  const att = c.attitudeNow() as { pitch?: number; bank?: number; heading?: number };
  const now: V3 = [(att.bank ?? 0) * D, (att.pitch ?? 0) * D, (att.heading ?? 0) * D];
  const t = c.time * secondsPerM(s);
  const vNow = Math.hypot(...v);
  if (!kept || t < kept.t || t - kept.t > 1) kept = { t, att: now, rates: [0, 0, 0], v: vNow, accel: 0 };
  else if (t - kept.t > 0.15) {
    const dt = t - kept.t;
    kept = {
      t,
      att: now,
      rates: now.map((a, k) => (((a - kept!.att[k]! + 540) % 360) - 180) / dt) as V3,
      v: vNow,
      accel: (vNow - kept.v) / dt,
    };
  }
  const L = c.airFlight.last;
  const mass = fleet.massProps().mass;
  const prop = c.shuttleProp;
  const R = c.entryRun;
  const A = R?.app;
  const law = R?.law;
  const guided = law && R?.phase === "entry";
  const vr = Math.hypot(...v);
  // (the Earth's turn under it, eastward)
  const spin = 7.292115e-5 * (WGS84_A + geo.h) * Math.cos(geo.lat);
  const agl = fr.h;
  const vi = Math.hypot(ve + spin, vn, vz) * FT;
  const nz = c.rolling || c.ourLanded ? 1 : c.airFlight.g;
  const climb = climbData(c, { vrel: vr * FT, vi, h: agl * FT, hdot: vz * FT, q: (L?.out.q ?? 0) / 47.88, nz });
  if (climb && (climb.stage !== "pad" || c.pads.count)) pages.timer.follow(climb.t, t);
  const rel = relData(c);
  // ---- the selectors of the panels beside the displays
  const X = c.orbiter.state,
    W = navWorld(X, c.orbiter.power);
  const sel = (k: string) => Number(deck[`fdm/jsbsim/systems/${k}`] ?? 0);
  const M = c.shipMatrix();
  const from = sel("adi/attitude-select");
  const ball: MedsData["ball"] =
    from > 0
      ? { ...attitudeFrom(STARS, M), ref: "INRTL" }
      : from < 0 && c.orbiter.ref
        ? { ...attitudeFrom(c.orbiter.ref, M), ref: "REF" }
        : { pitch: now[1], roll: now[0], yaw: (now[2] + 360) % 360, ref: "LVLH" };
  const errScale = sel("adi/error-range-select"),
    rateScale = sel("adi/rate-range-select");
  // (the air data: a probe's; none out, the navigation's own speed over the still air)
  const airSel = sel("adi/air-data-select");
  const probe = airDataFrom(X.nav, W, airSel);
  const airOf = L?.air;
  const byNav = !probe && !!airOf && airOf.rho > 0;
  const mach = byNav ? vr / airOf.a : (L?.out.mach ?? 0);
  const keas = byNav ? vr * Math.sqrt(airOf.rho / 1.225) : Math.sqrt((2 * (L?.out.q ?? 0)) / 1.225);
  // (what it believes of its place, on the runway's axis: src/shuttle/navigation.ts)
  const E = R?.site ? c.orbiterNavError(R.site.rwy ?? 0) : { along: 0, across: 0, up: X.nav.err[2] };
  const src = sel("adi/hsi-source-select"),
    unit = UNIT[sel("adi/hsi-unit-select")] ?? 1;
  const set = src > 0 ? X.nav.tacan : src < 0 ? X.nav.mls : null;
  const by = set ? { along: 0, across: 0 } : E;
  const raSet = (sel("navigation/rdr-altm") ? 1 : 2) as 1 | 2;
  const side = c.s.shipMount === "cabin" && (c.cabinCam.eye?.[0] ?? 1) < 0 ? "plt" : "cdr";
  return {
    ball,
    scale: { err: errScale > 0 ? [10, 10, 25] : errScale < 0 ? [1, 1, 5] : [5, 5, 10], rate: rateScale > 0 ? 10 : rateScale < 0 ? 1 : 5 },
    air: probe ?? (airSel ? false : "nav"),
    hsi: {
      src: src > 0 ? "TAC" : src < 0 ? "MLS" : "NAV",
      unit,
      ok: !set || !!set[unit - 1],
      mode: (["APPROACH", "TAEM", "ENTRY"] as const)[Math.sign(sel("adi/hsi-mode-select")) + 1]!,
    },
    hud: { less: Number(deck[`kerr/hud-declutter-${side}`] ?? 0), test: sel(`hud/mode-switch-${side}`) === 2 },
    climb,
    rel,
    radar: radarData(c, rel),
    met: c.orbiter.liftoff === null ? null : t - c.orbiter.liftoff,
    arm: c.arm.state,
    align: alignData(X, c.orbiter.power, M, CATALOGUE, c.arm.sight.on ? c.arm.sight.mount : "off"),
    accel: kept.accel * FT,
    date,
    t,
    mode: f.mode,
    // (on its pad, the guidance that will take it up)
    auto: dapAuto(c),
    onGround: !!c.rolling || !!c.ourLanded,
    pitch: now[1],
    roll: now[0],
    heading: (now[2] + 360) % 360,
    track: vr > 1 ? (Math.atan2(ve, vn) * D + 360) % 360 : (now[2] + 360) % 360,
    rates: kept.rates,
    alpha: (L?.out.alpha ?? 0) * D,
    beta: (L?.out.beta ?? 0) * D,
    nz,
    h: (geo.h - geoidN(geo.lat, geo.lon) + E.up) * FT,
    hdot: vz * FT,
    // (the radar altimeter of the two its switch chooses)
    ra: agl * FT < 5000 && radarAlt(W, raSet) ? Math.max(agl * FT, 0) : null,
    vrel: vr * FT,
    vi,
    mach,
    keas: keas * KT,
    q: (L?.out.q ?? 0) / 47.88,
    drag: ((L?.out.D ?? 0) / mass) * FT,
    lat: geo.lat * D,
    lon: geo.lon * D,
    elevon: f.elevon,
    flap: f.flap,
    rudder: f.rudder,
    brake: c.shuttle.brake * 100,
    brakeCmd: f.brakeCmd * 100,
    gear: c.gearExt,
    weight: mass * 2.204623,
    tanks: Object.fromEntries(TANKS.map((k) => [k, gaugeOf(fleet.shuttle, prop.valves, k)])) as MedsData["tanks"],
    pc: [prop.levels[0]! * 104, prop.levels[1]! * 104],
    engines: prop.engines,
    fwd: { ...prop.fwd },
    firing: RCS.filter((_, i) => prop.levels[2 + i]! > 0.001).map((j) => j.id),
    manifolds: Object.fromEntries(
      (["fwd", "left", "right"] as const).map((m) => [
        m,
        [1, 2, 3, 4, 5].map((i) => valveOpen(prop.valves, `rcs/mfold-${m}-rcs-valve-${i}`)),
      ]),
    ) as MedsData["manifolds"],
    throttle: c.pilot.throttle,
    site: R?.site ? { name: R.site.name, hdg: R.site.rwy ?? 0, len: R.site.len ?? 3000, hw: R.site.hw ?? 45 } : null,
    hRwy: A ? Math.max((A.hp ?? A.agl) + E.up, 0) * FT : null,
    profile: R?.prof ? { outer: "OGS", preflare: "FLARE", inner: "IGS", flare: "FNL FLARE", rollout: "ROLLOUT" }[R.prof.phase] : "",
    range: A?.energy ? A.energy.toGo / NM : guided ? law.range / NM : null,
    along: A ? (A.along + by.along) * FT : null,
    across: A ? (A.across + by.across) * FT : null,
    energy: A?.energy ? (A.energy.e - A.energy.need) * FT : null,
    hRef: R?.prof ? R.prof.h * FT : null,
    leg: R?.taem ? R.taem.leg : "",
    delaz: guided ? law.delaz * D : null,
    dref: guided && law.cmd ? law.cmd.dref * FT : null,
    bankCmd: guided ? law.bank * D : null,
    err: attitudeError(c.pilot.director, c.shipMatrix()),
    phase: guided ? (law.cmd?.phase ?? "") : "",
    orbit: f.orbit,
    burn:
      R && (R.phase === "burn" || R.phase === "wait")
        ? { dv: R.dv * FT, done: R.done * FT, tgo: R.tBurn - t, left: (Math.max(R.dv - R.done, 0) * mass) / (prop.burn?.thrust || 53379) }
        : null,
    gpc: gpcData(c.orbiter.state, c.orbiter.power),
    systems: c.orbiter.state,
    power: c.orbiter.power,
    mps: [1, 0, 2].map((k) => (c.ascent && c.ascent.cut === null && !lostOf(c.ascent).includes(k) ? enginePower(c.ascent, k) : 0)) as V3,
    deck,
    pages,
  };
}

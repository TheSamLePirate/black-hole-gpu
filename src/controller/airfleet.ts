// The CameraController — the air fleet (docs/PLAN-GUERRE-AAA.md, W1): the craft flown near the Earth and those flying with
// it — the AI wingmen (controller/wingmen.ts: F-35s on the real aircraft's forces) and the craft added to it (an A320 on its
// own aerodynamics and engines — game/aijet.ts AI_PROFILES) —, one flown by the pilot, the others by the AI. Any member is
// taken over (the wheel, `__bh.camera.possess`): the pilot flies it from its pose, its speed, its configuration — the craft
// he leaves flown on by the AI where it was, in the place it took; all go on existing.
// (Its methods, out of controls.ts: installed on its prototype — `this` the controller.)

import { AI_PROFILES, AiJet, headingOf } from "../game/aijet";
import { type FleetOrder, orderLabel } from "../game/fleetorders";
import { gcDist } from "../game/flightplan";
import { holdRadius } from "../game/racetrack";
import { runwaySitesNear } from "../world/fieldsite";
import { lang } from "../i18n";
import { crossTurnNew } from "../game/formflow";
import { fleet } from "../fleet";
import { tr } from "../i18n";
import { cartToGeodetic, WGS84_A, WGS84_F } from "../system/ellipsoid";
import { FLEET_MAX, memberName, memberSlot, nameOf, poseOf, typeOf, type Wingman } from "./wingmen";
import type { CameraController } from "../controls";

declare module "../controls" {
  interface CameraController {
    fleetAdd: typeof fleetAdd;
    fleetMembers: typeof fleetMembers;
    possess: typeof possess;
    fleetOrder: typeof fleetOrder;
    fleetRemove: typeof fleetRemove;
    fleetLand: typeof fleetLand;
    /** the page's placing of the pilot in another craft of the fleet (main.ts): its type flown, its pose (fixed to the
     *  Earth [m, m/s]), its throttle, gear and fuel — why not, or null */
    onPossess?: (q: PossessTo) => string | null;
    /** the callsign of the airliner the pilot took over (it keeps it when he leaves it) */
    possessCs?: string | null;
  }
}

/** Where the pilot is put, taking a member over. */
export interface PossessTo {
  type: "f35" | "a320";
  p: [number, number, number];
  v: [number, number, number];
  fwd: [number, number, number];
  up: [number, number, number];
  throttle: number;
  gearDown: boolean;
  fuel: number;
}

/** A member of the fleet as shown (the wheel, the automation): its place in the flight, name, type, alive, its distance
 *  from its place in the formation [m]; the pilot's own craft first (k 1). */
export interface FleetMember {
  k: number;
  name: string;
  type: "f35" | "a320";
  alive: boolean;
  you: boolean;
  dist: number;
  mode: string;
  /** its role (a wingman, or on its own), its order said, its progress; its place (geodetic [°], over the sea [m]) and speed [m/s] */
  role: "wing" | "auto";
  order: string;
  phase: string;
  lat: number;
  lon: number;
  alt: number;
  spd: number;
}

type V3 = [number, number, number];
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: readonly number[], b: readonly number[]): V3 => [
  a[1]! * b[2]! - a[2]! * b[1]!,
  a[2]! * b[0]! - a[0]! * b[2]!,
  a[0]! * b[1]! - a[1]! * b[0]!,
];
const unit = (a: readonly number[]): V3 => {
  const l = Math.hypot(a[0]!, a[1]!, a[2]!) || 1;
  return [a[0]! / l, a[1]! / l, a[2]! / l];
};

/** A new member in the flight, at its own place `k`: its AI craft, flying in formation. */
function member(k: number, jet: AiJet, cs?: string): Wingman {
  const g = cartToGeodetic(WGS84_A, WGS84_F, jet.p as V3);
  return {
    k,
    jet,
    extra: true,
    ...(cs ? { cs } : {}),
    mode: "form",
    phase: "join",
    mem: { iA: 0, iU: 0 },
    hdg: headingOf(jet.p, jet.v),
    alt: g.h,
    brk: null,
    hold: null,
    home: null,
    target: null,
    aim120: jet.prof.id === "f35" ? 4 : 0,
    aim9x: jet.prof.id === "f35" ? 2 : 0,
    nextShot: 0,
    fired: [],
    hp: 100,
    alive: true,
    dist: 0,
    cmd: null,
    now: null,
    turn: crossTurnNew(),
  };
}

/** An AI craft of a type flying the pilot's pose now (its bank and incidence from his attitude), or null. */
function fromPilot(c: CameraController, type: "f35" | "a320"): AiJet | null {
  const o = c.netOwn();
  if (!o) return null;
  const J = new AiJet(o.p, o.v, fleet.fuel[type] ?? undefined, AI_PROFILES[type]);
  const V = Math.hypot(...o.v);
  if (V > 1) {
    const u = unit(o.v);
    const up0 = unit(o.p);
    const r0 = unit(cross(u, up0));
    const l0 = cross(r0, u);
    J.phi = Math.atan2(dot(o.up, r0), dot(o.up, l0));
    const lift = unit([0, 1, 2].map((k) => l0[k]! * Math.cos(J.phi) + r0[k]! * Math.sin(J.phi)));
    J.alpha = Math.atan2(dot(o.fwd, lift), dot(o.fwd, u));
  }
  J.throttle = Math.min(Math.max(c.pilot.throttle, 0), 1);
  J.gearDown = !!c.gearDown;
  if (c.ourLanded || c.rolling) J.gnd = { hdg: headingOf(o.p, o.fwd) };
  return J;
}

/**
 * A craft added to the fleet (W1): an A320 — or an F-35 — flown by the AI in the formation's next place behind the
 * leader, at his speed; `cs` its callsign. Why not, or null.
 */
function fleetAdd(this: CameraController, type: "f35" | "a320", cs?: string): string | null {
  if (fleet.active !== "f35" && fleet.active !== "a320") return tr({ fr: "Un F-35 ou un A320 en vol", en: "An F-35 or an A320 in flight" });
  const o = this.netOwn();
  if (!o || this.ourLanded || this.rolling) return tr({ fr: "En vol près de la Terre seulement", en: "In flight near the Earth only" });
  const W = (this.wing ??= { list: [], called: new Set(), callAt: -1e9, t: 0, away: 0, lastP: [...o.p] });
  const used = new Set(W.list.map((w) => w.k));
  let k = 5;
  while (used.has(k) && k <= FLEET_MAX) k++;
  if (k > FLEET_MAX) return tr({ fr: "La flotte est complète", en: "The fleet is full" });
  const lead = fleet.active === "a320" ? "a320" : "f35";
  const slot = memberSlot(this.s.formShape, k, this.s.formSpacing, lead, type);
  const p = [0, 1, 2].map((i) => o.p[i]! + o.right[i]! * slot.right - o.fwd[i]! * slot.back + o.up[i]! * slot.up);
  const J = new AiJet(p, o.v, undefined, AI_PROFILES[type]);
  J.throttle = 0.7;
  W.list.push(member(k, J, cs ?? (type === "a320" ? `AFR${100 + k}` : undefined)));
  W.list.sort((a, b) => a.k - b.k);
  const name = memberName(W.list.find((w) => w.k === k)!);
  this.onPilotMessage?.(tr({ fr: `${name} rejoint la formation`, en: `${name} joins the formation` }));
  return null;
}

/** The fleet as shown: the pilot's craft (k 1), then each member. */
function fleetMembers(this: CameraController): FleetMember[] {
  const g = this.geoNow();
  const you: FleetMember = {
    k: 1,
    name: tr({ fr: "Vous", en: "You" }),
    type: fleet.active === "a320" ? "a320" : "f35",
    alive: true,
    you: true,
    dist: 0,
    mode: "lead",
    role: "wing",
    order: tr({ fr: "pilote", en: "pilot" }),
    phase: "",
    lat: g?.lat ?? Number.NaN,
    lon: g?.lon ?? Number.NaN,
    alt: Math.round(this.jetFigures()?.h ?? g?.alt ?? 0),
    spd: Math.round(g?.gs ?? 0),
  };
  const fr = lang === "fr";
  return [
    you,
    ...(this.wing?.list ?? []).map((w) => ({
      k: w.k,
      name: memberName(w),
      type: typeOf(w),
      alive: w.alive,
      you: false,
      dist: Math.round(w.dist),
      mode: w.mode,
      role: w.role ?? "wing",
      order: orderLabel(w.role === "auto" ? w.order : null, fr),
      phase: w.ord?.phase ?? "",
      ...geo(w.jet.p),
      spd: Math.round(w.jet.V),
    })),
  ];
}

/**
 * The pilot takes over member `k` (W1): put in it — its type flown, from its pose, speed, throttle, gear and fuel —, the
 * craft he leaves flown on by the AI where it was, in the place `k` (its name kept for the place: « Deux »). In flight
 * only. Why not, or null.
 */
function possess(this: CameraController, k: number): string | null {
  const W = this.wing;
  const w = W?.list.find((x) => x.k === k);
  if (!W || !w) return tr({ fr: `Aucun appareil ${nameOf(k)} dans la flotte`, en: `No craft ${nameOf(k)} in the fleet` });
  if (!w.alive) return tr({ fr: `${memberName(w)} est perdu`, en: `${memberName(w)} is lost` });
  if (fleet.active !== "f35" && fleet.active !== "a320") return tr({ fr: "Un F-35 ou un A320 en vol", en: "An F-35 or an A320 in flight" });
  if (this.ourLanded || this.rolling || w.jet.gnd)
    return tr({ fr: "En vol seulement (pas au sol)", en: "In flight only (not on the ground)" });
  if (!this.onPossess) return tr({ fr: "Indisponible ici", en: "Not available here" });
  const from = fleet.active === "a320" ? "a320" : "f35";
  const left = fromPilot(this, from);
  if (!left) return tr({ fr: "En vol près de la Terre seulement", en: "In flight near the Earth only" });
  const P = poseOf(w);
  const to: PossessTo = {
    type: typeOf(w),
    p: [...P.p] as V3,
    v: [...P.v] as V3,
    fwd: unit(P.fwd),
    up: unit(P.up),
    throttle: w.jet.throttle,
    gearDown: w.jet.gearDown,
    fuel: w.jet.fuel,
  };
  const why = this.onPossess(to);
  if (why) return why;
  // (its flight plan, if it flew one: the pilot's now — his NAV flies it once engaged; the craft he leaves a wingman in the place)
  const route = w.order?.kind === "route" ? structuredClone(w.order.plan) : null;
  if (route) {
    this.nav.route = route;
    this.routeChanged();
  }
  // (the craft left: an AI member in the place taken — the airliner's callsign carried with it, the place's name else)
  const name = memberName(w);
  const left_ = member(k, left, from === "a320" ? (this.possessCs ?? "AFR001") : undefined);
  left_.extra = true;
  this.possessCs = w.cs ?? null;
  W.list[W.list.indexOf(w)] = left_;
  // (the leader's place moved by the swap — tens of metres —: not a placing, his flight kept)
  W.lastP = [...to.p];
  this.onPilotMessage?.(
    route
      ? tr({
          fr: `Vous pilotez ${name} — son plan de vol est le vôtre (NAV pour le suivre)`,
          en: `You fly ${name} — its flight plan is yours (NAV to fly it)`,
        })
      : tr({ fr: `Vous pilotez ${name}`, en: `You fly ${name}` }),
  );
  this.onRadio?.(tr({ fr: `${nameOf(k)} reprend votre place`, en: `${nameOf(k)} takes your place` }), "wingman");
  return null;
}

/** A place fixed to the Earth: geodetic latitude, longitude [°], its height over the ellipsoid [m]. */
function geo(p: readonly number[]) {
  const g = cartToGeodetic(WGS84_A, WGS84_F, p as V3);
  return { lat: (g.lat * 180) / Math.PI, lon: (g.lon * 180) / Math.PI, alt: Math.round(g.h) };
}

/**
 * An order to member k (W2 — game/fleetorders.ts): `form` back in the formation as a wingman; any other and it flies on its own (its role
 * `auto`: the leader's flight orders no longer its) — hold (a racetrack over its fix), orbit, goto, route (a flight plan), follow, land;
 * `rtb` lands at the nearest field. Why not, or null.
 */
function fleetOrder(this: CameraController, k: number, o: FleetOrder): string | null {
  const w = this.wing?.list.find((x) => x.k === k);
  if (!w) return tr({ fr: `Aucun appareil ${nameOf(k)} dans la flotte`, en: `No craft ${nameOf(k)} in the fleet` });
  if (!w.alive) return tr({ fr: `${memberName(w)} est perdu`, en: `${memberName(w)} is lost` });
  if (o.kind === "rtb") return this.fleetLand(k);
  if (o.kind === "follow" && (o.target === k || (o.target !== 1 && !this.wing?.list.some((x) => x.k === o.target && x.alive))))
    return tr({ fr: "Personne à suivre là", en: "Nobody to follow there" });
  if (o.kind === "route" && o.plan.wps.length < 1) return tr({ fr: "Plan de vol vide", en: "Empty flight plan" });
  w.mem = { iA: 0, iU: 0 };
  w.phase = "run";
  w.td = null;
  w.ord = { phase: "" };
  if (o.kind === "form") {
    w.role = "wing";
    w.order = null;
    w.mode = "form";
    w.hold = null;
  } else {
    w.role = "auto";
    w.order = structuredClone(o);
    if (o.kind === "hold") {
      w.mode = "hold";
      w.alt = o.alt;
      w.hold = { fix: o.fix, R: { inbound: headingOf(w.jet.p, w.jet.v), leg: 8000, radius: holdRadius(o.spd) } };
    } else w.mode = "order";
  }
  const said = orderLabel(o, lang === "fr");
  this.onRadio?.(`${memberName(w)}, ${said}`, "wingman");
  this.onPilotMessage?.(`${memberName(w)} : ${said}`);
  return null;
}

/** Member k lands at the nearest field with a runway it can use (within 300 km). Why not, or null. */
function fleetLand(this: CameraController, k: number): string | null {
  const w = this.wing?.list.find((x) => x.k === k && x.alive);
  if (!w) return tr({ fr: `Aucun appareil ${nameOf(k)} dans la flotte`, en: `No craft ${nameOf(k)} in the fleet` });
  const g = geo(w.jet.p);
  // (an airliner's runway: 1 800 m at least; the F-35's 1 200)
  const fields = runwaySitesNear(g.lat, g.lon, 300_000, w.jet.prof.id === "a320" ? 1800 : 1200).filter((f) => Number.isFinite(f.rwy));
  if (!fields.length) return tr({ fr: "Aucun terrain à moins de 300 km", en: "No field within 300 km" });
  const f = fields.reduce((a, b) => (gcDist(g, a) <= gcDist(g, b) ? a : b));
  return this.fleetOrder(k, {
    kind: "land",
    field: { name: f.icao ?? f.name, lat: f.lat, lon: f.lon, elev: f.elev ?? 0, hdg: f.rwy ?? 0 },
  });
}

/** Member k sent away (out of the fleet). */
function fleetRemove(this: CameraController, k: number): string | null {
  const W = this.wing;
  const w = W?.list.find((x) => x.k === k);
  if (!W || !w) return tr({ fr: `Aucun appareil ${nameOf(k)} dans la flotte`, en: `No craft ${nameOf(k)} in the fleet` });
  W.list = W.list.filter((x) => x !== w);
  // (one of the setting's wingmen: their count one less, so it is not mustered again)
  if (!w.extra && (this.s.wingmen ?? 0) > 0) this.s.wingmen = Math.max(0, (this.s.wingmen ?? 0) - 1);
  this.onPilotMessage?.(tr({ fr: `${memberName(w)} quitte la flotte`, en: `${memberName(w)} leaves the fleet` }));
  return null;
}

export function installAirfleet(C: { prototype: CameraController }) {
  Object.assign(C.prototype, { fleetAdd, fleetMembers, possess, fleetOrder, fleetRemove, fleetLand });
}

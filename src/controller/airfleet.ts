// The CameraController — the air fleet (docs/PLAN-GUERRE-AAA.md, W1): the craft flown near the Earth and those flying with
// it — the AI wingmen (controller/wingmen.ts: F-35s on the real aircraft's forces) and the craft added to it (an A320 on its
// own aerodynamics and engines — game/aijet.ts AI_PROFILES) —, one flown by the pilot, the others by the AI. Any member is
// taken over (the wheel, `__bh.camera.possess`): the pilot flies it from its pose, its speed, its configuration — the craft
// he leaves flown on by the AI where it was, in the place it took; all go on existing.
// (Its methods, out of controls.ts: installed on its prototype — `this` the controller.)

import { AI_PROFILES, AiJet, headingOf } from "../game/aijet";
import { damaged, effectsOf } from "../game/damage";
import { type FleetOrder, HIJACK, type InterceptOutcome, orderLabel } from "../game/fleetorders";
import { gcCourse, gcDest } from "../game/flightplan";
import { MESH } from "../game/airtypes";
import { profileOf } from "../traffic/profile";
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
import { earthView } from "./netcraft";

declare module "../controls" {
  interface CameraController {
    fleetAdd: typeof fleetAdd;
    fleetMembers: typeof fleetMembers;
    possess: typeof possess;
    fleetOrder: typeof fleetOrder;
    fleetRemove: typeof fleetRemove;
    fleetLand: typeof fleetLand;
    fleetTakeTraffic: typeof fleetTakeTraffic;
    fleetDivert: typeof fleetDivert;
    fleetKillEngine: typeof fleetKillEngine;
    interceptRequest: typeof interceptRequest;
    interceptAct: typeof interceptAct;
    hijackComply: typeof hijackComply;
    hijackStep: typeof hijackStep;
    inView: typeof inView;
    /** the pilot intercepted and told to land (W3): the field, by whom, since when [s], warned, followed */
    hijack?: { field: LandField; by: number; since: number; warned: boolean; complied: boolean; engine: boolean } | null;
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
  // (ejected — W5 —: the pilot under his canopy or landed, his own craft a wreck: taken into another, none left behind)
  const ejected = !!this.ejection;
  if (!ejected && (this.ourLanded || this.rolling))
    return tr({ fr: "En vol seulement (pas au sol)", en: "In flight only (not on the ground)" });
  if (w.jet.gnd) return tr({ fr: `${memberName(w)} est au sol`, en: `${memberName(w)} is on the ground` });
  if (!this.onPossess) return tr({ fr: "Indisponible ici", en: "Not available here" });
  const from = fleet.active === "a320" ? "a320" : "f35";
  const left = ejected ? null : fromPilot(this, from);
  if (!left && !ejected) return tr({ fr: "En vol près de la Terre seulement", en: "In flight near the Earth only" });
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
  // (the damage goes with each craft — W4 —: the pilot's to the craft he leaves, the member's to him)
  const mine = ejected ? null : (this.craftDamage ?? null);
  // (confirm onPossess succeeds BEFORE destroying ejection state — Lot S4)
  const why = this.onPossess(to);
  if (why) return why;
  if (ejected) this.ejectEnd();
  // (nothing of the craft left flies the one taken — its automations, holds and NAV stay behind, the AI's now: FLT-4's rule for a
  // craft changed. V7's explorer found an ILS, an orbit, the tanker's rendezvous or the AP carried into a wingman of the same type:
  // the page's onPossess switches the vessel — which clears them — only when the type changes)
  this.clearAircraftModes();
  // (TEXACO taken over — W8 —: the pilot the tanker's captain once the swap is made)
  const tanker = !!w.texaco;
  this.craftDamage = w.dmg ?? null;
  this.damageA320();
  // (its flight plan, if it flew one: the pilot's now — his NAV flies it once engaged; the craft he leaves a wingman in the place)
  const route = w.order?.kind === "route" ? structuredClone(w.order.plan) : null;
  if (route) {
    this.nav.route = route;
    this.routeChanged();
  }
  // (the craft left: an AI member in the place taken — the airliner's callsign carried with it, the place's name else)
  const name = memberName(w);
  // (a real flight of another family flown on the A320's model — Sam, 1 Dec 2026: said)
  const model =
    w.airliner && !/^A3[12]/.test(w.airliner.type)
      ? tr({ fr: ` — ${w.airliner.type}, modèle de vol A320`, en: ` — ${w.airliner.type}, A320 flight model` })
      : "";
  if (!left) {
    // (ejected: the member taken out of the fleet — the pilot in it now, nobody left behind)
    this.possessCs = w.cs ?? null;
    W.list.splice(W.list.indexOf(w), 1);
    W.lastP = [...to.p];
    this.onPilotMessage?.(tr({ fr: `Vous pilotez ${name}${model}`, en: `You fly ${name}${model}` }));
    this.onRadio?.(tr({ fr: `${nameOf(k)} : vous avez les commandes`, en: `${nameOf(k)}: you have control` }), "wingman");
    return null;
  }
  const left_ = member(k, left, from === "a320" ? (this.possessCs ?? "AFR001") : undefined);
  left_.extra = true;
  if (mine && damaged(mine)) {
    left_.dmg = mine;
    left_.jet.damage = effectsOf(mine);
  }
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
      : tr({ fr: `Vous pilotez ${name}${model}`, en: `You fly ${name}${model}` }),
  );
  this.onRadio?.(tr({ fr: `${nameOf(k)} reprend votre place`, en: `${nameOf(k)} takes your place` }), "wingman");
  if (tanker) this.texacoTaken(k);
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
  this.onPilotMessage?.(tr({ fr: `${memberName(w)} : ${said}`, en: `${memberName(w)}: ${said}` }));
  return null;
}

/** Member k lands at the nearest field with a runway it can use (within 300 km). Why not, or null. */
function fleetLand(this: CameraController, k: number): string | null {
  const w = this.wing?.list.find((x) => x.k === k && x.alive);
  if (!w) return tr({ fr: `Aucun appareil ${nameOf(k)} dans la flotte`, en: `No craft ${nameOf(k)} in the fleet` });
  const f = nearestField(w.jet.p, w.jet.prof.id === "a320");
  if (!f) return tr({ fr: "Aucun terrain à moins de 300 km", en: "No field within 300 km" });
  return this.fleetOrder(k, { kind: "land", field: f });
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

/** A field to land at (its threshold, its landing heading [°], its elevation over the sea [m]). */
type LandField = Extract<FleetOrder, { kind: "land" }>["field"];

/** The nearest field a craft at `p` (fixed to the Earth) lands on — an airliner's 1 800 m of runway, an F-35's 1 200 —; null: none in 300 km. */
function nearestField(p: readonly number[], airliner: boolean): LandField | null {
  const g = geo(p);
  const fields = runwaySitesNear(g.lat, g.lon, 300_000, airliner ? 1800 : 1200).filter((f) => Number.isFinite(f.rwy));
  if (!fields.length) return null;
  const f = fields.reduce((a, b) => (gcDist(g, a) <= gcDist(g, b) ? a : b));
  return { name: f.icao ?? f.name, lat: f.lat, lon: f.lon, elev: f.elev ?? 0, hdg: f.rwy ?? 0 };
}

/** the mass of a family's airliner over the A320's (its aerodynamics scaled: game/aijet.ts massScale) */
const FAMILY_MASS = { light: 0.1, regional: 0.6, narrow: 1, heavy: 3.6 } as const;

/**
 * A real flight taken over (W3 — Sam: « n'importe quel vol »): out of the feed (`trafficTaken`), into the fleet at its place, speed
 * and heading, flown by the AI on the A320's aerodynamics scaled to its family's mass, drawn as it was (its mesh, its callsign's
 * livery); flying on its way (a point 300 km ahead at its height and speed) — on its own. Its place in the fleet, or why not.
 */
function fleetTakeTraffic(this: CameraController, id: string): number | string {
  const want = id.replace(/^trf:/, "").trim().toUpperCase();
  const T = this.trafficNow().find((x) => x.id.toUpperCase() === want || x.cs.trim().toUpperCase() === want);
  if (!T) return tr({ fr: `Aucun vol ${id} entendu`, en: `No flight ${id} heard` });
  if (T.gnd) return tr({ fr: `${T.cs || T.id} est au sol`, en: `${T.cs || T.id} is on the ground` });
  const o = this.netOwn();
  if (!o) return tr({ fr: "Près de la Terre seulement", en: "Near the Earth only" });
  const W = (this.wing ??= { list: [], called: new Set(), callAt: -1e9, t: 0, away: 0, lastP: [...o.p] });
  const used = new Set(W.list.map((w) => w.k));
  let k = 5;
  while (used.has(k) && k <= FLEET_MAX) k++;
  if (k > FLEET_MAX) return tr({ fr: "La flotte est complète", en: "The fleet is full" });
  // (its place: the plain mesh's origin is 3.22 m over its wheels, the AI's 1.74 — controller/wingmen.ts linerCraft)
  const lift = 3.22 - AI_PROFILES.a320.gear;
  const p = T.p.map((x, i) => x - T.up[i]! * lift);
  const J = new AiJet(p, T.v, undefined, AI_PROFILES.a320);
  J.massScale = FAMILY_MASS[profileOf(T.type, T.len).family];
  J.throttle = 0.7;
  const cs = T.cs.trim() || T.id.toUpperCase();
  const m = member(k, J, cs);
  m.airliner = { type: T.type || "A320", mesh: T.mesh ?? "a320t", len: T.len || MESH.a320t.len, span: T.span || 34, reg: T.reg, hex: T.id };
  W.list.push(m);
  W.list.sort((a, b) => a.k - b.k);
  (this.trafficTaken ??= new Set()).add(T.id);
  const g = geo(p);
  const V = Math.hypot(...T.v);
  this.fleetOrder(k, {
    kind: "goto",
    to: gcDest(g, headingOf(p, T.v), 300_000),
    alt: Math.max(1500, T.alt),
    spd: Math.max(120, Math.min(V, 240)),
  });
  this.onPilotMessage?.(
    tr({ fr: `${cs} (${T.type || "?"}) pris en main — place ${k}`, en: `${cs} (${T.type || "?"}) taken over — place ${k}` }),
  );
  return k;
}

/** The target (the pilot: 1, a member: k) told to land at the nearest field, led there by `by`; a member flies there itself. */
function fleetDivert(this: CameraController, target: number, by: number) {
  const byW = this.wing?.list.find((x) => x.k === by);
  const byName = by === 1 || !byW ? tr({ fr: "Vous", en: "You" }) : memberName(byW);
  if (target === 1) {
    const o = this.netOwn();
    const f = o ? nearestField(o.p, fleet.active === "a320") : null;
    if (!f) return;
    this.hijack = { field: f, by, since: 0, warned: false, complied: false, engine: !!this.hijack?.engine };
    const msg = tr({
      fr: `${byName} : suivez-moi, atterrissez à ${f.name} — Roue › Interception › Obéir`,
      en: `${byName}: follow me, land at ${f.name} — Wheel › Interception › Comply`,
    });
    this.onRadio?.(msg, "wingman");
    this.onPilotMessage?.(msg);
    return;
  }
  const w = this.wing?.list.find((x) => x.k === target && x.alive);
  if (!w) return;
  const f = nearestField(w.jet.p, w.jet.prof.id === "a320");
  if (!f) return;
  this.fleetOrder(target, { kind: "land", field: f });
  this.onRadio?.(
    tr({
      fr: `${memberName(w)} : bien reçu, nous suivons, atterrissage à ${f.name}`,
      en: `${memberName(w)}: roger, following, landing at ${f.name}`,
    }),
    "wingman",
  );
}

/** An engine of the target hit by a gun burst (W3, W4: a hit on its engine's zone — on fire, failing as the burst's rounds say): the
 *  pilot's craft (its A320's engine 1: its ECAM's fire), or a member's. */
function fleetKillEngine(this: CameraController, target: number, by: number) {
  const byW = this.wing?.list.find((x) => x.k === by);
  const byName = by === 1 || !byW ? tr({ fr: "Vous", en: "You" }) : memberName(byW);
  // (a burst of eight rounds on the left engine: its fire, its failure — the fire certain, a gunner's aim at the engine)
  const burst = (hit: (z: "eng1", a: number) => string[]) => {
    for (let i = 0; i < 8; i++) hit("eng1", 0.05);
  };
  if (target === 1) {
    burst((z, a) => this.damageHit(z, a, "gun"));
    // (the engine burning whatever the dice: the pass was at it)
    if (this.craftDamage && this.craftDamage.eng[0].fire === null && !this.craftDamage.eng[0].out)
      this.craftDamage.eng[0].fire = this.craftDamage.t;
    this.damageA320();
    if (this.hijack) this.hijack.engine = true;
    this.onPilotMessage?.(tr({ fr: `${byName} a tiré : moteur 1 en feu`, en: `${byName} fired: engine 1 on fire` }));
    this.onRadio?.(tr({ fr: "Tir au but, moteur touché", en: "Splash, engine hit" }), "wingman");
    return;
  }
  const w = this.wing?.list.find((x) => x.k === target && x.alive);
  if (!w) return;
  burst((z, a) => this.damageMember(w.k, z, a, "gun"));
  if (w.dmg && w.dmg.eng[0].fire === null && !w.dmg.eng[0].out) w.dmg.eng[0].fire = w.dmg.t;
  w.engineOut = true;
  this.onRadio?.(tr({ fr: `${byName} : moteur de ${memberName(w)} touché`, en: `${byName}: ${memberName(w)}'s engine hit` }), "wingman");
}

/**
 * The pilot asks to be intercepted (W3 — from the A320, Sam: « un mode où des F-35 interceptent l'A320 »): two F-35s of the fleet
 * come from 20 km behind on his left at his height, the first intercepting him with the outcome asked, the second following it.
 */
function interceptRequest(this: CameraController, outcome: InterceptOutcome, from = 20_000): string | null {
  const o = this.netOwn();
  if (!o || this.ourLanded || this.rolling) return tr({ fr: "En vol près de la Terre seulement", en: "In flight near the Earth only" });
  const ks: number[] = [];
  for (let i = 0; i < 2; i++) {
    const why = this.fleetAdd("f35");
    if (why) return why;
    ks.push(Math.max(...this.wing!.list.map((w) => w.k)));
  }
  ks.forEach((k, i) => {
    const w = this.wing!.list.find((x) => x.k === k)!;
    w.jet.p = [0, 1, 2].map((j) => o.p[j]! - o.fwd[j]! * (from + 1500 * i) - o.right[j]! * (from / 5 + 600 * i));
    w.jet.v = o.v.map((x) => x * 1.35);
  });
  this.fleetOrder(ks[0]!, { kind: "intercept", target: 1, outcome });
  this.fleetOrder(ks[1]!, { kind: "follow", target: ks[0]!, dist: 800 });
  this.hijack = null;
  this.onPilotMessage?.(
    tr({
      fr: `Deux F-35 viennent vous intercepter (${Math.round(from / 1000)} km derrière)`,
      en: `Two F-35s come to intercept you (${Math.round(from / 1000)} km behind)`,
    }),
  );
  return null;
}

/**
 * The pilot of an F-35 intercepts the craft locked (or the one his INTERCEPT shadows — Sam: « détourner n'importe quel vol, détruire un
 * moteur, voler en formation, l'incarner ») within 8 km: a real flight taken into the fleet first; then « take » (on its way, his
 * fleet's), « escort » (in his formation — then it can be taken over), « divert » (to the nearest field, landed), « engine » (a gun
 * burst within 1.5 km of it: an engine out, then diverted). Why not, or null.
 */
function interceptAct(this: CameraController, act: "take" | "escort" | "divert" | "engine"): string | null {
  const id = this.icpt?.id ?? this.radar?.lock ?? null;
  if (!id) return tr({ fr: "Verrouillez un appareil (Tab) ou interceptez-le d'abord", en: "Lock a craft (Tab) or intercept it first" });
  const o = this.netOwn();
  if (!o) return tr({ fr: "En vol près de la Terre seulement", en: "In flight near the Earth only" });
  let k: number;
  if (id.startsWith("wng:")) k = Number(id.slice(4));
  else if (id.startsWith("trf:")) {
    const T = this.trafficNow().find((x) => `trf:${x.id}` === id);
    if (!T) return tr({ fr: "Vol perdu", en: "Flight lost" });
    if (Math.hypot(...T.p.map((x, i) => x - o.p[i]!)) > 8000) return tr({ fr: "Trop loin : 8 km au plus", en: "Too far: 8 km at most" });
    const r = this.fleetTakeTraffic(T.id);
    if (typeof r === "string") return r;
    k = r;
  } else return tr({ fr: "Un avion de ligne ou un appareil de la flotte", en: "An airliner or a craft of the fleet" });
  const w = this.wing?.list.find((x) => x.k === k && x.alive);
  if (!w) return tr({ fr: "Appareil perdu", en: "Craft lost" });
  const d = Math.hypot(...w.jet.p.map((x, i) => x - o.p[i]!));
  if (this.icpt) this.icptOff();
  if (act === "escort") return this.fleetOrder(k, { kind: "form" });
  if (act === "divert") return this.fleetDivert(k, 1), null;
  if (act === "engine") {
    if (d > 1500) return tr({ fr: "Trop loin pour le canon : 1,5 km au plus", en: "Too far for the gun: 1.5 km at most" });
    this.fleetKillEngine(k, 1);
    this.fleetDivert(k, 1);
  }
  return null;
}

/** The pilot follows the interceptor's order: the approach to the field engaged (the A320's FMGC, the F-35's ILS). */
function hijackComply(this: CameraController): string | null {
  const H = this.hijack;
  if (!H) return tr({ fr: "Aucune interception en cours", en: "No interception under way" });
  H.complied = true;
  const said = this.ilsStart(H.field.name);
  this.onRadio?.(
    tr({ fr: `Bien reçu, nous vous escortons jusqu'à ${H.field.name}`, en: `Roger, escorting you to ${H.field.name}` }),
    "wingman",
  );
  return said;
}

/** A frame of an interception of the pilot [s]: his course to the field watched — not followed, warned, then an engine fired at. */
function hijackStep(this: CameraController, dt: number) {
  const H = this.hijack;
  if (!H || H.complied) return;
  H.since += dt;
  const g = this.geoNow();
  if (g && H.since > 20 && Math.abs(((((g.track - gcCourse(g, H.field)) * 180) / Math.PI + 540) % 360) - 180) < 30) {
    H.complied = true;
    this.onRadio?.(tr({ fr: `Bien reçu, cap sur ${H.field.name}`, en: `Roger, heading for ${H.field.name}` }), "wingman");
    return;
  }
  if (!H.warned && H.since > HIJACK.warn) {
    H.warned = true;
    this.onRadio?.(tr({ fr: "Dernier avertissement : suivez-moi ou nous tirons", en: "Final warning: follow me or we fire" }), "wingman");
  }
  if (!H.engine && H.since > HIJACK.engine) this.fleetKillEngine(1, H.by);
}

/**
 * Where craft are in the picture the view draws now (the films' check — tests/e2e/lib/director.ts —, TARS's « is it in view »): for each
 * id — « self » (the pilot's craft) or a member `wing:<k>` —, its place on the screen in the field's halves (x right, y up: within ±1, in
 * the frame), ahead of the eye or not, its distance [m]; null: unknown or not near the Earth.
 */
function inView(this: CameraController, ids: string[]): Record<string, { x: number; y: number; ahead: boolean; dist: number } | null> {
  const vc = this.viewController();
  const E = earthView(vc);
  const out: Record<string, { x: number; y: number; ahead: boolean; dist: number } | null> = {};
  const half = Math.tan(((vc.s.fov || 45) * Math.PI) / 360);
  const aspect = typeof innerWidth === "number" && innerHeight > 0 ? innerWidth / innerHeight : 16 / 9;
  for (const id of ids) {
    const p = id === "self" ? this.netOwn()?.p : this.wing?.list.find((w) => `wing:${w.k}` === id && w.alive)?.jet.p;
    if (!E || !p) {
      out[id] = null;
      continue;
    }
    const r = E.toCam(E.toHome([p[0]! - E.p0[0], p[1]! - E.p0[1], p[2]! - E.p0[2]] as V3));
    const z = r[2];
    out[id] = {
      x: z > 0 ? r[0] / (z * half * aspect) : 9,
      y: z > 0 ? r[1] / (z * half) : 9,
      ahead: z > 0,
      dist: Math.round(Math.hypot(...r)),
    };
  }
  return out;
}

export function installAirfleet(C: { prototype: CameraController }) {
  Object.assign(C.prototype, {
    fleetAdd,
    fleetMembers,
    possess,
    fleetOrder,
    fleetRemove,
    fleetLand,
    fleetTakeTraffic,
    fleetDivert,
    fleetKillEngine,
    interceptRequest,
    interceptAct,
    hijackComply,
    hijackStep,
    inView,
  });
}

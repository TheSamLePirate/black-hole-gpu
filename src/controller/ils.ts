// The CameraController — the F-35's ILS approach (game/ils.ts, P4): a runway's landing end chosen (the one named, else
// the nearest; into the wind), the approach flown by the jet's systems — to the initial fix, held there if asked, the
// localizer and the glideslope captured, the gear and flaps out, the flare, the throttle cut, braked to a stop — or
// only shown (the stick taken: the needles stay); its calls; its grade. The arrival's and departure's fixes for a
// flight plan, and its end: the approach engaged as the plan reaches its runway.
// (Its methods, out of controls.ts: installed on its prototype — `this` the controller.)
import { frameNow } from "../frameclock";
import { CARRIER, carrierByCode } from "../game/carrier";
import { fieldCached } from "../world/runways";
import { groundJoinMsl, groundMsl, sayResolved } from "./approach";
import { worldRunwaySites, worldSite } from "../world/fieldsite";
import { worldRunwaysNow } from "../world/runways3d";
import { approachSpeed } from "../game/trap";
import {
  arrivalFixes,
  departureFix,
  glideClearance,
  ilsGrade,
  glideOf,
  ilsReading,
  type IlsRun,
  type IlsRunway,
  ilsStep,
  newIlsRun,
  runwayId,
} from "../game/ils";
import { planJoin } from "../game/approach-plan";
import { type MarkerKind, markerOver } from "../game/approach-audio";
import { gcDist, type Waypoint } from "../game/flightplan";
import type { Approach } from "../world/approaches";
import { landingEnd, RUNWAY_LENGTH, reciprocal, type Site, SITES } from "../game/sites";
import { fleet } from "../fleet";
import { t, tf } from "../i18n";
import { unitsOf } from "../ui/unitsys";
import type { PilotInput } from "../pilot";
import { daysOf } from "../system/solar";
import { weatherAt } from "../weather";
import { isAircraft, VESSELS } from "../vessels";
import type { CameraController } from "../controls";

declare module "../controls" {
  interface CameraController {
    ilsRun?: (IlsRun & { manual?: boolean }) | null;
    ilsLast?: { rwy: string; score: number; notes: string[]; touch?: IlsRun["touch"] } | null;
    ilsStart: typeof ilsStart;
    ilsRunways: typeof ilsRunways;
    ilsOff: typeof ilsOff;
    ilsJet: typeof ilsJet;
    ilsFrame: typeof ilsFrame;
    /** inbound to a carrier chosen beyond its recovery's reach (W7): its kind, the last steer [ms] */
    cvTransit?: { kind: import("../game/carrier").CarrierId; at: number } | null;
    ilsInfo: typeof ilsInfo;
    ilsClear: typeof ilsClear;
    ilsGoAround: typeof ilsGoAround;
    approachAudio: typeof approachAudio;
    flightDirector: typeof flightDirector;
    routeProcedures: typeof routeProcedures;
  }
}

/** What the calls are said as (in French too: i18n). */
const SAY: Record<string, () => string> = {
  Holding: () => t("ILS: holding at the initial fix"),
  "Localizer captured": () => t("ILS: localizer captured"),
  "Glideslope captured": () => t("ILS: glideslope captured"),
  "Gear down": () => t("ILS: gear down, flaps"),
  Minimums: () => t("Minimums"),
  Flare: () => t("Flare"),
  "Go around": () => t("Go around — the missed approach"),
  Touchdown: () => t("Touchdown"),
};

/** A site's runway as the ILS's (its end landed now: into the wind). */
export function runwayOf(c: CameraController, s: Site): IlsRunway {
  return ilsEnd(landingEnd(s, c.s, daysOf(c.nowTime()), c.weatherReal), s.len);
}

/** A runway's end (a site as given: that threshold, that heading) as the ILS's. */
function ilsEnd(end: Site, len?: number): IlsRunway {
  return {
    name: end.name,
    icao: end.icao,
    lat: end.lat,
    lon: end.lon,
    hdg: end.rwy ?? 0,
    elev: end.elev ?? 0,
    len: len ?? end.len ?? RUNWAY_LENGTH,
    des: end.des?.[0],
  };
}

/** A landing end the approach can take: its number (05, 23L), the ILS's runway, its length [m], whether the wind picks it now. */
export interface IlsChoice {
  id: string;
  rwy: IlsRunway;
  len: number;
  /** the 3° slope's least clearance over the relief [m] (negative: refused) */
  clearM: number;
  wind: boolean;
}

/** The airfield's runways for the ILS (Sam, 5 Nov 2026: « quand il y a deux pistes, permettre de choisir celle de l'ILS »):
 *  the airfield named (ICAO or name) else the nearest within 150 km; each paved runway of 900 m or more (its tile in: its
 *  world airfield), both its ends — the one the wind picks now marked —, the longest runway first; `auto` the end the
 *  approach takes when none is chosen (the longest runway, into the wind). Null: no airfield. */
function ilsRunways(this: CameraController, name?: string): { field: string; auto: IlsChoice; ends: IlsChoice[] } | null {
  // (no name: the airfield the approach's choice takes — AP-R: « the nearest within 150 km » retired, one choice for all)
  const pv = name ? null : this.approachPreview();
  const code = name ?? (pv && pv !== "loading" && !("say" in pv) ? pv.field.icao || pv.field.ident : null);
  const site = code ? findRunway(this, code) : null;
  if (!site) return null;
  const f = site.icao ? fieldCached(site.icao) : null;
  const sites = f ? worldRunwaySites(f) : [];
  // (the game's own field: its runway first, unless the world's list has it already — the same threshold)
  const near = (a: Site, b: Site) => Math.abs(a.lat - b.lat) < 2e-3 && Math.abs(a.lon - b.lon) < 2e-3;
  if (!sites.some((x) => near(x, site) || near(reciprocal(x), site))) sites.unshift(site);
  const days = daysOf(this.nowTime());
  const choice = (end: Site, len: number | undefined, wind: Site): IlsChoice => {
    const rwy = ilsEnd(end, len);
    return {
      id: runwayId(rwy.hdg, rwy.des),
      rwy,
      len: rwy.len,
      clearM: Math.round(glideClearanceOf(rwy).minM),
      wind: near(wind, end) && Math.abs((((wind.rwy ?? 0) - (end.rwy ?? 0) + 540) % 360) - 180) < 30,
    };
  };
  const ends: IlsChoice[] = [];
  for (const x of sites) {
    const w = landingEnd(x, this.s, days, this.weatherReal);
    ends.push(choice(x, x.len, w), choice(reciprocal(x), x.len, w));
  }
  // (« auto »: the end the approach would take now — the same choice as ilsStart's, PLAN-APPROCHES AP1 —, else the former one)
  const r = this.approachResolve({ name: site.icao ?? site.name });
  const autoRwy = r !== "loading" && "W" in r ? r.W : runwayOf(this, site);
  const auto = ends.find(
    (e) =>
      Math.abs(e.rwy.lat - autoRwy.lat) < 2e-3 && Math.abs(e.rwy.lon - autoRwy.lon) < 2e-3 && e.id === runwayId(autoRwy.hdg, autoRwy.des),
  ) ?? {
    id: runwayId(autoRwy.hdg, autoRwy.des),
    rwy: autoRwy,
    len: autoRwy.len,
    clearM: Math.round(glideClearanceOf(autoRwy).minM),
    wind: true,
  };
  return { field: site.icao ?? site.name, auto, ends };
}

/** A runway asked by its number — « 13 », « RWY 05 », « piste 31 », « 23L » — among the choices: that end; a runway by both
 *  numbers (« 13/31 ») or one end of it, the end the wind picks. Null: none such. */
export function pickRunway(ends: IlsChoice[], asked: string): IlsChoice | null {
  const norm = (x: string) => x.replace(/^0+(?=\d)/, "").toUpperCase();
  const parts = asked
    .toUpperCase()
    .replace(/RWY|PISTE|RUNWAY/g, "")
    .split(/[/\-\s]+/)
    .filter(Boolean)
    .map(norm);
  if (!parts.length) return null;
  if (parts.length === 1) return ends.find((e) => norm(e.id) === parts[0]) ?? null;
  // (both ends named: that runway, its end into the wind)
  const of = ends.filter((e) => parts.includes(norm(e.id)));
  return of.find((e) => e.wind) ?? of[0] ?? null;
}

/** The runway named (ICAO or name): the game's own site, else the world's airfield by its code (its tile in), its longest paved
 *  runway. (AP-R: its « nearest within 150 km » without a name retired — the approach's choice, controller/approach.ts, is the one
 *  way an airfield is picked.) */
export function findRunway(_c: CameraController, name: string): Site | null {
  const fields = SITES.filter((x) => x.body === "earth" && x.runway && x.rwy !== undefined);
  const n = name.trim().toLowerCase();
  const site =
    fields.find((x) => x.icao?.toLowerCase() === n || x.name.toLowerCase() === n) ??
    fields.find((x) => x.name.toLowerCase().includes(n)) ??
    null;
  if (site) return site;
  // (any airfield of the world by its code — its tile in: the flight plan's, the maps' —, its longest paved runway)
  const f = fieldCached(name);
  return f ? worldSite(f) : null;
}

/**
 * The ILS approach engaged: on the runway named (ICAO or name — else the nearest within 150 km), its end into the
 * wind; `hold`: laps in the hold at the initial fix first (Infinity: until cleared). What to say.
 */
function ilsStart(
  this: CameraController,
  name?: string,
  o: { hold?: number; rwy?: IlsRunway; base?: boolean; runway?: string } = {},
): string {
  if (!isAircraft(fleet.active)) return t("ILS: the F-35, the A320");
  // (who may start it: the arbiter's — controller/guidance.ts —, first)
  const no = this.guidanceRefusal("ils");
  if (no) return no;
  const g = this.geoNow();
  if (!g || this.rolling || this.ourLanded) return t("ILS: in the air");
  // (a carrier chosen — its code or name, or the approach's selection (PLAN-GUERRE-AAA W7: « les porte-avions sélectionnables comme piste
  // d'atterrissage, approche aux instruments ») —: its recovery — the F-35C's by instruments, Case III (marshal, penetration, the final
  // on the ball, the wires); the F-35B's vertical landing on its deck; none for the A320)
  const cv = carrierByCode(name ?? (this.approachSel.field !== "auto" ? this.approachSel.field : null));
  if (cv) {
    const nm = CARRIER[cv].name;
    if (fleet.active !== "f35") return tf("{0}: no carrier landing in this aircraft", nm);
    if (!this.carrierNow().some((c) => c.sp.kind === cv)) return tf("{0}: not at sea here", nm);
    // (far — over 35 km —: flown to it first, angels 6, the recovery taken over within reach — ilsFrame's)
    const o = this.netOwn();
    const c = this.carrierNow().find((x) => x.sp.kind === cv)!;
    const d = o ? Math.hypot(...[0, 1, 2].map((k) => c.P.p[k]! - o.p[k]!)) : 0;
    if (d > 35_000) {
      this.cvTransit = { kind: cv, at: 0 };
      return tf("{0}: inbound, {1} km — the recovery by instruments within 35 km", nm, Math.round(d / 1000));
    }
    if (this.s.f35Variant === "B") return this.deckLand(cv) ?? tf("{0}: vertical landing on its deck", nm);
    return this.trapLand(cv, { case: "III" }) ?? tf("{0}: carrier approach by instruments (Case III)", nm);
  }
  // (the approach chosen — PLAN-APPROCHES AP1, controller/approach.ts —: the field selected, else the plan's destination, else the
  // nearest ahead; its end and approach selected or picked by the wind, the aid and the way in. Before 15 Nov 2026: the nearest
  // field's longest runway, its first end in fair weather — from the other side, flown over and turned back)
  let W: IlsRunway | null = o.rwy ?? null;
  let why = "";
  if (!W) {
    const r = this.approachResolve({ name, runway: o.runway, ready: () => this.onPilotMessage?.(this.ilsStart(name, o)) });
    if (r === "loading") return t("ILS: the airfield's data coming — engaged as it arrives");
    if ("W" in r) {
      W = r.W;
      why = sayResolved(r.resolved, unitsOf(this.s.units));
    } else {
      // (the game's own sites the world's tiles have not — the shuttle's runways —: the former way)
      const site = name ? findRunway(this, name) : null;
      if (!site) return r.say;
      W = runwayOf(this, site);
      if (o.runway) {
        const ch = this.ilsRunways(name ?? site.icao ?? site.name);
        const pick = ch ? pickRunway(ch.ends, o.runway) : null;
        if (!pick) return tf("ILS: no runway {0} at {1}", o.runway, site.icao ?? site.name);
        W = pick.rwy;
      }
    }
  }
  // (every other automation let go — controller/guidance.ts, the last order wins; the war autopilot kept when this approach
  // is its own landing: before 8 Dec its landing's ILS switched it off, the war autopilot gone as it came home)
  const took = this.takeGuidance("ils");
  if (took) return took;
  if (this.stovl.on) this.stovl.on = false;
  if (this.pilot.auto !== "none") this.pilot.setAuto(this.pilot.auto);
  this.pilot.auto = "none";
  this.nav.on = { l: false, v: false };
  // (the slope over the relief: one that runs into the ground refused; a thin margin flown, said)
  const clear = o.base ? null : glideClearanceOf(W);
  const id = `${W.icao ?? W.name} ${runwayId(W.hdg, W.des)}`;
  // (a real approach — nav.dat's, the FAA's — is published clear of its obstacles: flown, the relief known said if it disagrees; only
  // a built one is refused. PLAN-APPROCHES AP10: the campaign over every runway found 94 real ones refused on the world map's coarse
  // relief — Marseille's 31R among them while its tiles came, 15 Nov 2026)
  const L = this.approachLast;
  const real = !!L && L.approach.source !== "built" && L.approach.rwy === W.des && (L.field.icao || L.field.ident) === W.icao;
  if (clear && clear.minM < 0 && !real)
    return tf(
      "ILS {0}: the {1}° slope runs into the relief {2} out — refused",
      id,
      glideOf(W).toFixed(1),
      unitsOf(this.s.units).fDist(clear.atM),
    );
  const warn =
    clear && clear.minM < 0
      ? ` — ${tf("the relief known over the published slope {0} out — flown as published", unitsOf(this.s.units).fDist(clear.atM))}`
      : clear?.thin
        ? ` — ${tf("the relief {0} under the slope {1} out", unitsOf(this.s.units).fAlt(clear.minM), unitsOf(this.s.units).fDist(clear.atM))}`
        : "";
  // (the A320 flies its own: its FMGC tuned on that runway, vectored to the localizer, APPR armed — controller/a320ap.ts)
  if (fleet.active === "a320") {
    const said = this.a320Approach(W);
    // (the clearance with its real values: the approach, the runway, the join's altitude, the QNH — PLAN-APPROCHES AP9)
    this.onRadio?.(clearance(this, W, this.a320App ? this.a320App.altFt * 0.3048 : null), "tower");
    return said + (why ? ` · ${why}` : "") + warn;
  }
  this.ilsRun = newIlsRun(W, o.hold ?? 0, o.base);
  // (the join planned now — guide() would at its first frame —: its first altitude said in the clearance)
  if (!o.base && !(o.hold && o.hold > 0))
    this.ilsRun.join = { plan: planJoin(W, { lat: g.lat, lon: g.lon, alt: g.alt, trk: g.track }, groundJoinMsl), i: 0 };
  this.onRadio?.(
    o.base
      ? tf("{0} tower: cleared to land, runway {1}", W.icao ?? W.name, runwayId(W.hdg, W.des))
      : o.hold
        ? tf("{0} approach: hold at the initial fix, expect the ILS {1}", W.icao ?? W.name, runwayId(W.hdg, W.des))
        : clearance(this, W, this.ilsRun.join?.plan.pts[0]?.alt ?? null),
    "tower",
  );
  return tf("ILS approach: {0}, {1}", id, unitsOf(this.s.units).fDist(gcDist(g, W), 0)) + (why ? ` · ${why}` : "") + warn;
}

/** A world runway's level as measured (src/world/runways3d.ts: the median of the bare relief under it, as the relief
 *  came) followed by the ILS's own — the same runway: its airfield, its axis within 10° either way, a threshold within
 *  its length. (Any runway of the airfield was taken before: at Toulon-Hyères the ILS 13 read 05/23's level, which
 *  crosses it — its slope aimed at another runway's level, 17 m off on the coarse relief: the F-35 bounced 200 m high
 *  and its gear broke off the runway — the flight lab, 5 Nov 2026.) */
export function syncRunwayLevel(rwy: IlsRunway) {
  if (!rwy.icao) return;
  const same = (h: number) => {
    const d = Math.abs((((h - rwy.hdg) % 180) + 180) % 180);
    return Math.min(d, 180 - d) < 10;
  };
  const W = worldRunwaysNow().find(
    (r) => r.world?.field === rwy.icao && same(r.site.rwy ?? Number.NaN) && gcDist(r.site, rwy) < r.len + 200,
  );
  if (W && Math.abs(W.elev - rwy.elev) > 0.05) rwy.elev = W.elev;
}

/** The glideslope's clearance over the Earth's relief as the physics knows it (its heights over the ellipsoid less the
 *  geoid: over the sea) — game/ils.ts glideClearance. */
export function glideClearanceOf(W: IlsRunway) {
  return glideClearance(W, groundMsl);
}

/** Cleared out of the hold: the approach begun. */
function ilsClear(this: CameraController): string {
  const R = this.ilsRun;
  if (!R) return t("ILS: no approach flown");
  R.hold = 0;
  return tf("Cleared ILS {0}", runwayId(R.rwy.hdg, R.rwy.des));
}

/**
 * The missed approach asked (the wheel, the crew, TARS — PLAN-APPROCHES AP8): the F-35's approach climbs straight ahead to 600 m
 * and rounds again by a new join (game/ils.ts « missed »); the A320's levers to TOGA, as its pilot does — its FMGC's GA TRK and SRS,
 * its approach flown again from where it is. What to say. (Before AP8 the crew's « go around » reached only the spacecraft's entry
 * autopilot: « no runway approach » on an ILS.)
 */
function ilsGoAround(this: CameraController): string {
  if (this.a320App) {
    if (this.ourLanded || this.rolling) return t("ILS: in the air");
    this.pilot.throttle = 1;
    return t("Go around — the missed approach");
  }
  const R = this.ilsRun;
  if (!R) return t("ILS: no approach flown");
  if (R.phase === "rollout" || R.phase === "done") return t("ILS: on the runway already");
  if (R.phase === "missed") return t("Go around — the missed approach");
  R.phase = "missed";
  R.missed++;
  this.onRadio?.(SAY["Go around"]!());
  return t("Go around — the missed approach");
}

function ilsOff(this: CameraController, why?: string) {
  if (this.a320App) this.a320ApproachOff();
  if (!this.ilsRun) return;
  this.ilsRun = null;
  if (why) this.onPilotMessage?.(why);
}

/** The station's name in a call: the airfield's city (« Marseille »), else its code or name. */
const stationOf = (c: CameraController, W: IlsRunway) => {
  const L = c.approachLast;
  const mine = L && (L.field.icao === W.icao || L.field.ident === W.icao);
  return (mine && L.field.city) || W.icao || W.name;
};

/** The QNH at a place [hPa]: the airfield's report's (the real weather), else the standard 1013. */
function qnhAt(c: CameraController, lat: number, lon: number): number {
  if (c.s.weather === "fair") return 1013;
  const w = weatherAt(c.s, { body: "earth", lat, lon }, daysOf(c.nowTime()), c.weatherReal);
  return Math.round(w.air?.qnh ?? 1013);
}

/**
 * The approach's clearance with its real values (PLAN-APPROCHES AP9 — §5.7): « Marseille approach: cleared ILS approach runway
 * 31R, descend 2 000 ft, QNH 1013 » — the approach's kind (the one resolved), the runway's designation, the join's first altitude
 * rounded as a controller gives it (100 ft, 50 m), the QNH.
 */
function clearance(c: CameraController, W: IlsRunway, altM0: number | null): string {
  const L = c.approachLast;
  // (established already — on the localizer, heading down the course, within the glideslope's reach as game/ils.ts judges it —:
  // no altitude given, the approach flown from there)
  const g = c.geoNow();
  const r = g ? ilsReading(W, g) : null;
  const established =
    !!r &&
    !!g &&
    r.along < -1500 &&
    Math.abs(r.across) < 300 &&
    Math.cos(g.track - (W.hdg * Math.PI) / 180) > 0.96 &&
    r.gsIn &&
    Math.abs(r.gs) < 1.5;
  const altM = established ? null : altM0;
  const k = L && L.approach.rwy === W.des ? L.approach.kind : "ILS";
  const what = k === "VIS" ? t("visual") : k === "LOC" ? t("localizer") : k;
  const u = unitsOf(c.s.units);
  const imperial = u.fAlt(0).endsWith("ft");
  const alt = altM === null ? null : imperial ? Math.round(altM / 0.3048 / 100) * 100 * 0.3048 : Math.round(altM / 50) * 50;
  const rwy = runwayId(W.hdg, W.des);
  const q = qnhAt(c, W.lat, W.lon);
  // (descend, climb or maintain: from the altitude flown now — a join over a ridge may be above it)
  const now = c.geoNow()?.alt ?? Number.NaN;
  if (alt === null || !(alt > 0)) return tf("{0} approach: cleared {1} approach runway {2}, QNH {3}", stationOf(c, W), what, rwy, q);
  const key =
    Number.isFinite(now) && alt > now + 60
      ? "{0} approach: cleared {1} approach runway {2}, climb {3}, QNH {4}"
      : Number.isFinite(now) && alt > now - 60
        ? "{0} approach: cleared {1} approach runway {2}, maintain {3}, QNH {4}"
        : "{0} approach: cleared {1} approach runway {2}, descend {3}, QNH {4}";
  return tf(key, stationOf(c, W), what, rwy, u.fAlt(alt), q);
}

/** The approach's speed for the jet now [m/s] (its mass on its wing at the approach's incidence). */
const vAppOf = () => approachSpeed(fleet.massProps().mass, VESSELS.f35.aero!.wing!.S) + 4;

/** The approach this frame (worked out once a frame). */
let memo: { at: number; out: ReturnType<typeof ilsStep> } | null = null;
function guide(c: CameraController, R: IlsRun) {
  const now = c.nowTime();
  if (memo && memo.at === now) return memo.out;
  const g = c.geoNow();
  if (!g) return null;
  const dt = memo ? Math.min(Math.max((now - memo.at) * 4.925490947e-6 * c.s.massSolar, 0), 0.25) : 0;
  const onGround = !!(c.rolling || c.ourLanded || (c.gearLast?.contact ?? 0) > 0);
  // (the join planned from here — PLAN-APPROCHES AP2 —: at the approach's first frame, and again after a missed approach; not
  // for a hold at the initial fix, nor a visual circuit's base)
  if (R.phase === "toIaf" && R.hold <= 0 && (!R.join || R.replan)) {
    R.join = { plan: planJoin(R.rwy, { lat: g.lat, lon: g.lon, alt: g.alt, trk: g.track }, groundJoinMsl), i: 0 };
    R.replan = false;
  }
  const out = ilsStep(R, { lat: g.lat, lon: g.lon, alt: g.alt, trk: g.track, gs: g.gs, vs: g.vs, onGround }, vAppOf(), dt);
  memo = { at: now, out };
  if (out?.call) c.onRadio?.(SAY[out.call]?.() ?? out.call);
  return out;
}

/** The jet's systems with the approach flown: its flight path, bank and speed; the gear and flaps set. The stick or the
 *  throttle take it back — the needles stay. */
function ilsJet(this: CameraController, inp: PilotInput): { gamma: number; bank: number; spd: number; acc: number } | null {
  const R = this.ilsRun;
  if (!R || R.manual) return null;
  if (inp.pitch !== 0 || inp.roll !== 0 || inp.throttle !== 0) {
    R.manual = true;
    this.onPilotMessage?.(t("ILS: the autopilot off — the needles still shown"));
    return null;
  }
  const out = guide(this, R);
  if (!out) return null;
  if (out.gear && !this.gearDown) this.gearDown = true;
  if (!out.gear && this.gearDown && R.phase === "missed") this.gearDown = false;
  this.airFlight.cfg.flaps = out.flaps;
  return { gamma: out.gamma, bank: out.bank, spd: out.idle ? 0 : out.spd, acc: 0 };
}

/** A frame of the approach outside the jet's step: the flare's throttle cut, on the wheels the rollout braked to a
 *  stop (the throttle at 0 sets the brakes), its end graded. */
function ilsFrame(this: CameraController) {
  // (inbound to a carrier chosen far — W7 —: its bearing flown at angels 6, each second; within 35 km, its recovery)
  const T = this.cvTransit;
  if (T) {
    const c = this.carrierNow().find((x) => x.sp.kind === T.kind);
    const o = this.netOwn();
    if (!c || !o || this.rolling || this.ourLanded) this.cvTransit = null;
    else {
      const d = Math.hypot(...[0, 1, 2].map((k) => c.P.p[k]! - o.p[k]!));
      if (d < 35_000) {
        this.cvTransit = null;
        const said = this.s.f35Variant === "B" ? this.deckLand(T.kind) : this.trapLand(T.kind, { case: "III" });
        if (said) this.onPilotMessage?.(said);
      } else if (frameNow() - T.at > 1000) {
        T.at = frameNow();
        const g = this.geoNow();
        if (g) {
          const la1 = (g.lat * Math.PI) / 180,
            la2 = (c.P.lat * Math.PI) / 180,
            dl = ((c.P.lon - g.lon) * Math.PI) / 180;
          const brg = Math.atan2(
            Math.sin(dl) * Math.cos(la2),
            Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(dl),
          );
          this.apSet({ ap: true, athr: true, hdg: brg, alt: 1830, spd: 200 });
        }
      }
    }
  }
  const R = this.ilsRun;
  if (!R) return;
  // (down on the water: the approach is over, not a touchdown to be graded)
  if (!isAircraft(fleet.active) || this.ourLanded?.sea) return this.ilsOff();
  // (a world runway's level measured as the relief came — src/world/runways3d.ts —: the ILS's own followed, its
  // heights read over the ground the gear meets)
  syncRunwayLevel(R.rwy);
  const out = R.manual ? (guide(this, R), null) : guide(this, R);
  if (out?.idle || R.phase === "rollout" || R.phase === "done") {
    if (!R.manual) this.pilot.throttle = 0;
  }
  if (R.phase === "done") {
    const G = ilsGrade(R);
    this.ilsLast = { rwy: `${R.rwy.icao ?? R.rwy.name} ${runwayId(R.rwy.hdg, R.rwy.des)}`, score: G.score, notes: G.notes, touch: R.touch };
    const T = R.touch;
    this.onPilotMessage?.(
      tf(
        "ILS {0}: {1}/20 — touchdown {2} m in, {3} m off the centreline",
        this.ilsLast.rwy,
        G.score,
        Math.round(T?.along ?? 0),
        (T?.across ?? 0).toFixed(1),
      ),
    );
    this.ilsRun = null;
  }
}

/** A flight director's orders now: the flight path's angle and the bank asked [rad], the gaps to them from the flight path and
 *  the bank flown [rad] (> 0: up, to the right), whose guidance it is. */
export interface FlightDirector {
  gamma: number;
  bank: number;
  dGamma: number;
  dBank: number;
  src: "ils" | "fmgc";
}

/**
 * The flight director (docs/PLAN-APPROCHES.md AP7b): what the approach's guidance asks now, for the HUD's guidance cue, the PFDs'
 * bars and the crew's. The F-35's: the approach flown by game/ils.ts — its autopilot flying it or the stick taken (the same
 * guidance, shown: the pilot flies the cue as the autopilot would have) —, from the join to the flare; the A320's: its FMGC's
 * (the flight directors on — FD1 or FD2 —, a lateral mode engaged), the modes the approach sets or the pilot's. Null: neither.
 */
function flightDirector(this: CameraController): FlightDirector | null {
  const g = this.geoNow();
  if (!g) return null;
  const att = this.attitudeNow();
  const bankNow = "bank" in att && Number.isFinite(att.bank) ? att.bank : 0;
  const gammaNow = g.gs > 1 ? Math.atan2(g.vs, g.gs) : 0;
  if (fleet.active === "a320") {
    // (the FMGC's: the path's angle asked as a gap [°], the bank asked [°])
    const fd = this.a320FmgcOut?.fd;
    if (!fd) return null;
    const dG = (fd.pitch * Math.PI) / 180,
      bank = (fd.bank * Math.PI) / 180;
    return { gamma: gammaNow + dG, bank, dGamma: dG, dBank: bank - bankNow, src: "fmgc" };
  }
  const R = this.ilsRun;
  if (!R || R.phase === "rollout" || R.phase === "done" || !isAircraft(fleet.active)) return null;
  const out = guide(this, R);
  if (!out || out.idle) return null;
  return { gamma: out.gamma, bank: out.bank, dGamma: out.gamma - gammaNow, dBank: out.bank - bankNow, src: "ils" };
}

/**
 * The approach in the headset (PLAN-APPROCHES AP9): the approach flown's localizer ident once received, the marker beacon over
 * which the craft passes (nav.dat's — world/approaches.ts `markers`; game/approach-audio.ts). Null: no approach flown, or its
 * aid unknown (a built approach has neither).
 */
function approachAudio(this: CameraController): { key: string; ident: string | null; marker: MarkerKind | null } | null {
  const W = this.ilsRun?.rwy ?? this.a320App?.rwy;
  const g = W ? this.geoNow() : null;
  const L = this.approachLast;
  if (!W || !g || !L || L.approach.rwy !== W.des || (L.field.icao || L.field.ident) !== W.icao) return null;
  const A = L.approach;
  const r = ilsReading(W, g);
  return {
    key: `${W.icao} ${A.id}`,
    ident: A.loc && r.locIn ? A.loc.ident : null,
    marker: markerOver(A.markers, g, A.loc?.crs ?? A.crs, W.elev),
  };
}

/** What the HUD shows of the approach: the runway, the needles (dots), the distance, its phase. Null: none flown. */
function ilsInfo(
  this: CameraController,
): { id: string; loc: number | null; gs: number | null; dme: number; phase: string; auto: boolean } | null {
  // (the A320's: its own approach, the FMGC's modes as its phase)
  const A = this.a320App;
  if (A) {
    const g = this.geoNow();
    if (!g) return null;
    const r = ilsReading(A.rwy, g);
    const F = this.a320Fmgc;
    return {
      id: `ILS ${runwayId(A.rwy.hdg, A.rwy.des)} ${A.rwy.icao ?? ""}`.trim(),
      loc: r.locIn ? r.loc : null,
      gs: r.gsIn ? r.gs : null,
      dme: r.dme,
      phase: A.leg === "final" ? `${F?.lat ?? ""}/${F?.vert ?? ""}` : A.leg,
      auto: !!F?.ap,
    };
  }
  const R = this.ilsRun;
  const g = R ? this.geoNow() : null;
  if (!R || !g) return null;
  const r = ilsReading(R.rwy, g);
  return {
    id: `ILS ${runwayId(R.rwy.hdg, R.rwy.des)} ${R.rwy.icao ?? ""}`.trim(),
    loc: r.locIn ? r.loc : null,
    gs: r.gsIn ? r.gs : null,
    dme: r.dme,
    phase: R.phase,
    auto: !R.manual,
  };
}

/**
 * The flight plan's procedures (P4): its first point an airfield — the departure's fix after it (6 km down its runway,
 * 900 m up) —; its last an airfield — the arrival's (the initial and final fixes on its axis, into the wind). Its end
 * then hands over to the ILS (controller/fplan.ts). What was added.
 */
function routeProcedures(this: CameraController): string {
  const W = this.nav.route.wps;
  if (W.length < 2) return t("Procedures: a plan from an airfield or to one");
  const added: string[] = [];
  // (a SID's and a STAR's points kept: the MCDU's DEPARTURE and ARRIVAL put them — PLAN-A320-VOL-AAA N2)
  const strip = (w: (typeof W)[number]) => (!!w.proc && !w.proc.sid && !w.proc.star) || /^(IAF|FAF|DEP)\d\d[LCR]?$/.test(w.name);
  this.nav.route.wps = W.filter((w) => !strip(w));
  const P = this.nav.route.wps;
  // (the game's own field, else a world airfield's by its code — its tile in: PLAN-RADAR-AAA RD13)
  const siteOf = (w: (typeof P)[number]) => {
    if (!w.field) return undefined;
    const own = SITES.find(
      (s) => s.body === "earth" && s.runway && (s.icao === w.field!.icao || Math.hypot(s.lat - w.lat, s.lon - w.lon) < 0.02),
    );
    if (own) return own;
    const f = w.field.icao ? fieldCached(w.field.icao) : null;
    return (f && worldSite(f)) || undefined;
  };
  const first = P.some((w) => w.proc?.sid) ? undefined : siteOf(P[0]!);
  if (first) {
    const d = departureFix(runwayOf(this, first));
    P.splice(1, 0, { name: d.name, lat: d.lat, lon: d.lon, alt: d.alt });
    added.push(d.name);
  }
  // (the arrival: the approach chosen there — the FAA's, nav.dat's or the one built: its transition and final fixes, their altitudes
  // (AP-R: the fixed IAF/FAF of every runway retired where an approach has its own legs) —; a game's own site without one: its
  // initial and final fixes on its axis)
  const end = P[P.length - 1]!;
  const pub = end.field ? this.approachForField(end.field.icao ?? end.name, P.at(-2) ?? null) : null;
  const pubPts = pub ? publishedArrival(pub.a, pub.via, P.at(-2) ?? end) : [];
  const last = pubPts.length ? undefined : siteOf(end);
  // (a STAR ending at the approach's first fix: that fix once)
  while (pubPts.length && pubPts[0]!.name === P.at(-2)?.name) pubPts.shift();
  if (pubPts.length) {
    P.splice(P.length - 1, 0, ...pubPts);
    added.push(...pubPts.map((w) => w.name));
  } else if (last) {
    const fx = arrivalFixes(runwayOf(this, last));
    P.splice(P.length - 1, 0, ...fx.map((f) => ({ name: f.name, lat: f.lat, lon: f.lon, alt: f.alt })));
    added.push(...fx.map((f) => f.name));
  }
  this.routeChanged();
  return added.length ? tf("Procedures: {0}", added.join(", ")) : t("Procedures: a plan from an airfield or to one");
}

/**
 * A published approach's arrival as the flight plan's points: its transition (the one named, else the one whose first fix is the
 * nearest the plan's point before) then its final up to the runway — each with its altitude (at or above, else at or below) —;
 * the final's first fix (the IF) marked where the approach is engaged.
 */
export function publishedArrival(a: Approach, via: string | null, from: { lat: number; lon: number }): Waypoint[] {
  const named = via && via !== "none" ? a.transitions.find((t) => t[0]?.fix === via) : undefined;
  const tr =
    via === "none"
      ? []
      : (named ??
        [...a.transitions]
          .filter((t) => t[0]?.lat !== undefined)
          .sort((x, y) => gcDist(from, x[0] as { lat: number; lon: number }) - gcDist(from, y[0] as { lat: number; lon: number }))[0] ??
        []);
  const iff = a.final[0]?.fix;
  const out: Waypoint[] = [];
  for (const l of [...tr, ...a.final]) {
    // (the runway's own fix — the threshold, « RW24R » — kept as the approach's last point: NAV flown to it lies on the localizer; before
    // 26 Nov 2026 the plan went from the last fix to the airfield's reference point, off the axis of 24R at Los Angeles: no LOC capture)
    if (l.lat === undefined || l.lon === undefined || !l.fix) continue;
    if (out.at(-1)?.name === l.fix) continue;
    const alt = l.alt?.[0] ?? l.alt?.[1] ?? undefined;
    out.push({
      name: l.fix,
      lat: l.lat,
      lon: l.lon,
      ...(alt != null ? { alt } : {}),
      ...(l.alt ? { cstr: l.alt } : {}),
      proc: { kind: "arr", rwy: a.rwy, approach: a.id, ...(l.fix === iff ? { join: true } : {}) },
    });
  }
  return out;
}

export function installIls(C: { prototype: CameraController }) {
  Object.assign(C.prototype, {
    ilsStart,
    ilsRunways,
    ilsOff,
    ilsJet,
    ilsFrame,
    ilsInfo,
    ilsClear,
    ilsGoAround,
    approachAudio,
    routeProcedures,
    flightDirector,
  });
}

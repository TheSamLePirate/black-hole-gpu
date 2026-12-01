// The CameraController — the approach chosen (docs/PLAN-APPROCHES.md §4.2–4.3, AP1): the simulation's state « which airfield,
// which runway's end, which approach » (each « auto » or named), with its generation — read by the F-35's ILS and the A320's
// FMGC, the screens, the crew, TARS, `__bh`; changed by one action, `approachSelect`, checked (the field known, the end and the
// approach its own). Resolved when an approach is engaged: the field selected, else the flight plan's destination, else the
// nearest ahead; its end and approach the one picked (game/approach-choice.ts) — the reason said.
// (Its methods, out of controls.ts: installed on its prototype — `this` the controller.)

import { CARRIER, carrierByCode } from "../game/carrier";
import { type Asker, type Choice, chooseApproach, chooseField, type Wind } from "../game/approach-choice";
import { fromRunway, glideClearance, glideHeight, type IlsRunway, runwayId } from "../game/ils";
import { RUNWAY_LENGTH, reciprocal, type Site, SITES } from "../game/sites";
import { isAircraft } from "../vessels";
import { fleet } from "../fleet";
import { t, tf } from "../i18n";
import { geoidDeg } from "../system/geoid";
import { bodyFixedOf, groundBare, groundRelief } from "../system/our-surface";
import { wgs84Direct, wgs84Inverse } from "../system/ellipsoid";
import { daysOf } from "../system/solar";
import { weatherAt, windFromAt } from "../weather";
import { type Approach, approachesFor, approachTileIn, loadApproachTile, runwayEnd } from "../world/approaches";
import { approachFixes, approachLabel, approachText, type FieldCard, holdOf, type MapApproach } from "../world/approach-draw";
import { unitsFor } from "../ui/unitsys";
import { type Airfield, fieldByCode, fieldCached, fieldsNear, runwayAxis } from "../world/runways";
import type { CameraController } from "../controls";

/** The approach chosen: each part « auto » or named. */
export interface ApproachSel {
  /** the airfield's code */
  field: string | "auto";
  /** the runway's end (« 31R ») */
  rwy: string | "auto";
  /** the approach's id (« I31R », « C31R ») */
  approach: string | "auto";
  entry: "auto" | "straight" | "vectors" | "iaf";
  /** the published transition flown (its first fix's name: « ARCHI »), when the approach has some (the CIFP's — AP3);
   *  « none »: vectors to its final, no transition; « auto »: the one whose first fix is the nearest */
  via: string | "auto" | "none";
}

export const AUTO_SEL: ApproachSel = { field: "auto", rwy: "auto", approach: "auto", entry: "auto", via: "auto" };

/** An approach's published transitions by name: the first fix of each (the IAF's) — « vectors » always possible besides; a built
 *  approach's own (its IAF on the axis) is no VIA to choose. */
export const viasOf = (a: Approach) => (a.source === "cifp" ? a.transitions.map((t) => t[0]?.fix ?? "").filter(Boolean) : []);

/** What an engaged approach resolved to, with why. */
export interface ApproachResolved {
  field: Airfield;
  approach: Approach;
  /** « selected », « plan », « ahead », « nearest », « named » */
  fieldWhy: string;
  /** the automatic choice, when the end or approach was « auto » */
  choice: Choice | null;
  gen: number;
}

declare module "../controls" {
  interface CameraController {
    approachSel: ApproachSel;
    approachGen: number;
    approachLast: ApproachResolved | null;
    approachSelect: typeof approachSelect;
    approachState: typeof approachState;
    approachResolve: typeof approachResolve;
    approachPreview: typeof approachPreview;
    approachFields: typeof approachFields;
    approachReason: typeof approachReason;
    approachForField: typeof approachForField;
    approachesAt: typeof approachesAt;
    approachMapData: typeof approachMapData;
    approachCard: typeof approachCard;
  }
}

const KT = 0.514444;
/** a craft's runway needs: the least length [m], paved or not, its cross-wind limit [m/s] */
function needs(): { minLen: number; paved: boolean; xwind: number } {
  // (the A320: 2 000 m — Le Bourget's 09/27, 1 854 m, overrun with its ILS taken, the gear broken: 15 Nov 2026)
  if (fleet.active === "a320") return { minLen: 2000, paved: true, xwind: 38 * KT };
  // (the F-35: a conventional landing's runway, any hard surface)
  return { minLen: 1500, paved: true, xwind: 30 * KT };
}

/** The wind at an airfield as the flight has it (calm in fair weather, as landingEnd took it). */
function windAt(c: CameraController, f: { lat: number; lon: number }): Wind {
  if (c.s.weather === "fair") return { from: 0, spd: 0 };
  const days = daysOf(c.nowTime());
  const w = weatherAt(c.s, { body: "earth", lat: f.lat, lon: f.lon }, days, c.weatherReal);
  return { from: windFromAt(w, f, days), spd: w.wind.u10 };
}

function askerOf(c: CameraController): Asker | null {
  const g = c.geoNow();
  if (!g) return null;
  const track = g.gs > 20 ? ((((g.track * 180) / Math.PI) % 360) + 360) % 360 : Number.NaN;
  // (the most tail wind accepted: the player's — PLAN-APPROCHES AP8, the Labo; 10 kt by default)
  const tail = Number(c.s.approachAutoTailwindKt);
  return { lat: g.lat, lon: g.lon, track, ...needs(), ...(Number.isFinite(tail) ? { tailMax: Math.max(tail, 0) * KT } : {}) };
}

/** A game's own site (sites.ts SITES: one runway, its two ends named) as an airfield: the same choice for all, no tile needed. */
export function siteField(s: Site): Airfield {
  const r = reciprocal(s);
  const hdg = s.rwy ?? 0;
  return {
    ident: s.icao ?? s.name,
    icao: s.icao ?? s.name,
    iata: "",
    name: s.name,
    kind: "large",
    lat: s.lat,
    lon: s.lon,
    elev: s.elev ?? 0,
    city: "",
    scheduled: false,
    runways: [
      {
        le: s.des?.[0] ?? runwayId(hdg),
        he: s.des?.[1] ?? runwayId(hdg + 180),
        lat1: s.lat,
        lon1: s.lon,
        lat2: r.lat,
        lon2: r.lon,
        hdg,
        len: s.len ?? RUNWAY_LENGTH,
        wid: 45,
        surface: "paved",
        lit: true,
        elev1: s.elev ?? 0,
        elev2: r.elev ?? s.elev ?? 0,
        approx: false,
      },
    ],
  };
}

const gameSites = () => SITES.filter((x) => x.body === "earth" && x.runway && x.rwy !== undefined && !x.reverse);
const siteNamed = (code: string) => {
  const n = code.trim().toLowerCase();
  return gameSites().find((x) => x.icao?.toLowerCase() === n || x.name.toLowerCase() === n) ?? null;
};

/** The airfields made from a game's site (siteField): their own runway is all they have — no tile waited for. */
const fromSite = new WeakSet<Airfield>();

/**
 * An airfield by its code: in the world's tiles already, else a game's site so named — the world's own fetched meanwhile, and
 * its approaches, for the next time —, else fetched (then `ready` called back).
 */
function fieldNamed(code: string, ready: () => void): Airfield | null | "loading" {
  const f = fieldCached(code);
  if (f) return f;
  const site = siteNamed(code);
  if (site) {
    const sf = siteField(site);
    fromSite.add(sf);
    void fieldByCode(code).then((x) => x && loadApproachTile(x.lat, x.lon));
    return sf;
  }
  void fieldByCode(code).then((x) => x && ready());
  return "loading";
}

/**
 * The approach chosen, changed: by the wheel, the maps, the crew, TARS, the flight plan (`by` names it). Checked — the airfield
 * known (fetched when it is not in yet), its end and approach its own —; the generation counted. What to say.
 */
function approachSelect(this: CameraController, sel: Partial<ApproachSel>, by = "pilot"): string {
  const next: ApproachSel = { ...this.approachSel, ...sel };
  // (another airfield: its end and approach back to « auto » unless given with it)
  if (sel.field !== undefined && sel.field !== this.approachSel.field) {
    if (sel.rwy === undefined) next.rwy = "auto";
    if (sel.approach === undefined) next.approach = "auto";
  }
  // (another approach: its transition back to « auto » unless given with it)
  if (sel.via === undefined && (next.approach !== this.approachSel.approach || next.field !== this.approachSel.field)) next.via = "auto";
  next.via ??= "auto";
  // (a carrier at sea — W7 —: its recovery's own approach, by instruments; no runway, no procedure to pick)
  const cv = next.field !== "auto" ? carrierByCode(next.field) : null;
  if (cv) {
    this.approachSel = { ...AUTO_SEL, field: CARRIER[cv].code };
    this.approachGen++;
    const what = tf("{0}: carrier approach by instruments (Case III)", CARRIER[cv].name);
    return by ? tf("Approach: {0} ({1})", what, by) : tf("Approach: {0}", what);
  }
  if (next.field !== "auto") {
    const f = fieldNamed(next.field, () => this.approachSelect(sel, by));
    if (f === "loading") return tf("Approach: {0} — its data coming", next.field);
    if (!f) return tf("Approach: no airfield {0}", next.field);
    next.field = f.icao || f.ident;
    void loadApproachTile(f.lat, f.lon);
    const list = approachesFor(f);
    if (next.rwy !== "auto" && !list.some((a) => endOf(a.rwy) === endOf(next.rwy)))
      return tf("Approach: {0} has no runway {1}", next.field, next.rwy);
    if (next.approach !== "auto") {
      const a = list.find((x) => x.id === next.approach.toUpperCase());
      if (!a) return tf("Approach: {0} has no approach {1}", next.field, next.approach);
      next.rwy = a.rwy;
      next.approach = a.id;
      if (next.via !== "auto" && next.via !== "none" && !viasOf(a).includes(next.via.toUpperCase()))
        return tf("Approach: {0} {1} has no transition {2}", next.field, a.id, next.via);
      if (next.via !== "auto" && next.via !== "none") next.via = next.via.toUpperCase();
    } else if (next.via !== "auto") return tf("Approach: a transition with its approach ({0})", next.via);
  } else if (next.rwy !== "auto" || next.approach !== "auto") return t("Approach: an airfield first");
  this.approachSel = next;
  this.approachGen++;
  return this.approachReason(by);
}

const endOf = (s: string) => s.replace(/^0+(?=\d)/, "").toUpperCase();

/** The approach chosen said: « Auto », or the field, end and approach named. */
function approachReason(this: CameraController, by = ""): string {
  const s = this.approachSel;
  const what =
    s.field === "auto"
      ? t("automatic")
      : s.approach !== "auto"
        ? `${s.field} ${s.approach}${s.via === "none" ? ` ${t("by vectors")}` : s.via !== "auto" ? ` ${tf("via {0}", s.via)}` : ""}`
        : s.rwy !== "auto"
          ? tf("{0} runway {1}", s.field, s.rwy)
          : tf("{0}, its runway automatic", s.field);
  return by ? tf("Approach: {0} ({1})", what, by) : tf("Approach: {0}", what);
}

/** The state as every screen reads it: the selection, its generation, the last resolution (field, end, approach, source, why). */
function approachState(this: CameraController) {
  const L = this.approachLast;
  return {
    sel: { ...this.approachSel },
    gen: this.approachGen,
    resolved: L
      ? {
          field: L.field.icao || L.field.ident,
          rwy: L.approach.rwy,
          approach: L.approach.id,
          kind: L.approach.kind,
          source: L.approach.source,
          fieldWhy: L.fieldWhy,
          why: L.choice?.why ?? null,
          gen: L.gen,
        }
      : null,
  };
}

/**
 * The approach to fly now: the airfield (`name` given, else the one selected, else the flight plan's destination, else the
 * nearest ahead within 150 km), its end and approach (`runway` given, else selected, else the automatic choice) — as the ILS's
 * runway (its threshold, the final's course, its elevation). « loading »: its data coming (`ready` called once it is in).
 */
function approachResolve(
  this: CameraController,
  o: { name?: string; runway?: string; ready?: () => void } = {},
): { W: IlsRunway; resolved: ApproachResolved } | { say: string } | "loading" {
  const r = pick(this, o);
  if (r === "loading" || "say" in r) return r;
  this.approachLast = r;
  return { resolved: r, W: runwayOfApproach(r.field, r.approach) };
}

/**
 * What an engagement now would fly — the airfield, its end and approach, why — without engaging nor recording it (PLAN-APPROCHES
 * AP8: the wheel's « Auto — LFML ILS 31R »). « loading »: the airfield's data coming.
 */
function approachPreview(
  this: CameraController,
  o: { name?: string; runway?: string } = {},
): ApproachResolved | { say: string } | "loading" {
  return pick(this, o);
}

/** The airfields an approach could go to now (the wheel's « Airfield »): the plan's destination, the one selected, the nearest
 *  ahead (5 at most) — each once, with why and its distance [m]. */
function approachFields(
  this: CameraController,
): { code: string; name: string; why: "plan" | "selected" | "ahead" | "carrier"; dist: number }[] {
  const asker = askerOf(this);
  if (!asker) return [];
  const out: { code: string; name: string; why: "plan" | "selected" | "ahead" | "carrier"; dist: number }[] = [];
  // (the carriers at sea within 150 km — PLAN-GUERRE-AAA W7, Sam: « les porte-avions doivent aussi être sélectionnables comme piste
  // d'atterrissage, approche aux instruments » —: their approach the recovery's, its Case III by instruments; first, the nearest)
  for (const c of this.carrierNow?.() ?? []) {
    const d = wgs84Inverse(asker.lat, asker.lon, c.P.lat, c.P.lon).d;
    if (d < 150_000) out.push({ code: CARRIER[c.sp.kind].code, name: CARRIER[c.sp.kind].name, why: "carrier", dist: d });
  }
  out.sort((a, b) => a.dist - b.dist);
  const add = (f: Airfield | null, why: "plan" | "selected" | "ahead") => {
    const code = f ? f.icao || f.ident : "";
    if (!f || !code || out.some((x) => x.code === code)) return;
    out.push({ code, name: f.name, why, dist: wgs84Inverse(asker.lat, asker.lon, f.lat, f.lon).d });
  };
  const dest = this.nav.route?.wps.at(-1)?.field?.icao;
  if (dest) add(fieldCached(dest), "plan");
  if (this.approachSel.field !== "auto") add(fieldCached(this.approachSel.field), "selected");
  const N = needs();
  const near = fieldsNear(asker.lat, asker.lon, 150_000, (x) =>
    x.runways.some((w) => w.len >= N.minLen && (!N.paved || w.surface === "paved")),
  );
  const ahead = near
    .map((f) => {
      const g = wgs84Inverse(asker.lat, asker.lon, f.lat, f.lon);
      const brg = ((((g.az * 180) / Math.PI) % 360) + 360) % 360;
      const off = Number.isFinite(asker.track) ? Math.abs(((brg - asker.track + 540) % 360) - 180) : 0;
      return { f, d: g.d, off };
    })
    .filter((x) => x.off <= 60)
    .sort((a, b) => a.d - b.d);
  for (const x of ahead) {
    if (out.filter((y) => y.why === "ahead").length >= 5) break;
    add(x.f, "ahead");
  }
  return out;
}

/** The airfield, its end and approach for an engagement now (`approachResolve`, `approachPreview`). */
function pick(
  c: CameraController,
  o: { name?: string; runway?: string; ready?: () => void },
): ApproachResolved | { say: string } | "loading" {
  if (!isAircraft(fleet.active)) return { say: t("ILS: the F-35, the A320") };
  const asker = askerOf(c);
  if (!asker) return { say: t("ILS: in the air") };
  const S = c.approachSel;
  const ready = o.ready ?? (() => {});
  let f: Airfield | null = null,
    fieldWhy = "named";
  const named = o.name ?? (S.field !== "auto" ? S.field : c.nav.route?.wps.at(-1)?.field?.icao);
  if (named && carrierByCode(named))
    return { say: tf("{0}: carrier approach by instruments (Case III)", CARRIER[carrierByCode(named)!].name) };
  if (named) {
    const x = fieldNamed(named, ready);
    if (x === "loading") return "loading";
    f = x;
    fieldWhy = o.name ? "named" : S.field !== "auto" ? "selected" : "plan";
    if (!f) return { say: tf("ILS: no runway called {0}", named) };
  } else {
    const N = needs();
    const near = fieldsNear(asker.lat, asker.lon, 150_000, (x) =>
      x.runways.some((w) => w.len >= N.minLen && (!N.paved || w.surface === "paved")),
    );
    // (the game's own sites too, those the world's tiles in have not)
    for (const site of gameSites())
      if (!near.some((x) => x.icao === site.icao)) {
        const sf = siteField(site);
        fromSite.add(sf);
        near.push(sf);
      }
    const ch = chooseField(near, asker);
    if (!ch) return { say: t("ILS: no runway within 150 km") };
    f = ch.f;
    fieldWhy = ch.ahead ? "ahead" : "nearest";
  }
  // (its real approaches: their tile fetched first — once; until then the built ones would be all it has. A game's site not
  // waited for: its own runway is the one it has)
  // (its real approaches' tile comes with the runways' — world/approaches.ts —; not in yet: asked, and the approach flown now
  // with what is known — an engagement never left waiting: a recipe, TARS, the wheel engage at once)
  if (!approachTileIn(f.lat, f.lon) && !fromSite.has(f)) void loadApproachTile(f.lat, f.lon);
  let list = approachesFor(f);
  const runway =
    o.runway ?? (f.icao === S.field || f.ident === S.field ? (S.approach !== "auto" ? null : S.rwy !== "auto" ? S.rwy : null) : null);
  const approachId = !o.runway && (f.icao === S.field || f.ident === S.field) && S.approach !== "auto" ? S.approach : null;
  let choice: Choice | null = null;
  let a: Approach | undefined;
  if (approachId) a = list.find((x) => x.id === approachId);
  else if (runway) {
    list = list.filter((x) => endOf(x.rwy) === endOf(runway));
    if (!list.length) return { say: tf("ILS: no runway {0} at {1}", runway, f.icao || f.ident) };
    choice = chooseApproach(f, list, asker, windAt(c, f), thinOver(f));
    a = choice?.a;
  } else {
    choice = chooseApproach(f, list, asker, windAt(c, f), thinOver(f));
    a = choice?.a;
  }
  if (!a) return { say: tf("ILS: no runway at {0}", f.icao || f.ident) };
  return { field: f, approach: a, fieldWhy, choice, gen: c.approachGen };
}

/** The approach's runway frame for the ILS (its threshold, final course, level, the runway's length). The level the data's — unless
 *  the relief at the threshold stands over it by more than 150 m: OurAirports' elevation missing or wrong (Minsk's UMMA and UMDD at
 *  0 m): the slope under the ground, every end refused — the relief's then (PLAN-APPROCHES AP10). */
export function runwayOfApproach(f: Airfield, a: Approach, ground: (lat: number, lon: number) => number = groundMsl): IlsRunway {
  const rw = f.runways.find((r) => r.le === a.rwy || r.he === a.rwy);
  const under = ground(a.thr.lat, a.thr.lon);
  // (the course flown down to the wheels: the runway's own axis — from its threshold to the far one, as it is drawn (world/runways
  // runwayAxis) — when its thresholds are known and the published course is within 5° of it; the localizer's course alone took Le
  // Bourget's 07 0.3° off the runway drawn: the A320's autoland touched down 1.7 km in, ~10 m left of the asphalt — 26 Nov 2026, Sam)
  const end = runwayEnd(f, a.rwy);
  const ax = end && !end.rw.approx ? runwayAxis(end.thr.lat, end.thr.lon, end.far.lat, end.far.lon) : null;
  const off = ax ? Math.abs(((ax.hdg - a.crs + 540) % 360) - 180) : 99;
  const hdg = ax && off < 5 ? ax.hdg : a.crs;
  const W: IlsRunway = {
    name: f.name,
    icao: f.icao || f.ident,
    lat: a.thr.lat,
    lon: a.thr.lon,
    hdg,
    elev: under > a.thr.elev + 150 ? under : a.thr.elev,
    len: rw?.len ?? 2500,
    des: a.rwy,
    // (its published slope — Marseille's 31R at 4°: checked against the relief at 3° it was refused, 15 Nov 2026 —; flown at it)
    glide: a.angle,
  };
  // (a built approach over rising ground: steepened, as a visual approach over obstacles is — the first slope of 3.25…4.5° clear of the
  // relief known; at 3° the F-35 touched the ground 300–600 m before the threshold at OEKF, OAMS, PAKP — the campaign's sample, AP10b)
  if (a.source === "built" && glideClearance(W, ground).thin)
    for (let g = 3.25; g <= 4.5 + 1e-9; g += 0.25)
      if (!glideClearance({ ...W, glide: g }, ground).thin) {
        W.glide = g;
        break;
      }
  return W;
}

/** The ground's height over the sea at a place [m] (the relief over the ellipsoid less the geoid; the sea 0) — from the data alone,
 *  the procedural detail left out: the approaches' slopes, their joins' floors, the guidance's heights judged on it (Sam, 16 Nov 2026,
 *  PLAN-APPROCHES §9 q. 4 — on the detail 360 of the F-35's airfields had no end to fly, 92 on the data). */
export const groundMsl = (lat: number, lon: number) =>
  Math.max(groundBare("earth", bodyFixedOf("earth", lat, lon, 0)) - geoidDeg(lat, lon), 0);

/** The ground a join's floors keep over [m over the sea]: the data's and the ground drawn — its procedural detail —, the higher. Out of
 *  the approach corridor (J7-1: the detail cut under each final to 18.5 km, the two equal there) the detail stands, and the craft must
 *  never fly through a hill it sees (Sam, 16 Nov 2026: « sol dessiné » — 2 712 ends of the campaign had a join's leg under it); the
 *  slopes and the guidance's heights stay judged on the data (`groundMsl`, question 4). */
export const groundJoinMsl = (lat: number, lon: number) => {
  const q = bodyFixedOf("earth", lat, lon, 0);
  return Math.max(Math.max(groundBare("earth", q), groundRelief("earth", q)) - geoidDeg(lat, lon), 0);
};

/** A field's built approach a controller could not give: its glideslope not clear of the relief known (game/ils.ts
 *  glideClearance « thin »), or its safe height round the legs over the slope at the join (`boxOverSlope`). */
const thinOver = (f: Airfield) => (a: Approach) => {
  const W = runwayOfApproach(f, a);
  return glideClearance(W, groundMsl).thin || boxOverSlope(W);
};

/**
 * Whether the relief round an approach's outer part (4–26 km out, 7 km either side, + 1 000 ft — where the join and its legs
 * lie) is over the glideslope at the join (16 km) + 150 m: the slope met from below nowhere — Nice's 22R from the north-east,
 * over Monaco's hills and Mont Agel's slopes: 5 000 ft there, the slope at 2 800 ft. The A320 overflew the runway at 1 250 m,
 * the F-35 was established 8 km out (15 Nov 2026, AP3).
 */
export function boxOverSlope(W: IlsRunway): boolean {
  let top = 0;
  for (let d = 4000; d <= 26_000; d += 1000)
    for (let x = -7000; x <= 7000; x += 1000) {
      const p = fromRunway(W, -d, x);
      top = Math.max(top, groundMsl(p.lat, p.lon));
    }
  return top + 1000 * 0.3048 > W.elev + glideHeight(W, -16_000) + 150;
}

/**
 * The approach a flight would fly at an airfield, without being in the air (the flight plan's arrival, the MCDU's pages): the one
 * selected there, else the automatic choice seen from `from` (the plan's previous point) towards the field — its track that way.
 * Null: the field not known yet (its tile coming: asked), or no approach.
 */
function approachForField(
  this: CameraController,
  code: string,
  from: { lat: number; lon: number } | null,
): { f: Airfield; a: Approach; via: string | null } | null {
  const f = knownField(code);
  if (!f) return null;
  if (!approachTileIn(f.lat, f.lon)) void loadApproachTile(f.lat, f.lon);
  const list = approachesFor(f);
  const S = this.approachSel;
  const mine = S.field === f.icao || S.field === f.ident;
  const named = mine && S.approach !== "auto" ? list.find((x) => x.id === S.approach) : undefined;
  if (named) return { f, a: named, via: S.via !== "auto" ? S.via : null };
  const at = from ?? this.geoNow() ?? { lat: f.lat, lon: f.lon };
  const g = wgs84Inverse(at.lat, at.lon, f.lat, f.lon);
  const track = g.d > 2000 ? ((((g.az * 180) / Math.PI) % 360) + 360) % 360 : Number.NaN;
  const pool = mine && S.rwy !== "auto" ? list.filter((x) => endOf(x.rwy) === endOf(S.rwy)) : list;
  const c = chooseApproach(f, pool.length ? pool : list, { lat: at.lat, lon: at.lon, track, ...needs() }, windAt(this, f), thinOver(f));
  return c ? { f, a: c.a, via: null } : null;
}

/** An airfield known now (the world's, else the game's own site); else its tile asked and null. */
function knownField(code: string): Airfield | null {
  const site = siteNamed(code);
  const f = fieldCached(code) ?? (site ? siteField(site) : null);
  if (!f) void fieldByCode(code);
  return f;
}

/** An airfield's approaches now (its tile asked when not in: the built ones until it comes); null: the field not known yet. */
function approachesAt(this: CameraController, code: string): Approach[] | null {
  const f = knownField(code);
  if (!f) return null;
  if (!approachTileIn(f.lat, f.lon)) void loadApproachTile(f.lat, f.lon);
  return approachesFor(f);
}

/**
 * The approach the screens draw (world/approach-draw.ts — PLAN-APPROCHES AP4): the one engaged (with its join planned), else the
 * selected airfield's, else the flight plan's destination's — its fixes (its transition when one is chosen), missed approach,
 * hold, and the field's other approaches. Worked out again only when what decides it changes.
 */
function approachMapData(this: CameraController): MapApproach | null {
  const S = this.approachSel;
  const engaged = (this.ilsRun || this.a320App) && this.approachLast ? this.approachLast : null;
  const join = this.ilsRun?.join ?? this.a320App?.join ?? null;
  const W = this.nav.route.wps;
  const dest = W.at(-1);
  const code = S.field !== "auto" ? S.field : dest?.field ? (dest.field.icao ?? dest.name) : null;
  const key = engaged
    ? `e|${engaged.field.ident}|${engaged.approach.id}|${engaged.gen}`
    : code
      ? `s|${code}|${S.approach}|${S.via}|${S.rwy}|${this.approachGen}|${W.at(-2)?.name ?? ""}`
      : "";
  if (!key) return null;
  if (mapMemo.key === key && mapMemo.join === join && mapMemo.i === join?.i && mapMemo.v) return mapMemo.v;
  let a: Approach | null = engaged?.approach ?? null;
  let f: Airfield | null = engaged?.field ?? null;
  let via: string | null = null;
  if (!a && code) {
    const r = this.approachForField(code, S.field !== "auto" ? null : (W.at(-2) ?? null));
    if (!r) return null;
    a = r.a;
    f = r.f;
    via = r.via;
  }
  if (!a || !f) return null;
  const tr = via && via !== "none" ? (a.transitions.find((t) => t[0]?.fix === via) ?? null) : null;
  const v: MapApproach = {
    id: a.id,
    field: f.icao || f.ident,
    rwy: a.rwy,
    label: approachLabel(a),
    thr: { lat: a.thr.lat, lon: a.thr.lon },
    crs: a.crs,
    cone: !!a.loc,
    fixes: approachFixes(a, tr),
    missed: a.missed.filter((l) => l.lat !== undefined && l.lon !== undefined).map((l) => [l.lat!, l.lon!]),
    hold: holdOf(a),
    join: engaged && join ? join.plan.pts.slice(join.i).map((p): [number, number] => [p.lat, p.lon]) : [],
    engaged: !!engaged,
    profile: {
      elev: a.thr.elev,
      ground: Array.from({ length: 26 }, (_, k) => {
        const p = wgs84Direct(a.thr.lat, a.thr.lon, ((a.crs + 180) * Math.PI) / 180, k * 1000);
        return groundMsl(p.lat, p.lon);
      }),
    },
    others: approachesFor(f)
      .filter((x) => x.id !== a.id && x.source !== "built")
      .map((x) => ({ id: x.id, rwy: x.rwy, label: approachLabel(x), thr: { lat: x.thr.lat, lon: x.thr.lon }, crs: x.crs })),
  };
  mapMemo = { key, join, i: join?.i, v };
  return v;
}
/** An airfield's card's approaches (world/approach-draw.ts FieldCard — the tactical map, the crew): per end, the approaches and
 *  the wind on it; the automatic choice from where the craft is, its reason; the selection there. */
function approachCard(this: CameraController, f: Airfield): FieldCard {
  if (!approachTileIn(f.lat, f.lon)) void loadApproachTile(f.lat, f.lon);
  const list = approachesFor(f);
  const code = f.icao || f.ident;
  const wind = windAt(this, f);
  const g = this.geoNow();
  const asker = g ? askerOf(this) : null;
  const c = asker ? chooseApproach(f, list, asker, wind, thinOver(f)) : null;
  const S = this.approachSel;
  const mine = S.field === f.icao || S.field === f.ident;
  const ends: FieldCard["ends"] = [];
  // (the built approaches listed as the player asks — PLAN-APPROCHES AP8, `approachShowBuilt`; the automatic choice above unchanged)
  for (const a of list.filter((x) => this.s.approachShowBuilt !== false || x.source !== "built")) {
    let e = ends.find((x) => endOf(x.rwy) === endOf(a.rwy));
    if (!e) {
      const calm = wind.spd < 0.5;
      const r = ((wind.from - a.crs) * Math.PI) / 180;
      e = {
        rwy: a.rwy,
        head: calm ? null : wind.spd * Math.cos(r),
        cross: calm ? null : Math.abs(wind.spd * Math.sin(r)),
        approaches: [],
      };
      ends.push(e);
    }
    e.approaches.push({ id: a.id, text: approachText(a), vias: viasOf(a) });
  }
  return {
    field: code,
    auto: c ? { id: c.a.id, why: sayResolved({ field: f, approach: c.a, fieldWhy: "named", choice: c, gen: 0 }, unitsFor(this.s)) } : null,
    selected: mine ? { rwy: S.rwy, approach: S.approach, via: S.via } : null,
    ends,
  };
}

let mapMemo: { key: string; join: unknown; i: number | undefined; v: MapApproach | null } = { key: "", join: null, i: undefined, v: null };

/** The resolution's reason said: « LFML ILS 31R — head wind 6 m/s, CAT I », « LFTH 23 built — the nearest ahead ». */
export function sayResolved(r: ApproachResolved, units: { fSpd: (v: number) => string }): string {
  const a = r.approach;
  const code = r.field.icao || r.field.ident;
  const head = a.kind === "VIS" ? tf("{0} {1} built", code, a.rwy) : `${code} ${a.kind} ${a.rwy}`;
  const w = r.choice?.why;
  const parts: string[] = [];
  if (w?.wind) parts.push(tf("head wind {0}", units.fSpd(w.wind.head)));
  if (a.loc?.cat) parts.push(`CAT ${a.loc.cat}`);
  if (r.fieldWhy === "plan") parts.push(t("the plan's destination"));
  else if (r.fieldWhy === "ahead") parts.push(t("the nearest ahead"));
  return parts.length ? `${head} — ${parts.join(", ")}` : head;
}

export function installApproach(C: { prototype: CameraController }) {
  // (the state's first values on the prototype: each controller's own once it changes — approachSelect sets new objects)
  Object.assign(C.prototype, { approachSel: AUTO_SEL, approachGen: 0, approachLast: null });
  Object.assign(C.prototype, {
    approachSelect,
    approachState,
    approachResolve,
    approachPreview,
    approachFields,
    approachReason,
    approachForField,
    approachesAt,
    approachMapData,
    approachCard,
  });
}

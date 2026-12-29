// What the A320's NDs show beyond the flight's figures (docs/PLAN-A320.md, A7): the flight plan (its points, the active
// one — the "to" of the leg flown —, the distance, bearing and time to it), the airfields about (OurAirports' world:
// world/runways.ts — their runways' thresholds), the traffic its TCAS hears (the picture's transponders: radar/picture.ts,
// radar/tcas.ts — east, north of us, its height over us, climbing or descending, its grading). Gathered four times a
// second at most: the displays refresh at ten.

import type { CameraController } from "../../controls";
import { gcCourse, gcDist } from "../../game/flightplan";
import { SENSOR } from "../../radar/picture";
import { fieldsNearCached } from "../../world/runways";
import { navNear } from "../../world/navdb";
import { edgesNear } from "../../game/airportnet";
import { placeAlong } from "../fmgc/vprofile";

const NM = 1852;
const FT = 3.28084;

export interface NdWaypoint {
  name: string;
  lat: number;
  lon: number;
  /** its altitude constraint [ft], its sense (« + » at or above, « - » at or below, « » at); predicted missed (vprofile.ts — N3) */
  alt?: number;
  sign?: string;
  missed?: boolean;
  /** an airfield's point */
  field: boolean;
}

/** A pseudo-waypoint of the managed vertical profile (PLAN-A320-VOL-AAA N3): its kind and place; `armed` (T/D: the descent armed;
 *  DECEL: NAV and the speed managed — magenta) */
export interface NdPseudo {
  kind: "TC" | "TD" | "DECEL";
  lat: number;
  lon: number;
  armed: boolean;
}

export interface NdField {
  icao: string;
  lat: number;
  lon: number;
  /** a large or medium airfield (shown first, and farther) */
  major: boolean;
  /** its runways' thresholds [°] */
  rwys: [number, number, number, number][];
}

export interface NdTraffic {
  /** east, north of us [NM]; its height over us [ft]; its vertical speed's sense (+1 climbing, −1 descending, 0) */
  e: number;
  n: number;
  dz: number;
  vs: number;
  level: "other" | "proximate" | "TA" | "RA";
}

export interface NdExtra {
  route: NdWaypoint[];
  /** T/C, T/D, DECEL ahead on the plan */
  pseudo: NdPseudo[];
  /** the active waypoint's index in route (−1: none), its distance [NM], its true bearing [°], the time there [s] */
  active: number;
  dist: number;
  brg: number;
  ete: number;
  /** the route flown (LNAV engaged: its legs drawn green, else dashed) */
  nav: boolean;
  fields: NdField[];
  /** the navigation database's points about the craft (world/navdb.ts — PLAN-A320-VOL-AAA N1): the radio aids within 400 km, the fixes
   *  within 150 km — the EFIS's VOR.D, NDB and WPT layers */
  aids: { id: string; kind: string; lat: number; lon: number }[];
  traffic: NdTraffic[];
  /** on the ground at an airport whose network is in (controller/a320taxi.ts — Airbus's OANS): its taxiways and
   *  runways within 2.5 km (lat, lon of each end, its kind), the taxi route left, the stand, the next turn's taxiway */
  taxi: NdTaxi | null;
  appr: NdApproach | null;
}

/** The approach the arrival flies (PLAN-APPROCHES AP3c): engaged (the ILS's resolution), else the plan's destination's (the
 *  selection, else the choice seen from the plan's previous point). */
export interface NdApproach {
  /** ours (« I28R »), its runway's end, the airfield */
  id: string;
  rwy: string;
  field: string;
  /** the threshold and the far end [°], the final course [° true] */
  thr: [number, number];
  far: [number, number];
  crs: number;
  /** the localizer: its identifier, frequency [MHz], category */
  loc: { ident: string; freq: number; cat?: string } | null;
  /** the missed approach's placed points from the threshold [°] */
  missed: [number, number][];
}

export interface NdTaxi {
  lines: [number, number, number, number, string][];
  route: [number, number][];
  stand: { lat: number; lon: number; ref: string | null } | null;
  next: string | null;
  /** the speed to roll at [kt] */
  adviseKt: number;
}

let cache: { at: number; v: NdExtra | null } = { at: -1, v: null };

/** The ND's extra data now (null: away from the Earth). */
export function ndExtra(c: CameraController): NdExtra | null {
  const now = performance.now();
  if (now - cache.at < 250) return cache.v;
  cache = { at: now, v: build(c) };
  return cache.v;
}

function build(c: CameraController): NdExtra | null {
  const g = c.geoNow();
  if (!g) return null;
  const N = c.nav;
  const W = N.route.wps;
  const VP = c.a320Vprof;
  const route: NdWaypoint[] = W.map((w, i) => ({
    name: w.name,
    lat: w.lat,
    lon: w.lon,
    ...(w.alt !== undefined ? { alt: w.alt * FT } : {}),
    ...(w.cstr ? { sign: w.cstr[0] !== null && w.cstr[1] === null ? "+" : w.cstr[0] === null && w.cstr[1] !== null ? "-" : "" } : {}),
    ...(VP?.pts.find((p) => p.i === i)?.missed ? { missed: true } : {}),
    field: !!w.field,
  }));
  const L = N.last.l;
  let active = W.length ? Math.min(Math.max(N.lnav?.active ?? (W.length > 1 ? 1 : 0), 0), W.length - 1) : -1;
  if (L && !L.done && L.active >= 0 && L.active < W.length) active = L.active;
  let dist = 0,
    brg = 0,
    ete = Number.NaN;
  if (active >= 0) {
    const w = W[active]!;
    dist = gcDist(g, w) / NM;
    brg = ((((gcCourse(g, w) * 180) / Math.PI) % 360) + 360) % 360;
    ete = g.gs > 1 ? (dist * NM) / g.gs : Number.NaN;
  }
  // (the airfields within 400 km: the large and medium ones, the small within 60 km)
  const fields: NdField[] = fieldsNearCached("a320-nd", g.lat, g.lon, 400_000, undefined, 2000)
    .filter(
      (f) =>
        f.kind === "large" ||
        f.kind === "medium" ||
        (f.kind === "small" && Math.abs(f.lat - g.lat) < 0.55 && Math.abs(f.lon - g.lon) < 0.8),
    )
    .slice(0, 300)
    .map((f) => ({
      icao: f.icao || f.ident,
      lat: f.lat,
      lon: f.lon,
      major: f.kind === "large" || f.kind === "medium",
      rwys: f.runways.map((r) => [r.lat1, r.lon1, r.lat2, r.lon2] as [number, number, number, number]),
    }));
  // (the radio aids within 400 km and the fixes within 150 km, from the tiles in — main.ts asks them about the A320 once a minute)
  const aids = [
    ...navNear(g.lat, g.lon, 400_000, (k) => k !== "FIX"),
    ...navNear(g.lat, g.lon, 150_000, (k) => k === "FIX").filter((p) => p.kind === "FIX"),
  ]
    // (a DME beside its VOR — EVX's 300 m off its VORTAC —: the VOR's symbol alone)
    .filter(
      (p, _i, all) =>
        p.kind !== "D" ||
        !all.some(
          (q) => q.kind !== "D" && q.kind !== "FIX" && q.id === p.id && Math.abs(q.lat - p.lat) < 0.03 && Math.abs(q.lon - p.lon) < 0.03,
        ),
    )
    .slice(0, 900)
    .map((p) => ({ id: p.id, kind: p.kind, lat: p.lat, lon: p.lon }));
  // (the transponders heard: the aircraft, not the ships)
  const traffic: NdTraffic[] = (c.picture?.tracks ?? [])
    .filter((T) => T.sensors & SENSOR.TCAS && T.kind === "air" && T.side !== "dead")
    .map((T) => ({
      e: T.r[0] / NM,
      n: T.r[1] / NM,
      dz: T.r[2] * FT,
      vs: T.v[2] > 2.5 ? 1 : T.v[2] < -2.5 ? -1 : 0,
      level: T.tcas ?? "other",
    }))
    .filter((t) => Math.hypot(t.e, t.n) < 40 && Math.abs(t.dz) < 9900);
  // (the taxi: the network about, the route ahead of the leg rolled on)
  const T = c.a320Taxi;
  const at = { lat: g.lat, lon: g.lon };
  const taxi: NdTaxi | null = T
    ? {
        lines: edgesNear(T.net, at, 2500),
        route: (T.route?.pts.slice(T.cue?.i ?? 0) ?? []).map((p) => [p.lat, p.lon] as [number, number]),
        stand: T.kind === "in" && T.stand ? { lat: T.stand.lat, lon: T.stand.lon, ref: T.stand.ref } : null,
        next: T.cue?.next?.name ?? null,
        adviseKt: T.cue?.adviseKt ?? 0,
      }
    : null;
  // (the profile's pseudo-waypoints on the legs ahead — N3)
  const pseudo: NdPseudo[] = [];
  const F = c.a320Fmgc;
  if (VP && active >= 0) {
    const put = (kind: NdPseudo["kind"], x: number | null, armed: boolean) => {
      if (x === null || x <= 0) return;
      const q = placeAlong(W, active, g, x);
      if (q) pseudo.push({ kind, lat: q.lat, lon: q.lon, armed });
    };
    put("TC", VP.tc, false);
    put("TD", VP.td, !!F?.desArmed);
    put("DECEL", VP.decel, !!F && F.lat === "NAV" && F.spdManaged);
  }
  return { route, pseudo, active, dist, brg, ete, nav: F ? F.lat === "NAV" : N.on.l, fields, aids, traffic, taxi, appr: approachOf(c) };
}

/** The approach shown (see NdApproach) — worked out again only when what decides it changes (the choice reads the relief). */
let apprMemo: { key: string; v: NdApproach | null } = { key: "", v: null };
function approachOf(c: CameraController): NdApproach | null {
  const W = c.nav.route.wps;
  const dest = W.at(-1);
  const engaged = (c.a320App || c.ilsRun) && c.approachLast ? c.approachLast : null;
  const code = dest?.field ? (dest.field.icao ?? dest.name) : null;
  const prev = W.at(-2);
  const key = engaged
    ? `e|${engaged.field.ident}|${engaged.approach.id}|${engaged.gen}`
    : code
      ? `p|${code}|${prev?.name}|${prev?.lat.toFixed(3)}|${c.approachGen}`
      : "";
  if (key === apprMemo.key) return apprMemo.v;
  let a = engaged?.approach ?? null;
  let f = engaged?.field ?? null;
  if (!a && code) {
    const r = c.approachForField(code, prev ?? null);
    // (the field not in yet: asked — tried again next time)
    if (!r) return null;
    a = r.a;
    f = r.f;
  }
  const end = a && f ? f.runways.find((x) => x.le === a.rwy || x.he === a.rwy) : undefined;
  const v: NdApproach | null =
    a && f
      ? {
          id: a.id,
          rwy: a.rwy,
          field: f.icao || f.ident,
          thr: [a.thr.lat, a.thr.lon],
          far: end ? (end.le === a.rwy ? [end.lat2, end.lon2] : [end.lat1, end.lon1]) : [a.thr.lat, a.thr.lon],
          crs: a.crs,
          loc: a.loc ? { ident: a.loc.ident, freq: a.loc.freq / 1000, ...(a.loc.cat ? { cat: a.loc.cat } : {}) } : null,
          missed: a.missed.filter((l) => l.lat !== undefined && l.lon !== undefined).map((l) => [l.lat!, l.lon!]),
        }
      : null;
  apprMemo = { key, v };
  return v;
}

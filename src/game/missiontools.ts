// The mission editor's tools (docs/PLAN-GUERRE-AAA.md W11d — Sam, 2 Dec 2026: « dans l'éditeur de mission, tous les outils nécessaires pour
// prévisualiser, planifier, mesurer, placer des objets… afin de pouvoir facilement créer des missions »). Pure, for the editor
// (src/ui/missioneditor.ts) and its tests:
//   measure   — a ruler's legs on the WGS84 ellipsoid: each its distance and initial bearing, their total, the time at a speed
//   snapRoad  — a ground unit placed near a war road (src/game/war-routes.json): its place on it, how far along
//   roadPoint — a place along a road
//   preview   — where each unit is `t` seconds in: an aircraft along its flight plan (else straight on), a vehicle along its road, a ship on
//               its heading; hidden before it appears (a trigger's: not known before the flight)
//   timeline  — what happens when: the appearances, the messages, the timed triggers, the time allowed
import { wgs84Direct, wgs84Inverse } from "../system/ellipsoid";
import type { Draft, DraftUnit } from "./missionedit";
import ROUTES from "./war-routes.json";

const D = Math.PI / 180;
type Pt = { lat: number; lon: number };

/** A ruler's legs on the ellipsoid: each its distance [m] and initial bearing [° true]; their total; the time at `speed` [m/s] */
export function measure(pts: Pt[], speed = 250) {
  const legs = pts.slice(1).map((p, i) => {
    const r = wgs84Inverse(pts[i]!.lat, pts[i]!.lon, p.lat, p.lon);
    return { d: r.d, brg: (((r.az / D) % 360) + 360) % 360 };
  });
  const total = legs.reduce((s, l) => s + l.d, 0);
  return { legs, total, time: speed > 0 ? total / speed : Number.POSITIVE_INFINITY };
}

/** A place along a road of the war's, `s` metres from its start (clamped to its ends), and its heading there [°]. */
export function roadPoint(id: string, s: number): (Pt & { hdg: number }) | null {
  const R = (ROUTES as Record<string, { pts: number[][]; len: number }>)[id];
  if (!R) return null;
  let left = Math.max(0, s);
  for (let k = 1; k < R.pts.length; k++) {
    const a = R.pts[k - 1]!,
      b = R.pts[k]!;
    const leg = wgs84Inverse(a[0]!, a[1]!, b[0]!, b[1]!);
    if (left <= leg.d || k === R.pts.length - 1) {
      const f = leg.d > 0 ? Math.min(1, left / leg.d) : 0;
      const p = wgs84Direct(a[0]!, a[1]!, leg.az, leg.d * f);
      return { lat: p.lat, lon: p.lon, hdg: (((leg.az / D) % 360) + 360) % 360 };
    }
    left -= leg.d;
  }
  const a = R.pts[0]!;
  return { lat: a[0]!, lon: a[1]!, hdg: 0 };
}

/** The nearest war road to a place within `within` [m]: its id, how far along it the place falls [m], the place on it. */
export function snapRoad(p: Pt, within = 400): { id: string; s: number; lat: number; lon: number; off: number } | null {
  let best: { id: string; s: number; lat: number; lon: number; off: number } | null = null;
  // (a flat frame about the place — a few hundred metres: east, north [m])
  const kx = 111_320 * Math.cos(p.lat * D),
    ky = 110_574;
  for (const [id, R] of Object.entries(ROUTES as Record<string, { pts: number[][] }>)) {
    let along = 0;
    for (let k = 1; k < R.pts.length; k++) {
      const a = R.pts[k - 1]!,
        b = R.pts[k]!;
      const ax = (a[1]! - p.lon) * kx,
        ay = (a[0]! - p.lat) * ky,
        bx = (b[1]! - p.lon) * kx,
        by = (b[0]! - p.lat) * ky;
      const dx = bx - ax,
        dy = by - ay,
        L = Math.hypot(dx, dy);
      const f = L > 0 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / (L * L))) : 0;
      const off = Math.hypot(ax + dx * f, ay + dy * f);
      if (off < within && (!best || off < best.off))
        best = { id, s: along + L * f, lat: a[0]! + (b[0]! - a[0]!) * f, lon: a[1]! + (b[1]! - a[1]!) * f, off };
      along += L;
    }
  }
  return best;
}

/** each kind's speed when none is given [m/s] (the fight's own: game/combat.ts SPEC) */
const SPEED: Partial<Record<DraftUnit["kind"], number>> = { drone: 60, fighter: 240, airliner: 220, traffic: 220, ship: 10, carrier: 12 };

/** Where each unit is `t` seconds in (the editor's preview): its place and heading [°], whether it is there yet. */
export function preview(d: Draft, t: number): { id: string; lat: number; lon: number; hdg: number; shown: boolean }[] {
  return d.units.map((u) => {
    const shown = !u.byTrigger && t >= (u.appear ?? 0);
    const dt = Math.max(0, t - (u.appear ?? 0));
    if (u.road) {
      const p = roadPoint(u.road.id, u.road.s + (u.road.speed ?? 10) * dt);
      if (p) return { id: u.id, lat: p.lat, lon: p.lon, hdg: p.hdg, shown };
    }
    const v = u.speed ?? SPEED[u.kind] ?? 0;
    let left = v * dt;
    let at: Pt = { lat: u.lat, lon: u.lon };
    let hdg = u.hdg;
    // (along its flight plan, its last point held; else straight on its heading)
    for (const p of u.route ?? []) {
      const leg = wgs84Inverse(at.lat, at.lon, p.lat, p.lon);
      hdg = (((leg.az / D) % 360) + 360) % 360;
      if (left <= leg.d) {
        const q = wgs84Direct(at.lat, at.lon, leg.az, left);
        return { id: u.id, lat: q.lat, lon: q.lon, hdg, shown };
      }
      left -= leg.d;
      at = { lat: p.lat, lon: p.lon };
    }
    if (u.route?.length) return { id: u.id, lat: at.lat, lon: at.lon, hdg, shown };
    const q = left > 0 ? wgs84Direct(at.lat, at.lon, hdg * D, left) : at;
    return { id: u.id, lat: q.lat, lon: q.lon, hdg, shown };
  });
}

/** What happens when [s]: the units' appearances, the messages, the timed triggers' actions; the end (the time allowed). */
export function timeline(d: Draft): { t: number; kind: "appear" | "say" | "trigger" | "end"; label: string }[] {
  const out: { t: number; kind: "appear" | "say" | "trigger" | "end"; label: string }[] = [];
  for (const u of d.units) if (u.appear) out.push({ t: u.appear, kind: "appear", label: u.name || u.callsign || u.id });
  for (const m of d.msgs) out.push({ t: m.at, kind: "say", label: m.text });
  for (const tr of d.extra)
    if ("time" in tr.when)
      out.push({
        t: tr.when.time,
        kind: "trigger",
        label: tr.do.map((a) => ("say" in a ? a.say : "spawn" in a ? `+${a.spawn}` : Object.keys(a)[0])).join(" · "),
      });
  out.push({ t: d.limit * 60, kind: "end", label: "" });
  return out.sort((a, b) => a.t - b.t);
}

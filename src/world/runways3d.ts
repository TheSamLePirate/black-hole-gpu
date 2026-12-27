// The world's runways near the eye made the game's (docs/PLAN-RADAR-AAA.md RD13): every second and a half, the runways
// within 25 km of the camera (src/world/runways.ts — OurAirports') turned into the sites' runway frames
// (game/sites.ts setWorldRunways) — graded, drawn and landed on as the eight sites' are: the relief brought flat to
// their level (sites.ts runwayGrade, trace.wgsl runwayGrade: the gear and the eye alike), their pavement, markings and
// lights (a grass, earth or snow strip plain), no made-up taxiway, apron, terminal or windsock (their airfield's own
// scenery stands there). Their level: the median of the bare relief under them (the sites' own way — A7: the tiles carry
// trees and roofs, the airfield's published height another datum), measured as they come, again at 5 and 20 s, then every
// 10 s while near (the relief's finer tiles arriving — on kerr-mini later than 20 s: Toulon-Hyères's 05 kept at 14.6 m, the
// coarse relief's, 12 m over the fine one's sea, 2 Dec 2026), left out of the grading while measured — never under the wheels of the craft
// that lands or rolls on it (`runwaysHeldFor`). The water's runways (seaplane bases):
// neither graded nor drawn. The game's own airfields (SITES) keep theirs.

import { bodyFixedOf, groundRelief } from "../system/our-surface";
import { cartToGeodetic, WGS84_A, WGS84_F } from "../system/ellipsoid";
import { EARTH_RUNWAYS, type RunwayFrame, runwayFrame, runwayLevelsMoved, setWorldRunways, SITES, type Site } from "../game/sites";
import { type Airfield, fieldsNear, type Runway } from "./runways";
import { geoidN } from "../system/geoid-grid";
import { RUNWAY_GRADE, type V3 } from "../game/runway-grade";

/** How far from the eye [m], how many at most (the shader's four nearest drawn of them; the gear's all). */
const REACH = 25_000;
const MAX = 24;
const SURFACE_FLAG: Record<string, number> = { paved: 0, grass: 1, dirt: 2, snow: 4, unknown: 0 };

let lastAt = -1e9;
let lastKey = "";
/** each world runway's frame by its key, kept while it stays near (its level measured again as the relief comes) */
const kept = new Map<string, Kept>();
/** `own`: the level under its own length [m], before its airfield's strips that touch it share theirs (sharedLevels) */
type Kept = { frame: RunwayFrame; born: number; measured: number; at?: number; own: number };

/** (3 Dec 2026) After its first three measures, a runway's level measured again every this [ms] … */
export const REMEASURE_MS = 10_000;
/** … and taken when it moved more than this [m] (the relief's finer tiles; not each sample's jitter) */
export const REMEASURE_M = 0.3;

/**
 * A runway's level due to be measured again (its measures so far, born and last measured at [ms], now): at 5 s, at 20 s, then every
 * REMEASURE_MS — the relief's finer tiles may come later than 20 s (a slow machine, a far camera when it was brought in).
 */
export function measureDue(measured: number, born: number, at: number, now: number): boolean {
  if (measured === 0) return now - born > 5_000;
  if (measured === 1) return now - born > 20_000;
  return now - at > REMEASURE_MS;
}

const keyOf = (f: Airfield, w: Runway) => `${f.ident}:${w.le}/${w.he}`;

/** The game's sites' fields (no world twin drawn over them): their codes, their places. */
// (a game site's airfield: its weather station's code — not always the field's own: Baikonur's is Kyzylorda's — or within
// 6 km of the site's threshold: its runways are the site's, not drawn twice)
const siteNear = (f: Airfield) =>
  SITES.some(
    (s) =>
      s.body === "earth" &&
      s.runway &&
      (((s.icao === f.icao || s.icao === f.ident) && Math.hypot(s.lat - f.lat, s.lon - f.lon) < 0.05) ||
        Math.hypot(s.lat - f.lat, (s.lon - f.lon) * Math.cos((s.lat * Math.PI) / 180)) < 0.055),
  );

/** A world runway's frame: its le threshold, its heading, its length and half width, its surface and lights. */
function frameOf(f: Airfield, w: Runway): RunwayFrame {
  const site: Site = {
    body: "earth",
    name: `${f.icao || f.ident} ${w.le}`,
    lat: w.lat1,
    lon: w.lon1,
    runway: true,
    rwy: w.hdg,
    des: [w.le, w.he],
    icao: f.icao || f.ident,
    elev: Math.round((w.elev1 + w.elev2) / 2),
  };
  const flags = ((SURFACE_FLAG[w.surface] ?? 0) << 1) | 16 | (w.lit ? 32 : 0);
  const fr = runwayFrame(site, Math.max(w.len, 100), Math.max(w.wid / 2, w.surface === "paved" ? 10 : 8), flags);
  fr.world = { field: f.icao || f.ident, measuring: false, published: site.elev };
  return fr;
}

/** The level under a runway: the median of the bare relief at 11 points down its axis [m] — its airfield's other strips not grading it
 *  either: a neighbour's level read as the relief's, both kept a wrong one. */
function measure(fr: RunwayFrame): number {
  const field = [fr, ...[...kept.values()].map((k) => k.frame).filter((f) => f !== fr && f.world!.field === fr.world!.field)];
  for (const f of field) f.world!.measuring = true;
  const hs: number[] = [],
    raw: number[] = [];
  for (let k = 0; k <= 10; k++) {
    const a = (fr.len * k) / 10;
    const q = [0, 1, 2].map((i) => fr.origin[i]! + fr.along[i]! * a) as [number, number, number];
    // (its geodetic place — WGS84's, not the geocentric angle: 0.19° apart at 43°, twenty kilometres)
    const g = cartToGeodetic(WGS84_A, WGS84_F, q);
    raw.push(groundRelief("earth", bodyFixedOf("earth", (g.lat * 180) / Math.PI, (g.lon * 180) / Math.PI, 0)));
    // (the level over the sea, as the grading takes it — terrain.ts earthHeightSampler —: the geoid taken off)
    hs.push(raw[k]! - geoidN(g.lat, g.lon));
  }
  for (const f of field) f.world!.measuring = false;
  // (no relief yet — the sea's 0 everywhere —: the published height kept)
  return raw.every((h) => h === 0) ? fr.elev : runwayLevelOf(hs, fr.world!.published ?? fr.elev);
}

/** (25 Nov 2026) the relief's median under a runway at most this over the sea [m] … */
export const SEA_DATA_M = 1;
/** … with the published height at least this above it [m]: the relief lacks the field (land reclaimed after its survey) */
export const SEA_DATA_GAP = 3;

/**
 * A world runway's level [m over the sea] from the bare relief's heights over the sea down its axis (`hs`, 11 points) and its published
 * height: their median — the sites' own way (A7: the tiles carry trees and roofs, the publication another datum) —, unless the relief
 * has the sea there while the publication puts the strip well above it: the relief does not hold the field (Chek Lap Kok, reclaimed in
 * 1998 and 2022, at 0–1 m in the global relief, published 7–9 m — PROBLEMES 25 Nov 2026), the published height taken. A field truly
 * at the sea (Nice 3 m published, measured 3–3.6), below it (Schiphol, −3/−4 published and in the data) keeps its measure.
 */
export function runwayLevelOf(hs: readonly number[], published: number): number {
  const s = [...hs].sort((a, b) => a - b);
  const m = s[s.length >> 1]!;
  if (m <= SEA_DATA_M && published - m >= SEA_DATA_GAP) return published;
  return Math.round(m * 10) / 10;
}

/**
 * The world's runways about the eye (latitude, longitude [°]) brought in: true when the set graded changed (the
 * renderer's scenery and its uniform refreshed). `now` [ms].
 */
export function worldRunwaysUpdate(lat: number, lon: number, now: number, force = false): boolean {
  if (force) lastAt = -1e9;
  let changed = false;
  // (the levels measured again as the relief comes: at 5 and 20 s, then every 10 s — taken when they moved)
  // (not under a craft that lands or rolls on it: measured when it has gone or stopped)
  const due = [...kept.values()].filter((k) => measureDue(k.measured, k.born, k.at ?? k.born, now));
  const held = due.length ? heldFields() : null;
  for (const k of due)
    if (!held!.has(k.frame.world!.field)) {
      const m = measure(k.frame);
      k.measured++;
      k.at = now;
      // (how many times measured, read by the tests that wait for the second — the finer relief's — rather than 21 s)
      k.frame.world!.measured = k.measured;
      if (k.measured <= 2 || Math.abs(m - k.own) > REMEASURE_M) {
        k.own = m;
        changed = true;
      }
    }
  if (changed) shareLevels(held!);
  if (now - lastAt < 1500) return changed;
  lastAt = now;
  const fields = fieldsNear(lat, lon, REACH, (f) => f.kind !== "seaplane" && f.kind !== "heliport" && f.runways.length > 0 && !siteNear(f));
  const want: { f: Airfield; w: Runway; d: number }[] = [];
  for (const f of fields)
    for (const w of f.runways) {
      if (w.surface === "water" || w.len < 200) continue;
      const d = Math.hypot((w.lat1 - lat) * 111_195, (w.lon1 - lon) * 111_195 * Math.cos((lat * Math.PI) / 180));
      want.push({ f, w, d });
    }
  want.sort((a, b) => a.d - b.d);
  const chosen = want.slice(0, MAX);
  const key = chosen.map((x) => keyOf(x.f, x.w)).join(",");
  if (key === lastKey) return changed;
  lastKey = key;
  const next = new Map<string, Kept>();
  for (const { f, w } of chosen) {
    const k = keyOf(f, w);
    const had = kept.get(k);
    if (had) next.set(k, had);
    else {
      const frame = frameOf(f, w);
      next.set(k, { frame, born: now, measured: 0, own: frame.elev });
    }
  }
  kept.clear();
  for (const [k, v] of next) kept.set(k, v);
  // (the new ones' levels: measured before they grade — their airfield's together, none grading the others' ground)
  const fresh = [...kept.values()].filter((v) => v.measured === 0 && v.born === now);
  setWorldRunways([...kept.values()].filter((v) => !fresh.includes(v)).map((v) => v.frame));
  for (const v of fresh) v.frame.elev = v.frame.site.elev = v.own = measure(v.frame);
  shareLevels(heldFields());
  setWorldRunways([...kept.values()].map((v) => v.frame));
  return true;
}

/** The craft an airfield's levels are held for, where it is on the Earth's axes [m] while it flies or rolls (null: at rest, or away —
 *  controller/netcraft.ts `movingAt`, set once by main.ts). */
let heldFor: (() => readonly number[] | null) | null = null;
export function runwaysHeldFor(at: (() => readonly number[] | null) | null) {
  heldFor = at;
}
/** The airfields whose runway that craft lands or rolls on: all their strips held — they cross, one's level is the others' ground. */
function heldFields(): Set<string> {
  const p = heldFor?.();
  const out = new Set<string>();
  if (p) for (const k of kept.values()) if (overRunway(k.frame, p)) out.add(k.frame.world!.field);
  return out;
}
/** Held within this of a runway's ends [m], aside of its edge [m], over its level [m]: the flare and the roll, a balked landing */
export const HELD = { along: 2500, across: 150, over: 150 };

/**
 * Is a point of the Earth (`p`, its axes [m]) over a runway or about to be? The level measured there again would move the ground under the
 * wheels: 18 m down as the Shuttle touched White Sands, its gear broken (26 Dec 2026, the relief's finer tiles come during its final).
 */
export function overRunway(f: RunwayFrame, p: readonly number[]): boolean {
  const d = [0, 1, 2].map((i) => p[i]! - f.origin[i]!);
  const on = (u: readonly number[]) => d[0]! * u[0]! + d[1]! * u[1]! + d[2]! * u[2]!;
  const a = on(f.along);
  if (a < -HELD.along || a > f.len + HELD.along || Math.abs(on(f.across)) > f.halfWidth + HELD.across) return false;
  const g = cartToGeodetic(WGS84_A, WGS84_F, [p[0]!, p[1]!, p[2]!]);
  return g.h - geoidN(g.lat, g.lon) - f.elev < HELD.over;
}

/** The least distance [m] between two runways' axes, each run on by what its grading levels past its ends (runway-grade.ts). */
function axesApart(a: RunwayFrame, b: RunwayFrame): number {
  const on = RUNWAY_GRADE.levelPast + RUNWAY_GRADE.levelEase;
  const end = (f: RunwayFrame, s: number) => f.origin.map((v, i) => v + f.along[i]! * s) as V3;
  const [p, q] = [end(a, -on), end(b, -on)];
  const [la, lb] = [a.len + 2 * on, b.len + 2 * on];
  const w = p.map((v, i) => v - q[i]!) as V3;
  const dot = (u: V3, v: V3) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const c = dot(a.along, b.along),
    d = dot(a.along, w),
    e = dot(b.along, w),
    k = 1 - c * c;
  const clampTo = (x: number, l: number) => Math.min(Math.max(x, 0), l);
  // (the nearest point of one axis, then of the other from it, then back: two segments in a plane)
  let s = clampTo(k > 1e-6 ? (c * e - d) / k : la / 2, la);
  const t = clampTo(e + c * s, lb);
  s = clampTo(c * t - d, la);
  return Math.hypot(...w.map((v, i) => v + a.along[i]! * s - b.along[i]! * t));
}

/**
 * The runways of an airfield whose levelled grounds meet — they cross, or run side by side — share one level: their own, each by its
 * length. Each at its own, the ground stepped where they cross: 15 m at White Sands, the Shuttle's gear broken on the edge of the other
 * strip (26 Dec 2026). The strips far apart keep theirs (Roissy's two pairs). `levels`: the level each comes to, in their order.
 */
export function sharedLevels(strips: readonly { frame: RunwayFrame; own: number }[]): number[] {
  const group = strips.map((_, i) => i);
  const root = (i: number): number => (group[i] === i ? i : root(group[i]!));
  // (a real runway's ground levelled to its half width and 100 m, eased over 200)
  const meet = (a: RunwayFrame, b: RunwayFrame) => a.world?.field === b.world?.field && axesApart(a, b) < a.halfWidth + b.halfWidth + 600;
  for (let i = 0; i < strips.length; i++)
    for (let j = 0; j < i; j++) if (meet(strips[i]!.frame, strips[j]!.frame)) group[root(i)] = root(j);
  return strips.map((s, i) => {
    let sum = 0,
      len = 0;
    for (let j = 0; j < strips.length; j++)
      if (root(j) === root(i)) {
        sum += strips[j]!.own * strips[j]!.frame.len;
        len += strips[j]!.frame.len;
      }
    return len === s.frame.len ? s.own : Math.round((10 * sum) / len) / 10;
  });
}
/** The kept runways brought to their shared levels, but an airfield's `held`. */
function shareLevels(held: ReadonlySet<string>) {
  const all = [...kept.values()];
  sharedLevels(all).forEach((m, i) => {
    const f = all[i]!.frame;
    const was = f.elev;
    if (m === was || held.has(f.world!.field)) return;
    f.elev = f.site.elev = m;
    // (a level moved: the near scene graded by the old one asked again — its trees, its buildings)
    if (Math.abs(m - was) > REMEASURE_M) runwayLevelsMoved(f, was, m);
  });
}

/** The world's runways graded now (tests, the API). */
export function worldRunwaysNow(): RunwayFrame[] {
  return EARTH_RUNWAYS.filter((r) => r.world);
}

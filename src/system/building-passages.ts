// Passages under buildings (Sam, 19 Dec 2026: « un tunnel ou un passage couvert d'OpenStreetMap qui croise un bâtiment ouvrirait ce
// bâtiment »). A footprint survey (the BD TOPO's, Overture's) draws a building over the road that runs through it — Pomier
// (Saint-Jean-de-Valériscle, OSM way 907700993 tunnel=building_passage): the street ran into a blind wall. OpenMapTiles' transportation
// keeps OSM's tunnels as `brunnel` "tunnel" (tunnel=yes and tunnel=building_passage alike: the schema merges them), so a short tunnel
// mostly under footprints is read as a passage, and the footprints it crosses are opened along it:
//  - the line: a `transportation` line with brunnel "tunnel" (ferries, aerial ways, piers aside), at most PASSAGE_MAX_M long, at least
//    PASSAGE_COVERED of its length inside footprints, both ends outside them (or within PASSAGE_END_SLACK_M of a wall: the two surveys
//    disagree by a metre or two) — a road tunnel under a hill, a city's underpass are longer, mostly under no footprint, or end inside;
//  - its corridor: the line buffered by its class's width (PASSAGE_CLASSES), its ends carried PASSAGE_EXTEND_M on (the survey's facade
//    may stand past OSM's portal); only the footprints the corridor itself reaches by PASSAGE_MIN_AREA are opened, by the extended one;
//  - each footprint opened: what lies outside the corridor stays from the ground (its own low); what lies inside, merged across the
//    footprints the passage crosses, becomes one raised piece — the ceiling continuous over the road, one foot, one soffit — given to the
//    building most over the road (the largest share of its footprint in the corridor), at its class's clearance, at most its walls'
//    height less PASSAGE_ABOVE_M (a passage under a one-storey annex: none);
//  - OSM's `covered=yes` (arcades) and `maxheight` are not in OpenMapTiles: the clearance is the class's, an estimate, not a survey.
// Pure: the cells' worker (mesh-prep.ts) and the near scene (scenery-worker.ts) cut their footprints with it, in their metres.
import polygonClipping from "polygon-clipping";
import type { MultiPolygon, Polygon } from "polygon-clipping";
import { mvtLayer } from "./mvt-layer";

export type Pt = [number, number];

/** the longest tunnel read as a passage [m] (a building's depth; a station's hall) */
export const PASSAGE_MAX_M = 120;
/** the least share of the tunnel's length inside footprints */
export const PASSAGE_COVERED = 0.5;
/** an end inside a footprint by less than this [m] still counts as outside (the two surveys' disagreement) */
export const PASSAGE_END_SLACK_M = 2.5;
/** the corridor carried on past the line's ends [m] */
export const PASSAGE_EXTEND_M = 3;
/** the least area of a footprint in the unextended corridor for it to be opened [m²] */
export const PASSAGE_MIN_AREA = 1;
/** the least height of building kept over a passage [m] */
export const PASSAGE_ABOVE_M = 2.5;
/** the least clearance worth a passage [m] (lower: the data disagree, the building left whole) */
export const PASSAGE_MIN_CLEARANCE = 2.2;
/** pieces smaller than this dropped [m²] (slivers along the cut) */
const SLIVER_M2 = 0.5;
/** the longest tunnel read as a passage over a gap between two footprints [m] */
export const GAP_MAX_M = 40;
/** a footprint's wall within the corridor's half-width plus this [m], on both sides of the line, flanks it */
export const GAP_FLANK_M = 2.5;
/** the least share of the line flanked on both sides for a gap passage */
export const GAP_FLANKED = 0.6;
/** the gap's ceiling stops this far inside the flanked run's ends [m] (its front set back from the neighbours' facades) */
export const GAP_RECESS_M = 0.2;

/** each OpenMapTiles transportation class's passage: its width and its clearance [m] (estimates: a lane and a lorry; a path and a
 *  walker with room; a train) — null: not a way through a building */
export function passageClass(cls: string, subclass = ""): { width: number; clearance: number } | null {
  switch (cls) {
    case "motorway":
    case "trunk":
    case "primary":
    case "secondary":
    case "tertiary":
    case "busway":
    case "bus_guideway":
    case "raceway":
      return { width: 7, clearance: 4.5 };
    case "minor":
    case "service":
      return { width: 4.5, clearance: 4.5 };
    case "track":
      return { width: 3.5, clearance: 4 };
    case "path":
      return subclass === "pedestrian" ? { width: 4, clearance: 3.5 } : { width: 2.5, clearance: 3 };
    case "rail":
    case "transit":
      return { width: 6, clearance: 5.5 };
    default:
      return null;
  }
}

/** a tunnel's line in geographic degrees, with its class's passage */
export interface GeoTunnel {
  points: { lat: number; lon: number }[];
  width: number;
  clearance: number;
  /** OSM's layer (0 when none) */
  layer?: number;
}
/** the same in a consumer's metres */
export interface Tunnel {
  points: Pt[];
  width: number;
  clearance: number;
  layer?: number;
}

/** whether a tunnel can be a passage at street level by its OSM layer and kind: a building passage sits at layer 0 or −1 (Pomier's
 *  −1); deeper is underground — the metro and the RER under Paris's blocks, cut by the tile into short pieces, layers −2 … −7 in the
 *  Marais (19 Dec 2026) —; a subway or a platform never; a railway or a transit line only at the ground's layer */
export function streetLevelTunnel(cls: string, subclass: string, layer: unknown): boolean {
  const l = Number(layer ?? 0);
  if (!Number.isFinite(l) || l < -1) return false;
  if (subclass === "subway" || subclass === "platform") return false;
  return !((cls === "rail" || cls === "transit") && l < 0);
}

/** an OpenMapTiles z `z` tile's tunnels (`transportation`, brunnel "tunnel", a class with a passage, at street level) */
export function omtTunnels(bytes: ArrayBuffer | Uint8Array, x: number, y: number, z = 14): GeoTunnel[] {
  const out: GeoTunnel[] = [];
  if (!bytes.byteLength) return out;
  const layer = mvtLayer(bytes, "transportation");
  if (!layer) return out;
  const n = 2 ** z;
  for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i);
    if (f.type !== 2 || f.properties.brunnel !== "tunnel") continue;
    const cls = String(f.properties.class ?? ""),
      sub = String(f.properties.subclass ?? "");
    if (!streetLevelTunnel(cls, sub, f.properties.layer)) continue;
    const c = passageClass(cls, sub);
    if (!c) continue;
    const e = f.extent;
    for (const line of f.loadGeometry())
      if (line.length >= 2)
        out.push({
          ...c,
          layer: Number(f.properties.layer ?? 0),
          points: line.map((v) => ({
            lon: ((x + v.x / e) / n) * 360 - 180,
            lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + v.y / e)) / n))) * 180) / Math.PI,
          })),
        });
  }
  return out;
}

/** tunnels into a consumer's metres */
export const tunnelsIn = (tunnels: GeoTunnel[], to: (lat: number, lon: number) => Pt): Tunnel[] =>
  tunnels.map((t) => ({ width: t.width, clearance: t.clearance, layer: t.layer, points: t.points.map((p) => to(p.lat, p.lon)) }));

/** one polygon of a building (its outer ring then its holes, open rings), its low and its walls' top over its foot [m], its own data */
export interface PassageItem<T> {
  rings: Pt[][];
  low: number;
  top: number;
  data: T;
  /** set on a raised piece: the passage's clearance */
  passage?: boolean;
}

const ringArea = (r: Pt[]) => {
  let s = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += r[j]![0] * r[i]![1] - r[i]![0] * r[j]![1];
  return s / 2;
};
const polyArea = (rings: Pt[][]) => rings.reduce((s, r, k) => s + (k ? -1 : 1) * Math.abs(ringArea(r)), 0);
const inside = (rings: Pt[][], x: number, y: number) => {
  let c = false;
  for (const r of rings)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const a = r[i]!,
        b = r[j]!;
      if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
    }
  return c;
};
const toBoundary = (rings: Pt[][], x: number, y: number) => {
  let d = Infinity;
  for (const r of rings)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const a = r[j]!,
        b = r[i]!;
      const dx = b[0] - a[0],
        dy = b[1] - a[1];
      const l2 = dx * dx + dy * dy;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)) : 0;
      d = Math.min(d, Math.hypot(a[0] + t * dx - x, a[1] + t * dy - y));
    }
  return d;
};
/** the length of the segment a → b inside the polygon [m] */
function insideLength(rings: Pt[][], a: Pt, b: Pt) {
  const ts = [0, 1];
  const ex = b[0] - a[0],
    ey = b[1] - a[1];
  for (const r of rings)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const p = r[j]!,
        q = r[i]!;
      const fx = q[0] - p[0],
        fy = q[1] - p[1];
      const den = ex * fy - ey * fx;
      if (Math.abs(den) < 1e-12) continue;
      const t = ((p[0] - a[0]) * fy - (p[1] - a[1]) * fx) / den,
        u = ((p[0] - a[0]) * ey - (p[1] - a[1]) * ex) / den;
      if (t > 0 && t < 1 && u >= 0 && u <= 1) ts.push(t);
    }
  ts.sort((m, k) => m - k);
  let s = 0;
  for (let k = 0; k + 1 < ts.length; k++) {
    const m = (ts[k]! + ts[k + 1]!) / 2;
    if (inside(rings, a[0] + m * ex, a[1] + m * ey)) s += ts[k + 1]! - ts[k]!;
  }
  return s * Math.hypot(ex, ey);
}

/** the corridor of a line: each segment's rectangle `width` wide, the line's ends carried `extend` on, a disc-like octagon at each bend */
export function corridor(points: Pt[], width: number, extend: number): MultiPolygon {
  const h = width / 2;
  const parts: Polygon[] = [];
  for (let k = 0; k + 1 < points.length; k++) {
    const p = points[k]!,
      q = points[k + 1]!;
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (l < 1e-6) continue;
    const ux = (q[0] - p[0]) / l,
      uy = (q[1] - p[1]) / l,
      nx = -uy * h,
      ny = ux * h;
    const e0 = k === 0 ? extend : 0,
      e1 = k + 2 === points.length ? extend : 0;
    const a: Pt = [p[0] - ux * e0, p[1] - uy * e0],
      b: Pt = [q[0] + ux * e1, q[1] + uy * e1];
    parts.push([
      [
        [a[0] + nx, a[1] + ny],
        [a[0] - nx, a[1] - ny],
        [b[0] - nx, b[1] - ny],
        [b[0] + nx, b[1] + ny],
        [a[0] + nx, a[1] + ny],
      ],
    ]);
    if (k > 0) {
      const o: Pt[] = [];
      for (let j = 0; j <= 8; j++) o.push([p[0] + h * Math.cos((j * Math.PI) / 4), p[1] + h * Math.sin((j * Math.PI) / 4)]);
      parts.push([o]);
    }
  }
  return parts.length ? polygonClipping.union(parts[0]!, ...parts.slice(1)) : [];
}

const closed = (rings: Pt[][]): Polygon => rings.map((r) => [...r.map((v) => [v[0], v[1]] as Pt), [r[0]![0], r[0]![1]] as Pt]);
const opened = (mp: MultiPolygon): Pt[][][] =>
  mp
    .map((poly) => poly.map((r) => r.slice(0, -1).map((v) => [v[0], v[1]] as Pt)).filter((r) => r.length >= 3))
    .filter((rings) => rings.length > 0 && polyArea(rings) >= SLIVER_M2);
const mpArea = (mp: MultiPolygon) => opened(mp).reduce((s, rings) => s + polyArea(rings), 0);

/** a tunnel read as a passage among these footprints: its length within PASSAGE_MAX_M, mostly under them, its ends outside */
export function isPassage(t: Tunnel, footprints: Pt[][][]): boolean {
  const pts = t.points;
  let length = 0,
    covered = 0;
  for (let k = 0; k + 1 < pts.length; k++) {
    const a = pts[k]!,
      b = pts[k + 1]!;
    length += Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (const rings of footprints) covered += insideLength(rings, a, b);
  }
  if (length < 1 || length > PASSAGE_MAX_M || covered < PASSAGE_COVERED * length) return false;
  for (const end of [pts[0]!, pts[pts.length - 1]!])
    for (const rings of footprints)
      if (inside(rings, end[0], end[1]) && toBoundary(rings, end[0], end[1]) > PASSAGE_END_SLACK_M) return false;
  return true;
}

/** the distance from p along d to the nearest footprint wall, within `reach` [m] (Infinity: none) */
function rayToWall(footprints: Pt[][][], p: Pt, d: Pt, reach: number) {
  let best = Infinity;
  for (const rings of footprints)
    for (const r of rings)
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const a = r[j]!,
          b = r[i]!;
        const ex = b[0] - a[0],
          ey = b[1] - a[1];
        const den = d[0] * ey - d[1] * ex;
        if (Math.abs(den) < 1e-12) continue;
        const t = ((a[0] - p[0]) * ey - (a[1] - p[1]) * ex) / den,
          u = ((a[0] - p[0]) * d[1] - (a[1] - p[1]) * d[0]) / den;
        if (t >= 0 && t < reach && u >= 0 && u <= 1) best = Math.min(best, t);
      }
  return best;
}

/**
 * A tunnel over a gap between two footprints (the survey drew the two buildings a passage joins, not the floors over it — the Marais,
 * OSM way 1217890173 tunnel=building_passage, under no BD TOPO footprint): at the ground's layer (a layer −1 tunnel under no footprint
 * is a footway or an underpass below the street — the Rives de Seine's), at most GAP_MAX_M long, no footprint over the line, at least
 * GAP_FLANKED of it flanked on both sides by walls within its half-width plus GAP_FLANK_M. Returns the longest flanked run of the line
 * (its ends set back GAP_RECESS_M) and the gap's half-width (the farther wall), or null.
 */
export function gapPassage(t: Tunnel, footprints: Pt[][][]): { run: Pt[]; half: number } | null {
  if ((t.layer ?? 0) < 0) return null;
  const pts = t.points;
  let length = 0;
  for (let k = 0; k + 1 < pts.length; k++) length += Math.hypot(pts[k + 1]![0] - pts[k]![0], pts[k + 1]![1] - pts[k]![1]);
  if (length < 1 || length > GAP_MAX_M) return null;
  for (let k = 0; k + 1 < pts.length; k++) for (const rings of footprints) if (insideLength(rings, pts[k]!, pts[k + 1]!) > 0.5) return null;
  const reach = t.width / 2 + GAP_FLANK_M;
  // (samples every half metre: flanked when both sides meet a wall)
  const samples: { p: Pt; ok: boolean; far: number }[] = [];
  for (let k = 0; k + 1 < pts.length; k++) {
    const a = pts[k]!,
      b = pts[k + 1]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-6) continue;
    const u: Pt = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    for (let d = k === 0 ? 0 : 0.5; d <= l + 1e-9; d += 0.5) {
      const p: Pt = [a[0] + u[0] * d, a[1] + u[1] * d];
      const left = rayToWall(footprints, p, [-u[1], u[0]], reach),
        right = rayToWall(footprints, p, [u[1], -u[0]], reach);
      samples.push({ p, ok: left < Infinity && right < Infinity, far: Math.max(left, right) });
    }
  }
  if (samples.filter((m) => m.ok).length < GAP_FLANKED * samples.length) return null;
  let i0 = 0,
    i1 = -1;
  for (let i = 0; i < samples.length; ) {
    if (!samples[i]!.ok) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < samples.length && samples[j + 1]!.ok) j++;
    if (j - i > i1 - i0) [i0, i1] = [i, j];
    i = j + 1;
  }
  if (i1 - i0 < 4) return null;
  // (the samples on a straight stretch dropped: the corridor's octagons only at the line's bends)
  const run = samples
    .slice(i0, i1 + 1)
    .map((m) => m.p)
    .filter((p, k, all) => {
      if (k === 0 || k === all.length - 1) return true;
      const a = all[k - 1]!,
        b = all[k + 1]!;
      return Math.abs((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])) > 1e-3;
    });
  const setBack = (from: Pt, to: Pt): Pt => {
    const l = Math.hypot(to[0] - from[0], to[1] - from[1]);
    return l > 1e-6 ? [from[0] + ((to[0] - from[0]) / l) * GAP_RECESS_M, from[1] + ((to[1] - from[1]) / l) * GAP_RECESS_M] : from;
  };
  run[0] = setBack(run[0]!, run[1]!);
  run[run.length - 1] = setBack(run[run.length - 1]!, run[run.length - 2]!);
  return { run, half: Math.max(...samples.slice(i0, i1 + 1).map((m) => m.far)) };
}

/**
 * The buildings opened along the passages among them: `buildings[i]` its polygons (rank i kept: the cells' ranks must agree); returned
 * the same, each polygon cut where a passage runs, the raised pieces of a passage merged into its owner's list. `around`: the other
 * footprints the tile holds (a passage's cover judged against them too; they are not cut). Untouched when no tunnel is a passage.
 */
export function cutPassages<T>(
  buildings: PassageItem<T>[][],
  tunnels: Tunnel[],
  around: Pt[][][] = [],
): { buildings: PassageItem<T>[][]; passages: number; opened: number } {
  if (!tunnels.length) return { buildings, passages: 0, opened: 0 };
  let out = buildings;
  let passages = 0;
  const touched = new Set<number>();
  // (a cheap box test first: most cells have no tunnel near a building)
  const boxOf = (pts: Pt[]) => {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const [x, y] of pts) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    return { x0, y0, x1, y1 };
  };
  for (const t of tunnels) {
    const tb = boxOf(t.points);
    const reach = t.width / 2 + PASSAGE_EXTEND_M + PASSAGE_END_SLACK_M;
    const near = (rings: Pt[][]) => {
      const b = boxOf(rings[0]!);
      return b.x0 <= tb.x1 + reach && b.x1 >= tb.x0 - reach && b.y0 <= tb.y1 + reach && b.y1 >= tb.y0 - reach;
    };
    const candidates: [number, number][] = [];
    out.forEach((items, i) =>
      items.forEach((it, j) => {
        if (!it.passage && near(it.rings)) candidates.push([i, j]);
      }),
    );
    if (!candidates.length) continue;
    const feet = [...candidates.map(([i, j]) => out[i]![j]!.rings), ...around.filter(near)];
    if (!isPassage(t, feet)) {
      // (a gap between two footprints: a ceiling over it, the flanks' walls kept, given to the nearest flanking building of this list)
      const gap = gapPassage(t, feet);
      if (!gap) continue;
      const mid = gap.run[Math.floor(gap.run.length / 2)]!;
      let owner: [number, number] | null = null,
        nearest = Infinity;
      for (const [i, j] of candidates) {
        const d = toBoundary(out[i]![j]!.rings, mid[0], mid[1]);
        if (d < nearest) [owner, nearest] = [[i, j], d];
      }
      if (!owner || nearest > gap.half + 0.5) continue;
      const ownerItem = out[owner[0]]![owner[1]]!;
      const clearance = Math.min(t.clearance, ownerItem.top - PASSAGE_ABOVE_M);
      if (clearance < PASSAGE_MIN_CLEARANCE || clearance <= ownerItem.low) continue;
      let ceiling: Pt[][][];
      try {
        const band = corridor(gap.run, 2 * gap.half + 0.4, 0);
        ceiling = opened(polygonClipping.difference(band, ...feet.map(closed)));
      } catch {
        continue;
      }
      if (!ceiling.length) continue;
      const next = out.map((items) => items.slice());
      for (const rings of ceiling) next[owner[0]]!.push({ ...ownerItem, rings, low: clearance, passage: true });
      out = next;
      touched.add(owner[0]);
      passages++;
      continue;
    }
    const core = corridor(t.points, t.width, 0),
      wide = corridor(t.points, t.width, PASSAGE_EXTEND_M);
    // (the footprints the corridor itself reaches: their parts in the extended corridor raised, the rest kept)
    const hits: { i: number; j: number; raised: MultiPolygon; share: number }[] = [];
    for (const [i, j] of candidates) {
      const it = out[i]![j]!;
      const poly = closed(it.rings);
      let reached: number;
      try {
        reached = mpArea(polygonClipping.intersection(poly, core));
      } catch {
        continue;
      }
      if (reached < PASSAGE_MIN_AREA) continue;
      const raised = polygonClipping.intersection(poly, wide);
      hits.push({ i, j, raised, share: mpArea(raised) / Math.max(1e-6, polyArea(it.rings)) });
    }
    if (!hits.length) continue;
    const owner = hits.reduce((m, h) => (h.share > m.share ? h : m));
    const ownerItem = out[owner.i]![owner.j]!;
    const clearance = Math.min(t.clearance, ownerItem.top - PASSAGE_ABOVE_M);
    if (clearance < PASSAGE_MIN_CLEARANCE || clearance <= ownerItem.low) continue;
    let ceiling: Pt[][][];
    try {
      ceiling = opened(polygonClipping.union(owner.raised, ...hits.filter((h) => h !== owner).map((h) => h.raised)));
    } catch {
      continue;
    }
    const next = out.map((items) => items.slice());
    // (the cut items replaced by what lies outside the corridor; removed from the end so the indices hold)
    for (const h of [...hits].sort((m, k) => k.j - m.j)) {
      const it = out[h.i]![h.j]!;
      let rest: Pt[][][];
      try {
        rest = opened(polygonClipping.difference(closed(it.rings), wide));
      } catch {
        rest = [it.rings];
      }
      next[h.i]!.splice(h.j, 1, ...rest.map((rings) => ({ ...it, rings })));
      touched.add(h.i);
    }
    for (const rings of ceiling) next[owner.i]!.push({ ...ownerItem, rings, low: clearance, passage: true });
    out = next;
    passages++;
  }
  return { buildings: out, passages, opened: touched.size };
}
